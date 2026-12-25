const { EmbedBuilder } = require('discord.js');
const { emoji } = require('../commands/_emojis');
const { runWithClientEmojis } = require('./emoji-context');

const CODE_RE = /^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$/;
const ALERT_STATES = new Set(['waiting_boosts', 'changed', 'not_applied', 'taken']);
const BOT_RESTRICTION = 'Discord interdit aux bots de définir ou reprendre une vanity URL (403 Bots cannot use this endpoint) : le bot verrouille le code, surveille l\'URL et alerte, seul le propriétaire du serveur applique ou libère le code dans Paramètres du serveur → Vanity URL.';

function extractCode(raw) {
  if (typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value) return null;
  if (value.startsWith('<') && value.endsWith('>')) value = value.slice(1, -1).trim();
  const lower = value.toLowerCase();
  const hasProto = lower.startsWith('http://') || lower.startsWith('https://');
  const looksLikeLink = hasProto || lower.startsWith('discord.gg/') || lower.startsWith('www.discord.gg/') || lower.startsWith('discord.com/invite/') || lower.startsWith('discordapp.com/invite/');
  if (looksLikeLink) {
    try {
      const url = new URL(hasProto ? value : 'https://' + value);
      let host = url.hostname.toLowerCase();
      if (host.startsWith('www.')) host = host.slice(4);
      const parts = url.pathname.split('/').filter(Boolean);
      if (host === 'discord.gg') value = parts[0] || '';
      else if ((host === 'discord.com' || host === 'discordapp.com') && parts[0] === 'invite') value = parts[1] || '';
      else return null;
    } catch (err) {
      return null;
    }
  }
  while (value.startsWith('/')) value = value.slice(1);
  while (value.endsWith('/')) value = value.slice(0, -1);
  value = value.toLowerCase();
  return CODE_RE.test(value) ? value : null;
}

async function defaultResolveInvite(code) {
  try {
    const res = await fetch('https://discord.com/api/v10/invites/' + encodeURIComponent(code) + '?with_counts=true', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404) return { exists: false, guildId: null, guildName: null };
    if (!res.ok) return { exists: null, error: 'HTTP ' + res.status, guildId: null, guildName: null };
    const data = await res.json();
    const guild = data && data.guild ? data.guild : null;
    return {
      exists: true,
      guildId: guild && guild.id ? String(guild.id) : null,
      guildName: guild && guild.name ? String(guild.name) : null,
    };
  } catch (err) {
    return { exists: null, error: err && err.message ? err.message : String(err), guildId: null, guildName: null };
  }
}

function stateLabel(state, tierLow) {
  if (state === 'active') return tierLow ? 'Active — boosts sous le niveau 3' : 'Active et surveillée';
  if (state === 'waiting_boosts') return 'En attente du niveau 3';
  if (state === 'taken') return 'Prise par un autre serveur';
  if (state === 'changed') return 'Modifiée sur le serveur';
  if (state === 'not_applied') return 'Pas encore appliquée';
  if (state === 'unlocked') return 'Déverrouillée';
  return 'Vérification en cours';
}

/**
 * Verrou de vanity URL cote bot : stocke le code par serveur, surveille les
 * boosts et l'URL (events guildUpdate + poll), alerte le proprietaire du serveur.
 * Le code reste verrouille tant que le proprietaire du serveur ne le change pas.
 */
class VanityLock {
  constructor(options) {
    const opts = options || {};
    this.store = opts.store;
    this.log = typeof opts.log === 'function' ? opts.log : () => {};
    this.resolveInvite = typeof opts.resolveInvite === 'function' ? opts.resolveInvite : defaultResolveInvite;
    this.interval = null;
    this.firstTimer = null;
    this._busy = new Set();
  }

  config(guildId) {
    return this.store.guild(guildId).lockurl;
  }

  async lock(guildId, code, userId) {
    const cfg = this.config(guildId);
    cfg.enabled = true;
    cfg.code = code;
    cfg.lockedBy = userId ? String(userId) : null;
    cfg.lockedAt = new Date().toISOString();
    cfg.state = 'unknown';
    cfg.lastSeenCode = null;
    cfg.lastCheckedAt = null;
    cfg.lastNotifiedKey = null;
    cfg.takenByGuildId = null;
    cfg.takenByGuildName = null;
    await this.store.save();
    return cfg;
  }

  async unlock(guildId) {
    const cfg = this.config(guildId);
    cfg.enabled = false;
    cfg.code = null;
    cfg.lockedBy = null;
    cfg.lockedAt = null;
    cfg.state = 'unlocked';
    cfg.lastSeenCode = null;
    cfg.lastCheckedAt = null;
    cfg.lastNotifiedKey = null;
    cfg.takenByGuildId = null;
    cfg.takenByGuildName = null;
    await this.store.save();
    return cfg;
  }

  async checkGuild(client, guildId, options) {
    const opts = options || {};
    const id = String(guildId || '');
    if (!id) return null;
    const cfg = this.config(id);
    if (!cfg.enabled || !cfg.code) {
      return { enabled: false, state: 'unlocked', code: null, tier: 0, tierLow: false, current: null, takenBy: null };
    }
    if (this._busy.has(id)) return null;
    this._busy.add(id);
    try {
      const code = cfg.code;
      let guild = opts.guild || (client && client.guilds && client.guilds.cache ? client.guilds.cache.get(id) : null);
      if (!guild && client && client.guilds && typeof client.guilds.fetch === 'function') {
        try { guild = await client.guilds.fetch(id); } catch (err) { guild = null; }
      }
      if (!guild) {
        return { enabled: true, state: cfg.state, code, tier: null, tierLow: false, current: cfg.lastSeenCode || null, takenBy: null, guildMissing: true };
      }
      if (typeof guild.fetch === 'function') {
        try {
          const fresh = await guild.fetch();
          if (fresh) guild = fresh;
        } catch (err) {
          this.log('[LOCKURL] fetch serveur ' + id + ' impossible: ' + (err && err.message ? err.message : err));
        }
      }
      const tier = Number(guild.premiumTier) || 0;
      const tierLow = tier < 3;
      let current = guild.vanityURLCode ? String(guild.vanityURLCode).toLowerCase() : null;
      let state;
      let taken = null;
      if (current === code) {
        state = 'active';
      } else if (current) {
        state = 'changed';
      } else {
        const inv = await this.resolveInvite(code);
        if (inv && inv.exists === true) {
          if (inv.guildId && String(inv.guildId) === String(id)) {
            state = 'active';
            current = code;
          } else {
            state = 'taken';
            taken = { guildId: inv.guildId || null, guildName: inv.guildName || null };
          }
        } else if (inv && inv.exists === false) {
          state = tier >= 3 ? 'not_applied' : 'waiting_boosts';
        } else {
          return { enabled: true, state: cfg.state, code, tier, tierLow, current, takenBy: null, transient: true };
        }
      }

      const prevState = cfg.state;
      const prevKey = cfg.lastNotifiedKey || null;
      const prevSeen = cfg.lastSeenCode || null;
      const prevTakenId = cfg.takenByGuildId || null;
      const prevLow = prevKey ? prevKey.split(':')[2] === 'low' : false;
      const takenId = taken && taken.guildId ? String(taken.guildId) : null;
      const stateKey = [state, current || '', tierLow ? 'low' : 'ok', takenId || ''].join(':');
      const changed = stateKey !== prevKey;

      cfg.state = state;
      cfg.lastSeenCode = current;
      cfg.lastCheckedAt = new Date().toISOString();
      cfg.takenByGuildId = takenId;
      cfg.takenByGuildName = taken && taken.guildName ? String(taken.guildName).slice(0, 100) : null;

      const alertable = ALERT_STATES.has(state) || ALERT_STATES.has(prevState) || (state === 'active' && (tierLow || prevLow));
      const shouldAlert = !opts.silent && changed && alertable;
      if (changed) {
        cfg.lastNotifiedKey = stateKey;
        await this.store.save();
      }
      const result = { enabled: true, state, code, tier, tierLow, current, takenBy: taken, prevState };
      if (shouldAlert) {
        try { await this.notifyOwner(client, guild, cfg, result); }
        catch (err) { this.log('[LOCKURL] alerte ' + id + ': ' + (err && err.message ? err.message : err)); }
      }
      return result;
    } finally {
      this._busy.delete(id);
    }
  }

  async handleGuildUpdate(client, oldGuild, newGuild) {
    const guild = newGuild || oldGuild;
    if (!guild || !guild.id) return null;
    const cfg = this.config(guild.id);
    if (!cfg.enabled || !cfg.code) return null;
    return this.checkGuild(client, guild.id, { silent: false });
  }

  async resumeAll(client) {
    if (!client || !client.guilds) return;
    const guilds = this.store.data && this.store.data.guilds ? this.store.data.guilds : {};
    for (const guildId of Object.keys(guilds)) {
      const lu = guilds[guildId] && guilds[guildId].lockurl;
      if (!lu || !lu.enabled || !lu.code) continue;
      try {
        await this.checkGuild(client, guildId, { silent: false });
      } catch (err) {
        this.log('[LOCKURL] reprise ' + guildId + ': ' + (err && err.message ? err.message : err));
      }
    }
  }

  async tick(clients) {
    const list = Array.isArray(clients) ? clients.filter((client) => client && typeof client.isReady === 'function' && client.isReady()) : [];
    if (!list.length) return;
    const guilds = this.store.data && this.store.data.guilds ? this.store.data.guilds : {};
    for (const guildId of Object.keys(guilds)) {
      const lu = guilds[guildId] && guilds[guildId].lockurl;
      if (!lu || !lu.enabled || !lu.code) continue;
      const client = list.find((c) => c.guilds && c.guilds.cache && c.guilds.cache.has(guildId));
      if (!client) continue;
      try {
        await this.checkGuild(client, guildId, { silent: false });
      } catch (err) {
        this.log('[LOCKURL] verification ' + guildId + ': ' + (err && err.message ? err.message : err));
      }
    }
  }

  start(getClients, intervalMs) {
    if (this.interval) return;
    const configured = Number(intervalMs) || Number(process.env.LOCKURL_INTERVAL_MS) || 30000;
    const ms = Math.max(15000, Math.min(600000, configured));
    const run = () => {
      let clients = [];
      try { clients = typeof getClients === 'function' ? getClients() : []; } catch (err) { clients = []; }
      return this.tick(clients).catch((err) => this.log('[LOCKURL] tick: ' + (err && err.message ? err.message : err)));
    };
    this.interval = setInterval(run, ms);
    if (this.interval.unref) this.interval.unref();
    this.firstTimer = setTimeout(run, 5000);
    if (this.firstTimer.unref) this.firstTimer.unref();
    this.log('[LOCKURL] surveillance active (toutes les ' + Math.round(ms / 1000) + 's)');
  }

  stop() {
    if (this.interval) clearInterval(this.interval);
    if (this.firstTimer) clearTimeout(this.firstTimer);
    this.interval = null;
    this.firstTimer = null;
  }

  buildAlert(guild, cfg, info) {
    const code = info.code;
    const url = 'discord.gg/' + code;
    let color = 0xF59E0B;
    let title = 'Protection URL — état modifié';
    let description = '';
    if (info.state === 'waiting_boosts') {
      color = 0xF59E0B;
      title = 'Boost niveau 3 perdu — URL libérée';
      description = 'Le serveur **' + String(guild.name || '').slice(0, 90) + '** n\'a plus le niveau 3 de boosts : Discord a libéré `' + url + '`. Un autre serveur peut désormais prendre ce code.\n\n' +
        'Le code **' + code + '** reste verrouillé dans le bot : seul le propriétaire du serveur peut le modifier ou le retirer avec `+lockurl off`. Le bot surveille le code et t\'alerte immédiatement s\'il est pris.\n\n' +
        'Dès que le serveur retrouve le niveau 3, remets `' + code + '` dans **Paramètres du serveur → Vanity URL**. ' + BOT_RESTRICTION;
    } else if (info.state === 'taken') {
      color = 0xEF4444;
      title = 'URL ' + url + ' prise par un autre serveur';
      description = 'Le code verrouillé **' + code + '** est maintenant utilisé par ' +
        (info.takenBy && info.takenBy.guildName ? '**' + String(info.takenBy.guildName).slice(0, 90) + '**' + (info.takenBy.guildId ? ' (`' + info.takenBy.guildId + '`)' : '') : 'un autre serveur') + '.\n\n' +
        'Le verrou reste actif côté bot : seul le propriétaire du serveur peut décider de garder ce code, d\'en choisir un autre ou de libérer le verrou avec `+lockurl off`. ' + BOT_RESTRICTION;
    } else if (info.state === 'changed') {
      color = 0xEF4444;
      title = 'URL du serveur modifiée';
      description = 'L\'URL actuelle de **' + String(guild.name || '').slice(0, 90) + '** est `discord.gg/' + (info.current || '?') + '` au lieu du code verrouillé **' + code + '**.\n\n' +
        'Remets `' + code + '` dans **Paramètres du serveur → Vanity URL** pour retrouver l\'URL verrouillée. ' + BOT_RESTRICTION;
    } else if (info.state === 'not_applied') {
      color = 0xF59E0B;
      title = 'URL verrouillée pas encore appliquée';
      description = '**' + String(guild.name || '').slice(0, 90) + '** a le niveau 3 de boosts mais aucune vanity URL `' + code + '` n\'est active.\n\n' +
        'Va dans **Paramètres du serveur → Vanity URL** et définis `' + code + '` : le bot prendra ensuite le relais pour la surveillance et les alertes. ' + BOT_RESTRICTION;
    } else if (info.state === 'active' && info.tierLow) {
      color = 0xF59E0B;
      title = 'Niveau 3 perdu — URL encore active';
      description = 'Le serveur **' + String(guild.name || '').slice(0, 90) + '** est repassé sous le niveau 3 de boosts. L\'URL `' + url + '` est encore assignée mais Discord peut la libérer à tout moment.\n\n' +
        'Le verrou reste actif : si l\'URL est libérée ou prise par un autre serveur, le bot t\'alerte immédiatement.';
    } else if (info.state === 'active') {
      color = 0x22C55E;
      title = 'URL verrouillée de nouveau active';
      description = 'L\'URL `' + url + '` est de nouveau active sur **' + String(guild.name || '').slice(0, 90) + '** et reste sous surveillance 24h/24.';
    } else {
      description = 'État de la protection URL : `' + stateLabel(info.state, info.tierLow) + '`.';
    }
    const embed = new EmbedBuilder()
      .setColor(color)
      .setAuthor({ name: 'Supermacy  •  Protection URL' })
      .setTitle(title)
      .setDescription(description)
      .addFields(
        { name: emoji.server + '  Serveur', value: '**' + String(guild.name || 'Serveur').slice(0, 80) + '**\n`' + guild.id + '`', inline: true },
        { name: emoji.link + '  Code verrouillé', value: '`' + code + '`\n' + url, inline: true },
        { name: emoji.stats + '  État', value: stateLabel(info.state, info.tierLow), inline: true },
        { name: emoji.ping + '  Niveau de boost', value: 'Niveau **' + (info.tier === null || info.tier === undefined ? '?' : info.tier) + '**', inline: true },
        { name: emoji.server + '  URL actuelle', value: info.current ? '`discord.gg/' + info.current + '`' : 'Aucune', inline: true },
      )
      .setFooter({ text: 'Supermacy  •  Protection URL  •  +lockurl status' })
      .setTimestamp(new Date());
    if (info.takenBy && info.takenBy.guildId) {
      embed.addFields({ name: emoji.warning + '  Pris par', value: (info.takenBy.guildName ? '**' + String(info.takenBy.guildName).slice(0, 80) + '**\n' : '') + '`' + info.takenBy.guildId + '`', inline: true });
    }
    return embed;
  }

  async notifyOwner(client, guild, cfg, info) {
    const embed = runWithClientEmojis(client, () => this.buildAlert(guild, cfg, info));
    let delivered = false;
    try {
      if (guild.ownerId && client && client.users && typeof client.users.fetch === 'function') {
        const owner = await client.users.fetch(guild.ownerId);
        if (owner && typeof owner.send === 'function') {
          await owner.send({ embeds: [embed] });
          delivered = true;
        }
      }
    } catch (err) {
      delivered = false;
    }
    if (!delivered) {
      try {
        const guildCfg = this.store.guild(guild.id);
        const logId = guildCfg && guildCfg.antiraid ? guildCfg.antiraid.logChannelId : null;
        let channel = null;
        if (guild.channels) {
          if (logId && guild.channels.cache && typeof guild.channels.cache.get === 'function') channel = guild.channels.cache.get(logId) || null;
          if (!channel && logId && typeof guild.channels.fetch === 'function') {
            try { channel = await guild.channels.fetch(logId); } catch (err) { channel = null; }
          }
          if (!channel && guild.systemChannel) channel = guild.systemChannel;
        }
        if (channel && typeof channel.send === 'function') {
          const content = guild.ownerId ? '<@' + guild.ownerId + '>' : '';
          await channel.send({ content, embeds: [embed], allowedMentions: guild.ownerId ? { users: [guild.ownerId] } : { parse: [] } });
          delivered = true;
        }
      } catch (err) {
        this.log('[LOCKURL] alerte salon impossible: ' + (err && err.message ? err.message : err));
      }
    }
    this.log('[LOCKURL] alerte ' + info.state + ' pour ' + (guild.name || guild.id) + ' (' + guild.id + ')');
    return delivered;
  }
}

module.exports = { VanityLock, extractCode, defaultResolveInvite, stateLabel, CODE_RE, ALERT_STATES, BOT_RESTRICTION };

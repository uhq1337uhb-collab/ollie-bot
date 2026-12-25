const { ChannelType } = require('discord.js');
const { emoji } = require('../commands/_emojis');
const { isWhitelistedMember } = require('./whitelist');

const TEXT_TYPES = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement]);

function actionLabel(action) {
  if (action === 'kick') return 'Expulsion des nouveaux comptes';
  if (action === 'lock') return 'Verrouillage des salons';
  return 'Verrouillage + expulsion';
}

/* Moteur anti-raid : filtre d'age, detection de vague de joins, verrouillage auto. */
class AntiRaid {
  constructor(options) {
    const opts = options || {};
    this.store = opts.store;
    this.log = typeof opts.log === 'function' ? opts.log : () => {};
    this.ownerId = String(opts.ownerId || '');
    this.ownerIds = new Set();
    if (opts.ownerIds) {
      const raw = typeof opts.ownerIds.forEach === 'function' ? [...opts.ownerIds] : String(opts.ownerIds).split(/[,\s;]+/);
      for (const id of raw) if (String(id || '').trim()) this.ownerIds.add(String(id).trim());
    }
    if (this.ownerId) this.ownerIds.add(this.ownerId);
    this.joinTimes = new Map();
    this.timers = new Map();
    this.lastKickAlert = new Map();
  }

  cfg(guildId) {
    return this.store.guild(guildId).antiraid;
  }

  isExempt(member, cfg) {
    const id = String(member.id || (member.user && member.user.id) || '');
    if (!id) return true;
    if (this.ownerIds.has(id)) return true;
    if (member.guild && String(member.guild.ownerId) === id) return true;
    return isWhitelistedMember(member, cfg);
  }

  brand(guild) {
    try { return guild.client && guild.client.user ? guild.client.user.username : 'Supermacy'; }
    catch (err) { return 'Supermacy'; }
  }

  author(guild, suffix) {
    return { name: this.brand(guild) + '  •  Anti-raid  •  ' + suffix };
  }

  async sendAlert(guild, embed, cfg) {
    const candidates = [];
    if (cfg && cfg.logChannelId) {
      const cached = guild.channels.cache.get(cfg.logChannelId);
      if (cached) candidates.push(cached);
      else {
        try { const fetched = await guild.channels.fetch(cfg.logChannelId); if (fetched) candidates.push(fetched); } catch (err) { /* ignore */ }
      }
    }
    if (guild.systemChannel) candidates.push(guild.systemChannel);
    for (const ch of guild.channels.cache.values()) {
      if (ch && TEXT_TYPES.has(ch.type) && !candidates.includes(ch)) candidates.push(ch);
    }
    for (const ch of candidates) {
      try {
        if (!ch || typeof ch.send !== 'function') continue;
        await ch.send({ embeds: [embed], allowedMentions: { parse: [] } });
        return true;
      } catch (err) { /* salon suivant */ }
    }
    return false;
  }

  async lockChannels(guild, cfg, reason) {
    const locked = [];
    const everyone = guild.roles && guild.roles.everyone;
    if (!everyone) return locked;
    for (const ch of guild.channels.cache.values()) {
      if (!ch || !TEXT_TYPES.has(ch.type) || !ch.permissionOverwrites || typeof ch.permissionOverwrites.edit !== 'function') continue;
      if (cfg.lockedChannels.includes(ch.id)) continue;
      try {
        await ch.permissionOverwrites.edit(everyone.id, {
          SendMessages: false,
          SendMessagesInThreads: false,
          CreatePublicThreads: false,
          AddReactions: false,
        }, { reason: reason || 'Anti-raid: verrouillage automatique' });
        cfg.lockedChannels.push(ch.id);
        locked.push(ch.id);
      } catch (err) {
        this.log('[ANTIRAID] verrouillage impossible #' + (ch.name || ch.id) + ': ' + (err && err.message ? err.message : err));
      }
    }
    return locked;
  }

  async unlockChannels(guild, cfg, reason) {
    const ids = Array.isArray(cfg.lockedChannels) ? cfg.lockedChannels.slice() : [];
    let unlocked = 0;
    for (const id of ids) {
      let ch = guild.channels.cache.get(id);
      if (!ch) {
        try { ch = await guild.channels.fetch(id); } catch (err) { ch = null; }
      }
      if (ch && ch.permissionOverwrites && typeof ch.permissionOverwrites.edit === 'function') {
        try {
          await ch.permissionOverwrites.edit(guild.roles.everyone.id, {
            SendMessages: null,
            SendMessagesInThreads: null,
            CreatePublicThreads: null,
            AddReactions: null,
          }, { reason: reason || 'Anti-raid: fin du verrouillage' });
          unlocked++;
        } catch (err) {
          this.log('[ANTIRAID] deverrouillage impossible #' + (ch.name || id) + ': ' + (err && err.message ? err.message : err));
        }
      }
    }
    cfg.lockedChannels = [];
    return unlocked;
  }

  scheduleUnlock(guildId, until) {
    this.clearTimer(guildId);
    const delay = Math.max(1000, Math.min(2147483000, Number(until) - Date.now()));
    const timer = setTimeout(() => {
      this.timers.delete(guildId);
      this.autoUnlock(guildId).catch(err => this.log('[ANTIRAID] auto-unlock: ' + (err && err.message ? err.message : err)));
    }, delay);
    if (timer.unref) timer.unref();
    this.timers.set(guildId, timer);
  }

  clearTimer(guildId) {
    const t = this.timers.get(guildId);
    if (t) clearTimeout(t);
    this.timers.delete(guildId);
  }

  async autoUnlock(guildId) {
    const master = this.store.getMasterClient();
    const guild = master && master.guilds ? master.guilds.cache.get(guildId) : null;
    if (!guild) return;
    const cfg = this.cfg(guildId);
    if (cfg.raidUntil && cfg.raidUntil > Date.now()) {
      this.scheduleUnlock(guildId, cfg.raidUntil);
      return;
    }
    await this.stopGuild(guild, { reason: 'Fin du verrouillage automatique' });
  }

  async triggerRaid(guild, cfg, info) {
    const details = info || {};
    const now = Date.now();
    const durationMs = Math.max(30, cfg.lockSeconds || 600) * 1000;
    const alreadyActive = cfg.raidUntil && cfg.raidUntil > now;
    if (!alreadyActive || details.manual) {
      cfg.raidUntil = now + durationMs;
      const locked = (cfg.action !== 'kick' || details.manual)
        ? await this.lockChannels(guild, cfg, details.manual ? 'Anti-raid: verrouillage manuel' : 'Anti-raid: vague de joins detectee')
        : [];
      this.scheduleUnlock(guild.id, cfg.raidUntil);
      await this.store.save();
      const until = Math.floor(cfg.raidUntil / 1000);
      const embed = {
        color: 0xEF4444,
        author: this.author(guild, details.manual ? 'Verrouillage manuel' : 'Raid detecte'),
        title: emoji.warning + '  ' + (details.manual ? 'Mode anti-raid active' : 'Raid detecte — protection declenchee'),
        description: '> ' + (details.manual
          ? 'Le verrouillage a ete declenche manuellement par un administrateur.'
          : '**' + details.joins + ' joins en ' + cfg.windowSeconds + ' s** — le seuil de **' + cfg.threshold + '** est atteint.'),
        fields: [
          { name: emoji.moderation + '  Action', value: actionLabel(details.manual && cfg.action === 'kick' ? 'lock' : cfg.action), inline: true },
          { name: emoji.rocket + '  Salons verrouilles', value: locked.length ? String(locked.length) : String(cfg.lockedChannels.length || 0), inline: true },
          { name: emoji.ping + '  Fin automatique', value: '<t:' + until + ':R>  (<t:' + until + ':T>)', inline: true },
          { name: emoji.server + '  Serveur', value: guild.name + ' (' + guild.id + ')', inline: false },
        ],
        footer: { text: 'Supermacy Anti-raid  •  +' + this.store.prefix + 'antiraid-unlock pour lever immediatement' },
        timestamp: new Date().toISOString(),
      };
      await this.sendAlert(guild, embed, cfg);
      this.log('[ANTIRAID] ' + (details.manual ? 'verrouillage manuel' : 'raid detecte') + ' sur ' + guild.name + ' (' + guild.id + ')');
      return true;
    }
    this.scheduleUnlock(guild.id, cfg.raidUntil);
    return false;
  }

  async stopGuild(guild, options) {
    const opts = options || {};
    const cfg = this.cfg(guild.id);
    this.clearTimer(guild.id);
    const wasActive = !!(cfg.raidUntil && cfg.raidUntil > Date.now()) || (cfg.lockedChannels && cfg.lockedChannels.length);
    cfg.raidUntil = null;
    const unlocked = await this.unlockChannels(guild, cfg, opts.reason || 'Anti-raid: fin du verrouillage');
    if (wasActive || unlocked || opts.force) {
      await this.store.save();
      if (opts.alert !== false) {
        const embed = {
          color: 0x22C55E,
          author: this.author(guild, 'Fin du verrouillage'),
          title: emoji.check + '  Verrouillage leve',
          description: '> ' + (opts.reason || 'Le serveur est de nouveau ouvert.') + (unlocked ? '\n> **' + unlocked + '** salon(s) deverrouille(s).' : ''),
          footer: { text: 'Supermacy Anti-raid' },
          timestamp: new Date().toISOString(),
        };
        await this.sendAlert(guild, embed, cfg);
      }
    }
    return unlocked;
  }

  async handleMemberAdd(member) {
    try {
      if (!member || !member.guild || !member.user || member.user.bot) return;
      const guild = member.guild;
      const cfg = this.cfg(guild.id);
      if (!cfg.enabled) return;
      const now = Date.now();
      const windowMs = Math.max(3, cfg.windowSeconds) * 1000;
      const times = (this.joinTimes.get(guild.id) || []).filter(t => t > now - windowMs);
      times.push(now);
      this.joinTimes.set(guild.id, times);
      const exempt = this.isExempt(member, cfg);
      const raidActive = !!(cfg.raidUntil && cfg.raidUntil > now);
      const ageDays = (now - (member.user.createdTimestamp || now)) / 86400000;
      const tooYoung = cfg.minAccountAgeDays > 0 && ageDays < cfg.minAccountAgeDays;
      let kicked = false;
      let kickReason = null;
      if (!exempt) {
        const raidKick = raidActive && cfg.action !== 'lock';
        if (tooYoung || raidKick) {
          kickReason = tooYoung
            ? 'Anti-raid: compte cree il y a ' + Math.max(0, Math.floor(ageDays * 10) / 10) + ' j (minimum ' + cfg.minAccountAgeDays + ' j)'
            : 'Anti-raid: nouveau membre refuse pendant le verrouillage';
          try {
            await member.kick(kickReason);
            kicked = true;
            this.log('[ANTIRAID] kick ' + member.user.username + ' (' + member.id + ') sur ' + guild.name + ' : ' + kickReason);
          } catch (err) {
            this.log('[ANTIRAID] kick impossible ' + member.id + ': ' + (err && err.message ? err.message : err));
          }
        }
      }
      if (times.length >= cfg.threshold && !raidActive) {
        await this.triggerRaid(guild, cfg, { joins: times.length, kicked });
        return;
      }
      if (kicked && !raidActive) {
        const last = this.lastKickAlert.get(guild.id) || 0;
        if (now - last > 4000) {
          this.lastKickAlert.set(guild.id, now);
          const embed = {
            color: 0xF59E0B,
            author: this.author(guild, 'Filtre de securite'),
            title: emoji.cross + '  Nouveau compte refuse',
            description: '> **' + (member.user.username || 'membre') + '** (<@' + member.id + '>) a ete expulse a l\'arrivee.\n> ' + kickReason,
            fields: [
              { name: emoji.members + '  Compte cree', value: ageDays < 1 ? 'il y a ' + Math.max(1, Math.round(ageDays * 24)) + ' h' : 'il y a ' + Math.floor(ageDays) + ' j', inline: true },
              { name: emoji.moderation + '  Regle', value: 'Comptes de moins de **' + cfg.minAccountAgeDays + ' j**', inline: true },
            ],
            footer: { text: 'Supermacy Anti-raid  •  +antiraid-age pour modifier' },
            timestamp: new Date().toISOString(),
          };
          await this.sendAlert(guild, embed, cfg);
        }
      }
    } catch (err) {
      this.log('[ANTIRAID] erreur: ' + (err && err.message ? err.message : err));
    }
  }

  async resumeAll(client) {
    if (!client || !client.guilds) return;
    for (const guild of client.guilds.cache.values()) {
      const g = this.store.data.guilds[guild.id];
      if (!g || !g.antiraid) continue;
      const cfg = g.antiraid;
      if (cfg.raidUntil && cfg.raidUntil > Date.now()) {
        this.scheduleUnlock(guild.id, cfg.raidUntil);
      } else if (cfg.raidUntil || (cfg.lockedChannels && cfg.lockedChannels.length)) {
        await this.stopGuild(guild, { reason: 'Verrouillage expire pendant le redemarrage', alert: false, force: true });
      }
    }
  }

  stopAll() {
    for (const guildId of [...this.timers.keys()]) this.clearTimer(guildId);
  }
}

module.exports = { AntiRaid };

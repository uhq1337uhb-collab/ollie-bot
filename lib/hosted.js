const fs = require('fs');
const path = require('path');
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { normalizeBotConfig } = require('./bot-config');

const SNAPSHOT_FILE = 'supermacy-buyers.json';
const MAX_PREFIX_LENGTH = 5;
/* Prefix propre a chaque bot heberge : 1 a 5 caracteres, sans espace. */
function normalizePrefix(input, fallback) {
  const fb = fallback === undefined ? null : fallback;
  if (input === null || input === undefined) return fb;
  const raw = String(input).trim();
  if (!raw || raw.length > MAX_PREFIX_LENGTH || [...raw].some((ch) => ch.charCodeAt(0) <= 32)) return fb;
  return raw;
}

function normalizeId(input) {
  const raw = String(input || '').trim();
  const mention = /^<@!?(\d+)>$/.exec(raw);
  return mention ? mention[1] : raw;
}

function validId(id) {
  return /^\d{17,20}$/.test(id);
}

function addMonthsUtc(date, months) {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

/* Duree d'abonnement acheteur : "1 mois", "2 mois", "30j", "1 an", "permanent"... */
function parseBuyerDuration(input) {
  const raw = String(input === null || input === undefined ? '' : input)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
  if (!raw) return { ok: false, error: 'Durée manquante : précise par exemple 1 mois, 2 mois, 30j ou permanent.' };
  if (/^(permanent|permanente|illimite|illimitee|a vie|vie|jamais|never|none|0)$/.test(raw)) {
    return { ok: true, permanent: true, ms: null, expiresAt: null, label: 'Permanent' };
  }
  const compact = raw.replace(/\s+/g, '');
  const match = /^(\d{1,4})(minutes?|mins?|heures?|hrs?|h|jours?|j|days?|d|semaines?|sem|weeks?|w|mois|month|months|m|annees?|annee|ans?|an|years?|y|a)$/.exec(compact);
  if (!match) return { ok: false, error: 'Durée invalide. Exemples : 1 mois, 2 mois, 6 mois, 1 an, 30j, 12h, permanent.' };
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount < 1) return { ok: false, error: 'La durée doit être supérieure à 0.' };
  const unit = match[2];
  const now = new Date();
  let expires;
  let labelUnit;
  if (/^(m|mois|month|months)$/.test(unit)) {
    if (amount > 120) return { ok: false, error: 'Durée maximale : 120 mois (10 ans).' };
    expires = addMonthsUtc(now, amount);
    labelUnit = 'mois';
  } else if (/^(a|an|ans|annee|annees|y|year|years)$/.test(unit)) {
    if (amount > 10) return { ok: false, error: 'Durée maximale : 10 ans.' };
    expires = addMonthsUtc(now, amount * 12);
    labelUnit = amount > 1 ? 'ans' : 'an';
  } else {
    let unitMs = 0;
    if (/^(j|jour|jours|d|day|days)$/.test(unit)) { unitMs = 86400000; labelUnit = amount > 1 ? 'jours' : 'jour'; }
    else if (/^(sem|semaine|semaines|w|week|weeks)$/.test(unit)) { unitMs = 7 * 86400000; labelUnit = amount > 1 ? 'semaines' : 'semaine'; }
    else if (/^(h|heure|heures|hr|hrs)$/.test(unit)) { unitMs = 3600000; labelUnit = amount > 1 ? 'heures' : 'heure'; }
    else if (/^(min|mins|minute|minutes)$/.test(unit)) { unitMs = 60000; labelUnit = amount > 1 ? 'minutes' : 'minute'; }
    else return { ok: false, error: 'Unité de durée non reconnue.' };
    const ms = amount * unitMs;
    if (ms > 10 * 366 * 86400000) return { ok: false, error: 'Durée maximale : 10 ans.' };
    expires = new Date(now.getTime() + ms);
  }
  return { ok: true, permanent: false, ms: expires.getTime() - now.getTime(), expiresAt: expires.toISOString(), label: amount + ' ' + labelUnit };
}

/**
 * Gere les bots Discord heberges pour les acheteurs.
 * Chaque acheteur fournit son identifiant utilisateur et le token du bot a heberger.
 * Les clients discord.js sont lances dans le meme processus que le bot principal.
 */
class HostedBots {
  constructor(options) {
    const opts = options || {};
    this.ownerId = String(opts.ownerId || '');
    this.log = typeof opts.log === 'function' ? opts.log : function () {};
    this.createClient = opts.createClient;
    this.attachClient = opts.attachClient;
    this.getMasterClient = opts.getMasterClient;
    this.syncEmojis = typeof opts.syncEmojis === 'function' ? opts.syncEmojis : null;
    this.dataFile = opts.dataFile || path.join(__dirname, '..', 'data', 'buyers.json');
    this.defaultPrefix = normalizePrefix(opts.defaultPrefix, '+');
    this.guildId = String(opts.guildId || process.env.BACKUP_GUILD_ID || '1585743754474692720');
    this.channelName = opts.channelName || 'supermacy-buyers';
    this.entries = new Map();
    this.backupChannel = null;
    this._writeChain = Promise.resolve();
    this._loaded = false;
    this._localSavedAt = null;
  }

  /* ---------- Persistance locale + sauvegarde Discord ---------- */

  serializeEntry(entry) {
    return {
      userId: entry.userId,
      token: entry.token,
      botId: entry.botId || null,
      botName: entry.botName || null,
      botTag: entry.botTag || null,
      avatar: entry.avatar || null,
      addedAt: entry.addedAt || new Date().toISOString(),
      addedBy: entry.addedBy || null,
      expiresAt: entry.expiresAt || null,
      prefix: normalizePrefix(entry.prefix, this.defaultPrefix),
      botConfig: normalizeBotConfig(entry.botConfig),
    };
  }

  entryFromRaw(raw) {
    if (!raw || !validId(String(raw.userId || '')) || typeof raw.token !== 'string' || !raw.token) return null;
    const expiresAt = typeof raw.expiresAt === 'string' && Number.isFinite(Date.parse(raw.expiresAt))
      ? new Date(raw.expiresAt).toISOString()
      : null;
    const expired = !!(expiresAt && Date.parse(expiresAt) <= Date.now());
    return {
      userId: String(raw.userId),
      token: raw.token,
      botId: raw.botId || null,
      botName: raw.botName || null,
      botTag: raw.botTag || null,
      avatar: raw.avatar || null,
      addedAt: raw.addedAt || new Date().toISOString(),
      addedBy: raw.addedBy || null,
      expiresAt,
      prefix: normalizePrefix(raw.prefix, this.defaultPrefix),
      botConfig: normalizeBotConfig(raw.botConfig),
      status: expired ? 'expired' : 'offline',
      lastError: expired ? 'Abonnement expiré.' : null,
      startedAt: null,
      emojiSync: null,
      client: null,
    };
  }

  isExpired(entry, now) {
    return !!(entry && entry.expiresAt && Date.parse(entry.expiresAt) <= (now || Date.now()));
  }

  publicEntry(entry) {
    const expired = this.isExpired(entry);
    return {
      userId: entry.userId,
      botId: entry.botId || null,
      botName: entry.botName || null,
      botTag: entry.botTag || null,
      avatar: entry.avatar || null,
      addedAt: entry.addedAt || null,
      addedBy: entry.addedBy || null,
      expiresAt: entry.expiresAt || null,
      prefix: normalizePrefix(entry.prefix, this.defaultPrefix),
      expired,
      status: expired ? 'expired' : (entry.status || 'offline'),
      lastError: expired ? 'Abonnement expiré.' : (entry.lastError || null),
      startedAt: entry.startedAt || null,
      emojiSync: entry.emojiSync || null,
      botConfig: normalizeBotConfig(entry.botConfig),
    };
  }

  listPublic() {
    return [...this.entries.values()]
      .map((e) => this.publicEntry(e))
      .sort((a, b) => String(a.addedAt || '').localeCompare(String(b.addedAt || '')));
  }

  stats() {
    const list = this.listPublic();
    return {
      total: list.length,
      online: list.filter((e) => e.status === 'online').length,
      error: list.filter((e) => e.status === 'error').length,
      expired: list.filter((e) => e.expired).length,
      bots: list,
    };
  }

  loadLocal() {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.dataFile, 'utf8'));
      const list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.buyers) ? parsed.buyers : []);
      this._localSavedAt = parsed && parsed.savedAt ? String(parsed.savedAt) : null;
      return list;
    } catch (err) {
      return null;
    }
  }

  saveLocal() {
    try {
      const dir = path.dirname(this.dataFile);
      fs.mkdirSync(dir, { recursive: true });
      const payload = {
        version: 1,
        savedAt: new Date().toISOString(),
        buyers: [...this.entries.values()].map((e) => this.serializeEntry(e)),
      };
      const tmp = this.dataFile + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
      fs.renameSync(tmp, this.dataFile);
      this._localSavedAt = payload.savedAt;
      return true;
    } catch (err) {
      this.log('[HOSTED] sauvegarde locale impossible: ' + (err && err.message ? err.message : err));
      return false;
    }
  }

  async ensureBackupChannel() {
    if (this.backupChannel) return this.backupChannel;
    const master = this.getMasterClient();
    if (!master || !master.isReady || !master.isReady()) return null;
    let guild = master.guilds.cache.get(this.guildId);
    if (!guild) guild = master.guilds.cache.first();
    if (!guild) return null;
    try {
      const channels = await guild.channels.fetch();
      let channel = channels.find((c) => c && c.type === ChannelType.GuildText && c.name === this.channelName);
      if (!channel) {
        channel = await guild.channels.create({
          name: this.channelName,
          type: ChannelType.GuildText,
          topic: 'Sauvegarde privee des bots heberges par Supermacy - ne pas partager.',
          permissionOverwrites: [
            { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
            {
              id: master.user.id,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.ReadMessageHistory,
                PermissionFlagsBits.AttachFiles,
                PermissionFlagsBits.ManageMessages,
              ],
            },
          ],
        });
        this.log('[HOSTED] salon de sauvegarde cree: #' + this.channelName);
      }
      this.backupChannel = channel;
      return channel;
    } catch (err) {
      this.log('[HOSTED] salon de sauvegarde indisponible: ' + (err && err.message ? err.message : err));
      return null;
    }
  }

  async syncBackup() {
    const master = this.getMasterClient();
    if (!master || !master.isReady || !master.isReady()) return false;
    const channel = await this.ensureBackupChannel();
    if (!channel) return false;
    try {
      const snapshot = {
        version: 1,
        savedAt: new Date().toISOString(),
        buyers: [...this.entries.values()].map((e) => {
          const s = this.serializeEntry(e);
          return { userId: s.userId, token: s.token, addedAt: s.addedAt, addedBy: s.addedBy, expiresAt: s.expiresAt || null, prefix: s.prefix, botConfig: s.botConfig };
        }),
      };
      const old = await channel.messages.fetch({ limit: 20 });
      for (const msg of old.values()) {
        if (msg.author && msg.author.id === master.user.id) {
          await msg.delete().catch(() => {});
        }
      }
      await channel.send({
        content: 'Sauvegarde des bots heberges (' + snapshot.buyers.length + ') - ' + new Date().toISOString(),
        files: [{ attachment: Buffer.from(JSON.stringify(snapshot, null, 2), 'utf8'), name: SNAPSHOT_FILE }],
      });
      return true;
    } catch (err) {
      this.log('[HOSTED] synchronisation sauvegarde impossible: ' + (err && err.message ? err.message : err));
      return false;
    }
  }

  persist() {
    this.saveLocal();
    this._writeChain = this._writeChain
      .then(() => this.syncBackup())
      .catch((err) => this.log('[HOSTED] persist: ' + (err && err.message ? err.message : err)));
    return this._writeChain;
  }

  async restoreFromDiscord() {
    const channel = await this.ensureBackupChannel();
    if (!channel) return null;
    try {
      const messages = await channel.messages.fetch({ limit: 20 });
      const withFile = messages.find((msg) => msg.attachments && msg.attachments.some((a) => a.name === SNAPSHOT_FILE));
      if (!withFile) return null;
      const attachment = withFile.attachments.find((a) => a.name === SNAPSHOT_FILE);
      const res = await fetch(attachment.url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data || !Array.isArray(data.buyers)) return null;
      return data;
    } catch (err) {
      this.log('[HOSTED] lecture sauvegarde Discord impossible: ' + (err && err.message ? err.message : err));
      return null;
    }
  }

  async restore() {
    const localRaw = this.loadLocal();
    let snapshot = null;
    try { snapshot = await this.restoreFromDiscord(); } catch (err) { snapshot = null; }

    let chosen = null;
    const localSavedAt = this._localSavedAt || '';
    const remoteSavedAt = snapshot && snapshot.savedAt ? String(snapshot.savedAt) : '';
    if (snapshot && remoteSavedAt >= localSavedAt) chosen = snapshot.buyers;
    else if (localRaw) chosen = localRaw;
    else if (snapshot) chosen = snapshot.buyers;

    this.entries.clear();
    let restored = 0;
    for (const raw of (chosen || [])) {
      const entry = this.entryFromRaw(raw);
      if (!entry || this.entries.has(entry.userId)) continue;
      this.entries.set(entry.userId, entry);
      restored++;
    }
    this._loaded = true;
    if (restored) this.saveLocal();
    this.log('[HOSTED] ' + restored + ' bot(s) heberge(s) restaure(s) (' + (snapshot ? 'sauvegarde Discord + locale' : 'fichier local') + ')');
    return restored;
  }

  /* ---------- Validation et cycle de vie des clients ---------- */

  async validateToken(token) {
    const t = String(token || '').trim();
    if (!/^[A-Za-z0-9_.-]{25,}$/.test(t) || !t.includes('.')) {
      return { ok: false, error: 'Format de token invalide.' };
    }
    try {
      const res = await fetch('https://discord.com/api/v10/users/@me', {
        headers: { Authorization: 'Bot ' + t, 'User-Agent': 'DiscordBot (Supermacy, 1.0)' },
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 401) return { ok: false, error: 'Token refuse par Discord (401).' };
      if (!res.ok) return { ok: false, error: 'Discord a repondu ' + res.status + '.' };
      const user = await res.json();
      if (!user || !user.bot || !user.id) return { ok: false, error: "Ce token n'appartient pas a un bot." };
      return { ok: true, user };
    } catch (err) {
      return { ok: false, error: 'Verification impossible: ' + (err && err.message ? err.message : err) };
    }
  }

  async stopEntry(entry) {
    const client = entry && entry.client;
    entry.client = null;
    entry.status = 'offline';
    entry.startedAt = null;
    if (!client) return;
    try {
      if (typeof client.removeAllListeners === 'function') client.removeAllListeners();
      await Promise.resolve(client.destroy()).catch(() => {});
    } catch (err) { /* client deja detruit */ }
  }

  startEntry(entry, options) {
    const opts = options || {};
    const timeoutMs = opts.timeoutMs || 35000;
    return new Promise((resolve) => {
      let settled = false;
      let client;
      let timer;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(result);
      };
      try {
        if (this.isExpired(entry)) {
          entry.status = 'expired';
          entry.lastError = 'Abonnement expiré.';
          finish({ ok: false, error: 'Abonnement expiré : renouvelle avec +addbuyer.' });
          return;
        }
        if (entry.client) {
          try { entry.client.destroy(); } catch (err) { /* ignore */ }
          entry.client = null;
        }
        entry.status = 'starting';
        entry.lastError = null;
        entry.startedAt = null;
        entry.emojiSync = null;
        entry.botConfig = normalizeBotConfig(entry.botConfig);
        client = this.createClient();
        client.__hostedFor = entry.userId;
        client.__hostedEntry = entry;
        client.__botConfig = entry.botConfig;
        entry.client = client;
        this.attachClient(client, entry);
        client.once('clientReady', () => {
          entry.status = 'online';
          entry.startedAt = Date.now();
          entry.botId = client.user.id;
          entry.botName = client.user.username;
          entry.botTag = client.user.tag;
          try { entry.avatar = client.user.displayAvatarURL({ size: 128 }); } catch (err) { entry.avatar = null; }
          this.log('[HOSTED] bot de ' + entry.userId + ' connecte: ' + entry.botTag + ' (' + entry.botId + ')');
          if (this.syncEmojis) {
            const clientRef = client;
            const emojiPromise = Promise.resolve().then(() => this.syncEmojis(clientRef)).then((result) => {
              entry.emojiSync = result || null;
              if (result && !result.ok) this.log('[HOSTED] emojis incomplets pour ' + entry.userId + ': ' + (result.error || (result.failed + ' echec(s)')));
              return result;
            }).catch((err) => {
              entry.emojiSync = { ok: false, total: 0, uploaded: 0, existing: 0, failed: 0, error: String(err && err.message ? err.message : err).slice(0, 200), at: new Date().toISOString() };
              this.log('[HOSTED] synchronisation emojis impossible pour ' + entry.userId + ': ' + entry.emojiSync.error);
              return entry.emojiSync;
            });
            clientRef.__emojiReady = emojiPromise;
            entry._emojiPromise = emojiPromise;
          }
          finish({ ok: true });
        });
        client.on('error', (err) => {
          entry.lastError = String(err && err.message ? err.message : err).slice(0, 300);
          this.log('[HOSTED] erreur bot ' + entry.userId + ': ' + entry.lastError);
        });
        client.on('shardDisconnect', () => {
          if (entry.client === client && entry.status === 'online') entry.status = 'reconnecting';
        });
        client.on('shardResume', () => {
          if (entry.client === client) entry.status = 'online';
        });
        client.on('shardReconnecting', () => {
          if (entry.client === client) entry.status = 'reconnecting';
        });
        client.on('invalidated', () => {
          entry.status = 'error';
          entry.lastError = 'Session invalidee (token revoque ?).';
          this.log('[HOSTED] session invalidee pour ' + entry.userId);
        });
        timer = setTimeout(() => {
          entry.status = 'error';
          entry.lastError = 'Delai de connexion depasse.';
          try { client.destroy(); } catch (err) { /* ignore */ }
          if (entry.client === client) entry.client = null;
          finish({ ok: false, error: entry.lastError });
        }, timeoutMs);
        if (timer.unref) timer.unref();
        client.login(entry.token).catch((err) => {
          let message = String(err && err.message ? err.message : err).slice(0, 300);
          if (/disallowed intents/i.test(message)) {
            message = "Intents privilégiés refusés : active 'Message Content Intent' dans le portail développeur du bot (Bot > Privileged Gateway Intents), puis relance l'ajout.";
          }
          entry.status = 'error';
          entry.lastError = message;
          try { client.destroy(); } catch (e) { /* ignore */ }
          if (entry.client === client) entry.client = null;
          finish({ ok: false, error: message });
        });
      } catch (err) {
        const message = String(err && err.message ? err.message : err).slice(0, 300);
        entry.status = 'error';
        entry.lastError = message;
        if (entry.client === client) entry.client = null;
        finish({ ok: false, error: message });
      }
    });
  }

  async startAll() {
    let started = 0;
    const now = Date.now();
    for (const entry of this.entries.values()) {
      if (this.isExpired(entry, now)) {
        entry.status = 'expired';
        entry.lastError = 'Abonnement expiré.';
        continue;
      }
      // Pas d'attente : chaque bot se connecte en parallele.
      this.startEntry(entry).then((res) => {
        if (!res.ok) this.log('[HOSTED] echec connexion ' + entry.userId + ': ' + res.error);
      }).catch(() => {});
      started++;
    }
    if (started) this.log('[HOSTED] demarrage de ' + started + ' bot(s) heberge(s)');
    return started;
  }

  async addBuyer(userId, token, addedBy, durationInput) {
    const id = normalizeId(userId);
    if (!validId(id)) return { ok: false, error: 'Identifiant utilisateur invalide (17 a 20 chiffres).' };
    const duration = parseBuyerDuration(durationInput);
    if (!duration.ok) return { ok: false, error: duration.error };
    const t = String(token || '').trim();
    if (!t || /\s/.test(t)) return { ok: false, error: 'Token manquant ou invalide.' };
    const master = this.getMasterClient();
    if (master && master.token && t === master.token) return { ok: false, error: 'Ce token est celui du bot principal.' };
    for (const existing of this.entries.values()) {
      if (existing.token === t && existing.userId !== id) return { ok: false, error: 'Ce token est deja utilise par un autre acheteur.' };
    }
    const validation = await this.validateToken(t);
    if (!validation.ok) return { ok: false, error: validation.error };
    const user = validation.user;
    if (master && master.user && String(master.user.id) === String(user.id)) {
      return { ok: false, error: 'Ce bot est deja le bot principal.' };
    }
    const existing = this.entries.get(id);
    const previousRaw = existing ? this.serializeEntry(existing) : null;
    if (existing) await this.stopEntry(existing);

    const entry = {
      userId: id,
      token: t,
      botId: user.id,
      botName: user.username,
      botTag: user.discriminator && user.discriminator !== '0' ? user.username + '#' + user.discriminator : user.username,
      avatar: user.avatar ? 'https://cdn.discordapp.com/avatars/' + user.id + '/' + user.avatar + '.png?size=128' : null,
      addedAt: existing ? existing.addedAt : new Date().toISOString(),
      addedBy: addedBy || null,
      expiresAt: duration.expiresAt,
      prefix: existing ? normalizePrefix(existing.prefix, this.defaultPrefix) : this.defaultPrefix,
      status: 'starting',
      lastError: null,
      startedAt: null,
      emojiSync: null,
      botConfig: normalizeBotConfig(null),
      client: null,
    };
    this.entries.set(id, entry);
    const res = await this.startEntry(entry);
    if (!res.ok) {
      await this.stopEntry(entry);
      if (previousRaw) {
        const previous = this.entryFromRaw(previousRaw);
        if (previous) {
          previous.addedAt = previousRaw.addedAt;
          this.entries.set(id, previous);
          await this.startEntry(previous);
        }
      } else {
        this.entries.delete(id);
      }
      return { ok: false, error: 'Connexion du bot impossible: ' + res.error };
    }
    if (entry._emojiPromise) {
      try {
        await Promise.race([
          entry._emojiPromise.catch(() => null),
          new Promise((resolve) => { const t = setTimeout(resolve, 30000); if (t.unref) t.unref(); }),
        ]);
      } catch (err) { /* la synchro continue en arriere-plan */ }
    }
    await this.persist();
    return { ok: true, entry: this.publicEntry(entry), duration };
  }

  async removeBuyer(userId) {
    const id = normalizeId(userId);
    const entry = this.entries.get(id);
    if (!entry) return { ok: false, error: 'Aucun bot heberge pour cet identifiant.' };
    const info = this.publicEntry(entry);
    await this.stopEntry(entry);
    this.entries.delete(id);
    await this.persist();
    return { ok: true, entry: info };
  }

  async restartBuyer(userId) {
    const id = normalizeId(userId);
    const entry = this.entries.get(id);
    if (!entry) return { ok: false, error: 'Aucun bot heberge pour cet identifiant.' };
    if (this.isExpired(entry)) {
      await this.stopEntry(entry);
      entry.status = 'expired';
      entry.lastError = 'Abonnement expiré.';
      return { ok: false, error: 'Abonnement expiré : renouvelle avec +addbuyer.' };
    }
    await this.stopEntry(entry);
    const res = await this.startEntry(entry);
    if (!res.ok) return { ok: false, error: res.error };
    await this.persist();
    return { ok: true, entry: this.publicEntry(entry) };
  }

  async setPrefix(userId, input) {
    const id = normalizeId(userId);
    const entry = this.entries.get(id);
    if (!entry) return { ok: false, error: 'Aucun bot heberge pour cet identifiant.' };
    const clean = normalizePrefix(input, null);
    if (!clean) return { ok: false, error: 'Prefix invalide : 1 a 5 caracteres, sans espace.' };
    entry.prefix = clean;
    await this.persist();
    return { ok: true, prefix: clean };
  }
  async stopAll() {
    for (const entry of this.entries.values()) {
      await this.stopEntry(entry);
    }
  }

  async expireDue(now) {
    const timestamp = now || Date.now();
    const expired = [];
    let changed = false;
    for (const entry of this.entries.values()) {
      if (!this.isExpired(entry, timestamp)) continue;
      if (entry.client || entry.status !== 'expired') {
        await this.stopEntry(entry);
        entry.status = 'expired';
        entry.lastError = 'Abonnement expiré.';
        entry.emojiSync = entry.emojiSync || null;
        changed = true;
        expired.push(this.publicEntry(entry));
      }
    }
    if (changed) await this.persist();
    return expired;
  }

  get(userId) {
    return this.entries.get(String(userId)) || null;
  }
}

module.exports = { HostedBots, normalizeId, validId, parseBuyerDuration, normalizePrefix };

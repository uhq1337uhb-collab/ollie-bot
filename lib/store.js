const fs = require('fs');
const path = require('path');
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { normalizeBotConfig } = require('./bot-config');

const BACKUP_FILE = 'supermacy-config.json';
const CHANNEL_NAME = 'supermacy-config';

function defaultConfig() {
  return {
    logChannelId: null,
    welcomeChannelId: null,
    welcomeMessage: null,
    autoRoleId: null,
  };
}

function defaultGuild() {
  return {
    config: defaultConfig(),
    botNickname: null,
    antiraid: {
      enabled: false,
      threshold: 6,
      windowSeconds: 10,
      minAccountAgeDays: 7,
      action: 'both',
      lockSeconds: 600,
      logChannelId: null,
      whitelist: [],
      whitelistRoles: [],
      lockedChannels: [],
      raidUntil: null,
      enabledAt: null,
      enabledBy: null,
    },
    perms: {
      categories: {},
      commands: {},
      roles: {},
      users: {},
    },
    locknames: {},
    lockurl: {
      enabled: false,
      code: null,
      lockedBy: null,
      lockedAt: null,
      state: 'unlocked',
      lastSeenCode: null,
      lastCheckedAt: null,
      lastNotifiedKey: null,
      takenByGuildId: null,
      takenByGuildName: null,
    },
    tickets: {
      categoryId: null,
      logChannelId: null,
      supportRoles: [],
      counter: 0,
      open: {},
    },
  };
}

function defaultData() {
  return { version: 1, savedAt: null, prefix: '+', bot: normalizeBotConfig(null), guilds: {} };
}

function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function strArray(v) { return Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string' && x))] : []; }
function cleanCode(v) {
  if (typeof v !== 'string') return null;
  const code = v.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$/.test(code) ? code : null;
}
const LOCKURL_STATES = ['unlocked', 'unknown', 'active', 'waiting_boosts', 'changed', 'not_applied', 'taken'];
function num(v, fallback, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

/* Normalise un objet venu du disque ou de la sauvegarde Discord. */
function normalizeGuild(raw) {
  const base = defaultGuild();
  if (!isObj(raw)) return base;
  const cf = isObj(raw.config) ? raw.config : {};
  const snowflake = (v) => (typeof v === 'string' && /^\d{17,20}$/.test(v) ? v : null);
  base.config.logChannelId = snowflake(cf.logChannelId);
  base.config.welcomeChannelId = snowflake(cf.welcomeChannelId);
  base.config.autoRoleId = snowflake(cf.autoRoleId);
  base.config.welcomeMessage = typeof cf.welcomeMessage === 'string' && cf.welcomeMessage.trim()
    ? cf.welcomeMessage.trim().slice(0, 500)
    : null;
  base.botNickname = typeof raw.botNickname === 'string' && raw.botNickname.trim()
    ? Array.from(raw.botNickname.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 32).join('')
    : null;
  const ar = isObj(raw.antiraid) ? raw.antiraid : {};
  base.antiraid.enabled = !!ar.enabled;
  base.antiraid.threshold = num(ar.threshold, 6, 2, 50);
  base.antiraid.windowSeconds = num(ar.windowSeconds, 10, 3, 120);
  base.antiraid.minAccountAgeDays = num(ar.minAccountAgeDays, 7, 0, 365);
  base.antiraid.action = ['kick', 'lock', 'both'].includes(ar.action) ? ar.action : 'both';
  base.antiraid.lockSeconds = num(ar.lockSeconds, 600, 30, 86400);
  base.antiraid.logChannelId = typeof ar.logChannelId === 'string' && /^\d{17,20}$/.test(ar.logChannelId) ? ar.logChannelId : null;
  base.antiraid.whitelist = strArray(ar.whitelist);
  base.antiraid.whitelistRoles = strArray(ar.whitelistRoles);
  base.antiraid.lockedChannels = strArray(ar.lockedChannels);
  base.antiraid.raidUntil = Number.isFinite(Number(ar.raidUntil)) && Number(ar.raidUntil) > 0 ? Number(ar.raidUntil) : null;
  base.antiraid.enabledAt = typeof ar.enabledAt === 'string' ? ar.enabledAt : null;
  base.antiraid.enabledBy = typeof ar.enabledBy === 'string' ? ar.enabledBy : null;

  const pm = isObj(raw.perms) ? raw.perms : {};
  for (const key of ['categories', 'commands']) {
    if (isObj(pm[key])) {
      for (const [k, v] of Object.entries(pm[key])) {
        if (typeof v === 'string' && ['everyone', 'mod', 'admin', 'owner'].includes(v)) base.perms[key][String(k)] = v;
      }
    }
  }
  for (const key of ['roles', 'users']) {
    if (isObj(pm[key])) {
      for (const [k, v] of Object.entries(pm[key])) {
        if (/^\d{17,20}$/.test(k) && typeof v === 'string' && ['everyone', 'mod', 'admin', 'owner'].includes(v)) base.perms[key][k] = v;
      }
    }
  }

  if (isObj(raw.locknames)) {
    for (const [uid, value] of Object.entries(raw.locknames)) {
      if (/^\d{17,20}$/.test(uid) && typeof value === 'string' && value.trim()) {
        base.locknames[uid] = Array.from(value.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 32).join('');
      }
    }
  }
  const lu = isObj(raw.lockurl) ? raw.lockurl : {};
  const luCode = cleanCode(lu.code);
  base.lockurl.enabled = !!lu.enabled && !!luCode;
  base.lockurl.code = base.lockurl.enabled ? luCode : null;
  base.lockurl.lockedBy = typeof lu.lockedBy === 'string' && /^\d{17,20}$/.test(lu.lockedBy) ? lu.lockedBy : null;
  base.lockurl.lockedAt = typeof lu.lockedAt === 'string' ? lu.lockedAt : null;
  base.lockurl.state = base.lockurl.enabled && LOCKURL_STATES.includes(lu.state) ? lu.state : 'unlocked';
  base.lockurl.lastSeenCode = cleanCode(lu.lastSeenCode);
  base.lockurl.lastCheckedAt = typeof lu.lastCheckedAt === 'string' ? lu.lastCheckedAt : null;
  base.lockurl.lastNotifiedKey = typeof lu.lastNotifiedKey === 'string' ? lu.lastNotifiedKey.slice(0, 200) : null;
  base.lockurl.takenByGuildId = typeof lu.takenByGuildId === 'string' && /^\d{17,20}$/.test(lu.takenByGuildId) ? lu.takenByGuildId : null;
  base.lockurl.takenByGuildName = typeof lu.takenByGuildName === 'string' ? lu.takenByGuildName.slice(0, 100) : null;
  const tk = isObj(raw.tickets) ? raw.tickets : {};
  base.tickets.categoryId = snowflake(tk.categoryId);
  base.tickets.logChannelId = snowflake(tk.logChannelId);
  base.tickets.supportRoles = strArray(tk.supportRoles).filter((id) => /^[0-9]{17,20}$/.test(id)).slice(0, 25);
  base.tickets.counter = num(tk.counter, 0, 0, 1e9);
  const flatTicketText = (value, max) => String(value == null ? '' : value)
    .split(String.fromCharCode(9)).join(' ')
    .split(String.fromCharCode(10)).join(' ')
    .split(String.fromCharCode(13)).join(' ')
    .replace(/ +/g, ' ').trim().slice(0, max);
  if (isObj(tk.open)) {
    for (const [channelId, rec] of Object.entries(tk.open)) {
      if (!/^[0-9]{17,20}$/.test(channelId) || !isObj(rec)) continue;
      const ownerId = snowflake(rec.userId);
      if (!ownerId) continue;
      const number = num(rec.number, base.tickets.counter + 1, 0, 1e9);
      const claimedBy = snowflake(rec.claimedBy);
      const added = strArray(rec.added).filter((id) => /^[0-9]{17,20}$/.test(id) && id !== ownerId).slice(0, 25);
      base.tickets.open[channelId] = {
        channelId,
        userId: ownerId,
        number,
        subject: flatTicketText(rec.subject, 180),
        createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
        claimedBy: claimedBy || null,
        added,
      };
      if (number > base.tickets.counter) base.tickets.counter = number;
    }
  }
  return base;
}

function normalizeData(raw) {
  const base = defaultData();
  if (!isObj(raw)) return base;
  base.savedAt = typeof raw.savedAt === 'string' ? raw.savedAt : null;
  base.prefix = typeof raw.prefix === 'string' && raw.prefix && raw.prefix.length <= 5 && !/\s/.test(raw.prefix) ? raw.prefix : '+';
  base.bot = normalizeBotConfig(raw.bot);
  if (isObj(raw.guilds)) {
    for (const [gid, g] of Object.entries(raw.guilds)) {
      if (/^\d{17,20}$/.test(gid)) base.guilds[gid] = normalizeGuild(g);
    }
  }
  return base;
}

/**
 * Configuration persistante (anti-raid, permissions, prefixe).
 * Copie locale + miroir dans un salon prive du serveur de secours,
 * car le disque Render est ephemere.
 */
class GuildStore {
  constructor(options) {
    const opts = options || {};
    this.getMasterClient = typeof opts.getMasterClient === 'function' ? opts.getMasterClient : () => null;
    this.dataFile = opts.dataFile || path.join(__dirname, '..', 'data', 'store.json');
    this.guildId = String(opts.guildId || process.env.BACKUP_GUILD_ID || '1585743754474692720');
    this.log = typeof opts.log === 'function' ? opts.log : () => {};
    this.data = defaultData();
    this.loaded = false;
    this.backupChannel = null;
    this._writeChain = Promise.resolve();
  }

  get prefix() { return this.data.prefix || '+'; }

  guild(guildId) {
    const id = String(guildId || 'global');
    if (!this.data.guilds[id]) this.data.guilds[id] = defaultGuild();
    return this.data.guilds[id];
  }

  writeLocal() {
    try {
      const dir = path.dirname(this.dataFile);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = this.dataFile + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
      try { fs.renameSync(tmp, this.dataFile); }
      catch (err) {
        fs.copyFileSync(tmp, this.dataFile);
        try { fs.unlinkSync(tmp); } catch (e) { /* ignore */ }
      }
      return true;
    } catch (err) {
      this.log('[STORE] sauvegarde locale impossible: ' + (err && err.message ? err.message : err));
      return false;
    }
  }

  _backupGuild() {
    const master = this.getMasterClient();
    if (!master || !master.isReady || !master.isReady()) return null;
    return master.guilds.cache.get(this.guildId) || master.guilds.cache.first() || null;
  }

  async findBackupChannel() {
    if (this.backupChannel) return this.backupChannel;
    const guild = this._backupGuild();
    if (!guild) return null;
    const channels = await guild.channels.fetch();
    const found = channels.find(c => c && c.type === ChannelType.GuildText && c.name === CHANNEL_NAME);
    if (found) this.backupChannel = found;
    return found || null;
  }

  async ensureBackupChannel() {
    const existing = await this.findBackupChannel();
    if (existing) return existing;
    const guild = this._backupGuild();
    if (!guild) return null;
    const master = this.getMasterClient();
    try {
      const channel = await guild.channels.create({
        name: CHANNEL_NAME,
        type: ChannelType.GuildText,
        topic: 'Configuration privee de Supermacy (anti-raid, permissions, prefixe) - ne pas partager.',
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
      this.backupChannel = channel;
      this.log('[STORE] salon de configuration cree: #' + CHANNEL_NAME);
      return channel;
    } catch (err) {
      this.log('[STORE] salon de configuration indisponible: ' + (err && err.message ? err.message : err));
      return null;
    }
  }

  async fetchBackup() {
    try {
      const channel = await this.findBackupChannel();
      if (!channel) return null;
      const messages = await channel.messages.fetch({ limit: 20 });
      const withFile = messages.find(msg => msg.attachments && msg.attachments.some(a => a.name === BACKUP_FILE));
      if (!withFile) return null;
      const attachment = withFile.attachments.find(a => a.name === BACKUP_FILE);
      const res = await fetch(attachment.url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      this.log('[STORE] lecture sauvegarde Discord impossible: ' + (err && err.message ? err.message : err));
      return null;
    }
  }

  async syncBackup(snapshot) {
    try {
      const master = this.getMasterClient();
      if (!master || !master.isReady || !master.isReady()) return false;
      const channel = await this.ensureBackupChannel();
      if (!channel) return false;
      const old = await channel.messages.fetch({ limit: 20 });
      for (const msg of old.values()) {
        if (msg.author && msg.author.id === master.user.id && msg.attachments && msg.attachments.some(a => a.name === BACKUP_FILE)) {
          await msg.delete().catch(() => {});
        }
      }
      await channel.send({
        content: 'Configuration Supermacy - ' + new Date().toISOString(),
        files: [{ attachment: Buffer.from(JSON.stringify(snapshot, null, 2), 'utf8'), name: BACKUP_FILE }],
        allowedMentions: { parse: [] },
      });
      return true;
    } catch (err) {
      this.log('[STORE] sauvegarde Discord impossible: ' + (err && err.message ? err.message : err));
      return false;
    }
  }

  async load() {
    let local = null;
    try { local = JSON.parse(fs.readFileSync(this.dataFile, 'utf8')); } catch (err) { local = null; }
    let remote = null;
    try { remote = await this.fetchBackup(); } catch (err) { remote = null; }
    const localAt = local && local.savedAt ? String(local.savedAt) : '';
    const remoteAt = remote && remote.savedAt ? String(remote.savedAt) : '';
    let chosen = null;
    if (remote && remoteAt >= localAt) chosen = remote;
    else if (local) chosen = local;
    else if (remote) chosen = remote;
    this.data = normalizeData(chosen || defaultData());
    this.loaded = true;
    const guilds = Object.keys(this.data.guilds).length;
    this.log('[STORE] configuration chargee (' + guilds + ' serveur(s), source ' + (chosen ? (chosen === remote ? 'Discord' : 'locale') : 'defauts') + ')');
    return this.data;
  }

  async save() {
    this.data.savedAt = new Date().toISOString();
    this.writeLocal();
    const snapshot = JSON.parse(JSON.stringify(this.data));
    this._writeChain = this._writeChain
      .then(() => this.syncBackup(snapshot))
      .catch(err => this.log('[STORE] persist: ' + (err && err.message ? err.message : err)));
    return this._writeChain;
  }

  async setPrefix(prefix) {
    this.data.prefix = String(prefix);
    await this.save();
    return this.data.prefix;
  }

  botConfig() {
    return normalizeBotConfig(this.data.bot);
  }

  async setBotConfig(next) {
    this.data.bot = normalizeBotConfig(next);
    await this.save();
    return this.data.bot;
  }

  stats() {
    let antiraidGuilds = 0;
    let activeRaids = 0;
    let lockedChannels = 0;
    let whitelisted = 0;
    let commandRules = 0;
    let categoryRules = 0;
    let roleRules = 0;
    let userRules = 0;
    let lockurlGuilds = 0;
    const now = Date.now();
    for (const g of Object.values(this.data.guilds)) {
      if (!g || !g.antiraid) continue;
      if (g.antiraid.enabled) antiraidGuilds++;
      if (g.antiraid.raidUntil && g.antiraid.raidUntil > now) activeRaids++;
      lockedChannels += g.antiraid.lockedChannels.length;
      whitelisted += g.antiraid.whitelist.length + ((g.antiraid.whitelistRoles && g.antiraid.whitelistRoles.length) || 0);
      if (g.perms) {
        commandRules += Object.keys(g.perms.commands).length;
        categoryRules += Object.keys(g.perms.categories).length;
        roleRules += Object.keys(g.perms.roles).length;
        userRules += Object.keys(g.perms.users).length;
      }
      if (g.lockurl && g.lockurl.enabled && g.lockurl.code) lockurlGuilds++;
    }
    return { antiraidGuilds, activeRaids, lockedChannels, whitelisted, commandRules, categoryRules, roleRules, userRules, lockurlGuilds };
  }
}

module.exports = { GuildStore, defaultGuild, defaultConfig, defaultData, BACKUP_FILE, CHANNEL_NAME, cleanCode };

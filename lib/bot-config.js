const { ActivityType } = require('discord.js');

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_ACTIVITY_LENGTH = 128;
const MAX_NICKNAME_LENGTH = 32;
const MAX_USERNAME_LENGTH = 32;

const ACTIVITY_TYPES = {
  playing: ActivityType.Playing,
  watching: ActivityType.Watching,
  listening: ActivityType.Listening,
  competing: ActivityType.Competing,
  streaming: ActivityType.Streaming,
};

const ACTIVITY_TYPE_KEYS = {
  playing: 'playing', play: 'playing', joue: 'playing', jouer: 'playing',
  watching: 'watching', watch: 'watching', regarde: 'watching', regarder: 'watching',
  listening: 'listening', listen: 'listening', ecoute: 'listening', ecouter: 'listening',
  competing: 'competing', compete: 'competing', participe: 'competing', participer: 'competing',
  streaming: 'streaming', stream: 'streaming', streame: 'streaming', live: 'streaming',
};

const ACTIVITY_TYPE_LABELS = {
  playing: 'Joue à',
  watching: 'Regarde',
  listening: 'Écoute',
  competing: 'Participe à',
  streaming: 'En direct',
};

const STATUS_LABELS = {
  online: 'En ligne',
  idle: 'Inactif',
  dnd: 'Ne pas déranger',
  invisible: 'Invisible (apparaît hors ligne)',
};

const STATUS_KEYS = {
  online: 'online', on: 'online', enligne: 'online', 'en-ligne': 'online', 'en ligne': 'online',
  idle: 'idle', absent: 'idle', inactif: 'idle', away: 'idle',
  dnd: 'dnd', busy: 'dnd', 'ne-pas-deranger': 'dnd', 'ne pas deranger': 'dnd', 'do-not-disturb': 'dnd',
  invisible: 'invisible', offline: 'invisible', off: 'invisible', cache: 'invisible',
  'hors-ligne': 'invisible', 'hors ligne': 'invisible',
};

function isObj(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function stripAccents(value) {
  return String(value == null ? '' : value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function codePointLength(text) {
  return Array.from(String(text || '')).length;
}

function defaultBotConfig() {
  return { status: 'online', activity: null, nickname: null };
}

function parseStatus(value) {
  const key = stripAccents(value).replace(/\s+/g, ' ');
  return STATUS_KEYS[key] || null;
}

function normalizeStatus(value, fallback) {
  return parseStatus(value) || fallback || 'online';
}

function parseActivityType(value) {
  const key = stripAccents(value);
  return ACTIVITY_TYPE_KEYS[key] || null;
}

function cleanActivityText(value) {
  return String(value == null ? '' : value)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeActivityUrl(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.href.slice(0, 512);
  } catch (err) {
    return null;
  }
}

function isStreamingUrl(value) {
  const href = normalizeActivityUrl(value);
  if (!href) return false;
  try {
    const host = new URL(href).hostname.toLowerCase();
    return host === 'twitch.tv' || host.endsWith('.twitch.tv')
      || host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
  } catch (err) {
    return false;
  }
}

function normalizeNicknameValue(value) {
  if (typeof value !== 'string') return null;
  const clean = value.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  return Array.from(clean).slice(0, MAX_NICKNAME_LENGTH).join('');
}

function normalizeActivity(raw) {
  if (!isObj(raw)) return null;
  const type = parseActivityType(raw.type) || 'playing';
  let name = cleanActivityText(raw.name);
  if (!name) return null;
  name = Array.from(name).slice(0, MAX_ACTIVITY_LENGTH).join('');
  let url = null;
  if (type === 'streaming') {
    url = normalizeActivityUrl(raw.url);
    if (!url || !isStreamingUrl(url)) return null;
  }
  return { type, name, url };
}

function normalizeBotConfig(raw) {
  const base = defaultBotConfig();
  if (!isObj(raw)) return base;
  base.status = parseStatus(raw.status) || 'online';
  base.activity = normalizeActivity(raw.activity);
  base.nickname = normalizeNicknameValue(raw.nickname);
  return base;
}

function parseActivityArgs(args) {
  const list = Array.isArray(args) ? args.slice() : [];
  if (!list.length) {
    return { ok: false, error: 'Activité manquante. Exemple : +configbot activity playing Mon serveur' };
  }
  const first = stripAccents(list[0]).replace(/\s+/g, ' ');
  if (['off', 'none', 'reset', 'default', 'defaut', 'remove', 'clear'].includes(first)) {
    return { ok: true, activity: null };
  }
  let type = 'playing';
  let rest = list.slice();
  const mapped = parseActivityType(first);
  if (mapped) {
    type = mapped;
    rest = list.slice(1);
  }
  let url = null;
  if (type === 'streaming') {
    const idx = rest.findIndex((part) => /^https?:\/\//i.test(String(part)));
    if (idx >= 0) {
      url = normalizeActivityUrl(rest[idx]);
      rest.splice(idx, 1);
      if (!url || !isStreamingUrl(url)) return { ok: false, error: 'URL de streaming invalide (lien Twitch ou YouTube requis).' };
    }
  }
  let name = cleanActivityText(rest.join(' '));
  if (!name) {
    return { ok: false, error: 'Texte d\'activité manquant. Exemple : +configbot activity watching Mon serveur' };
  }
  if (codePointLength(name) > MAX_ACTIVITY_LENGTH) {
    return { ok: false, error: 'Texte d\'activité trop long (' + MAX_ACTIVITY_LENGTH + ' caractères maximum).' };
  }
  if (type === 'streaming' && !url) {
    return { ok: false, error: 'Pour le type streaming, ajoute une URL Twitch ou YouTube. Exemple : +configbot activity streaming Ma chaine https://twitch.tv/exemple' };
  }
  name = Array.from(name).slice(0, MAX_ACTIVITY_LENGTH).join('');
  return { ok: true, activity: { type, name, url } };
}

function resolvePresence(botConfig, options) {
  const opts = options || {};
  const cfg = normalizeBotConfig(botConfig);
  const activities = [];
  if (cfg.activity) {
    const entry = { name: cfg.activity.name, type: ACTIVITY_TYPES[cfg.activity.type] };
    if (cfg.activity.type === 'streaming' && cfg.activity.url) entry.url = cfg.activity.url;
    activities.push(entry);
  } else if (opts.defaultActivity) {
    activities.push(opts.defaultActivity);
  }
  return { status: cfg.status, activities };
}

function describeStatus(status) {
  return STATUS_LABELS[parseStatus(status) || 'online'] || STATUS_LABELS.online;
}

function describeActivity(activity) {
  const normalized = normalizeActivity(activity);
  if (!normalized) return 'Par défaut (aide du bot)';
  const label = ACTIVITY_TYPE_LABELS[normalized.type] || ACTIVITY_TYPE_LABELS.playing;
  let out = label + ' **' + normalized.name + '**';
  if (normalized.type === 'streaming' && normalized.url) out += ' — ' + normalized.url;
  return out;
}

function validateUsername(input) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) return { ok: false, error: 'Pseudo global manquant. Exemple : +configbot pseudo Supermacy' };
  if (!/^[A-Za-z0-9._]+$/.test(raw)) {
    return { ok: false, error: 'Pseudo global invalide : lettres, chiffres, points et underscores uniquement (sans espace).' };
  }
  if (codePointLength(raw) < 2 || codePointLength(raw) > MAX_USERNAME_LENGTH) {
    return { ok: false, error: 'Le pseudo global doit contenir entre 2 et 32 caractères.' };
  }
  const value = raw.toLowerCase();
  if (!/^[a-z0-9_][a-z0-9._]*$/.test(value) || /\.\./.test(value) || value.endsWith('.')) {
    return { ok: false, error: 'Pseudo global invalide : pas de point au debut, a la fin, ni deux points consecutifs.' };
  }
  if (value.includes('discord') || value.includes('clyde') || value === 'everyone' || value === 'here') {
    return { ok: false, error: 'Ce pseudo global est refuse par Discord.' };
  }
  return { ok: true, value };
}

function validateNickname(input) {
  const raw = String(input == null ? '' : input)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return { ok: false, error: 'Surnom manquant. Exemple : +configbot nickname Supermacy' };
  if (codePointLength(raw) > MAX_NICKNAME_LENGTH) {
    return { ok: false, error: 'Le surnom doit contenir ' + MAX_NICKNAME_LENGTH + ' caractères maximum.' };
  }
  return { ok: true, value: raw };
}

function isPrivateIPv4(a, b, c, d) {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.home.arpa') || host.endsWith('.lan')) return true;
  if (host === '::' || host === '::1' || /^(0+:){7}0*1$/.test(host)) return true;
  if (/^fe[89ab][0-9a-f]?:/i.test(host)) return true;
  if (/^f[cd][0-9a-f]{2}:/i.test(host)) return true;
  if (host.startsWith('::ffff:')) {
    const tail = host.slice(7);
    const dotted = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(tail);
    if (dotted) return isPrivateIPv4(Number(dotted[1]), Number(dotted[2]), Number(dotted[3]), Number(dotted[4]));
    const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(tail);
    if (hex) {
      const hi = parseInt(hex[1], 16);
      const lo = parseInt(hex[2], 16);
      return isPrivateIPv4((hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255);
    }
  }
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (match) return isPrivateIPv4(Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4]));
  if (!host.includes('.') && !host.includes(':')) return true;
  return false;
}

function detectImageMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return null;
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47
    && buf[4] === 0x0D && buf[5] === 0x0A && buf[6] === 0x1A && buf[7] === 0x0A) return 'image/png';
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'image/jpeg';
  if (buf.length >= 6) {
    const sig = buf.subarray(0, 6).toString('ascii');
    if (sig === 'GIF87a' || sig === 'GIF89a') return 'image/gif';
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

async function readLimitedBody(res, maxBytes) {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        const value = part.value;
        if (!value || !value.byteLength) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch (err) { /* flux deja ferme */ }
          return { ok: false, tooLarge: true };
        }
        chunks.push(Buffer.from(value));
      }
    } finally {
      try { reader.releaseLock(); } catch (err) { /* verrou deja libere */ }
    }
    return { ok: true, buf: Buffer.concat(chunks, total) };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) return { ok: false, tooLarge: true };
  return { ok: true, buf };
}

async function fetchImageAsset(source) {
  const raw = String(source == null ? '' : source).trim();
  if (!raw) return { ok: false, error: 'URL d\'image manquante.' };
  let url;
  try {
    url = new URL(raw);
  } catch (err) {
    return { ok: false, error: 'URL d\'image invalide.' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, error: 'URL d\'image invalide (http:// ou https:// requis).' };
  }
  if (isPrivateHostname(url.hostname)) {
    return { ok: false, error: 'URL refusee : adresse locale ou privee.' };
  }
  let current = url;
  let res = null;
  for (let redirects = 0; redirects <= 3; redirects++) {
    try {
      res = await fetch(current.href, {
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
        headers: { 'User-Agent': 'Supermacy/1.0' },
      });
    } catch (err) {
      return { ok: false, error: 'Telechargement de l\'image impossible : ' + (err && err.message ? err.message : 'erreur reseau') };
    }
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers && typeof res.headers.get === 'function' ? res.headers.get('location') : null;
      if (!location) return { ok: false, error: 'Redirection d\'image invalide.' };
      if (redirects === 3) return { ok: false, error: 'Trop de redirections pour cette image.' };
      let next;
      try {
        next = new URL(location, current);
      } catch (err) {
        return { ok: false, error: 'Redirection d\'image invalide.' };
      }
      if (next.protocol !== 'https:' && next.protocol !== 'http:') {
        return { ok: false, error: 'Redirection d\'image refusee (http:// ou https:// requis).' };
      }
      if (isPrivateHostname(next.hostname)) {
        return { ok: false, error: 'Redirection refusee : adresse locale ou privee.' };
      }
      current = next;
      continue;
    }
    break;
  }
  if (!res) return { ok: false, error: 'Telechargement de l\'image impossible.' };
  if (!res.ok) return { ok: false, error: 'Telechargement de l\'image impossible (HTTP ' + res.status + ').' };
  const headerLength = Number(res.headers && typeof res.headers.get === 'function' ? (res.headers.get('content-length') || 0) : 0);
  if (Number.isFinite(headerLength) && headerLength > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Image trop lourde (8 Mo maximum).' };
  }
  let read;
  try {
    read = await readLimitedBody(res, MAX_IMAGE_BYTES);
  } catch (err) {
    return { ok: false, error: 'Lecture de l\'image impossible.' };
  }
  if (!read.ok) return { ok: false, error: 'Image trop lourde (8 Mo maximum).' };
  const buf = read.buf;
  if (!buf.length) return { ok: false, error: 'Image vide.' };
  if (buf.length > MAX_IMAGE_BYTES) return { ok: false, error: 'Image trop lourde (8 Mo maximum).' };
  const mime = detectImageMime(buf);
  if (!mime) return { ok: false, error: 'Format d\'image non reconnu (PNG, JPEG, GIF ou WEBP uniquement).' };
  return { ok: true, dataUri: 'data:' + mime + ';base64,' + buf.toString('base64'), mime, bytes: buf.length };
}

async function applyNicknameToGuild(guild, nickname, reason) {
  if (!guild || !guild.members || !nickname) return false;
  try {
    const me = guild.members.me || (typeof guild.members.fetchMe === 'function' ? await guild.members.fetchMe().catch(() => null) : null);
    if (!me || typeof me.setNickname !== 'function') return false;
    if (me.nickname === nickname) return true;
    await me.setNickname(nickname, reason || 'Surnom configure via +configbot nickname');
    return true;
  } catch (err) {
    return false;
  }
}

async function applyGuildNickname(guild, store, reason) {
  if (!guild || !store) return false;
  const cfg = store.guild(guild.id);
  if (!cfg || !cfg.botNickname) return false;
  return applyNicknameToGuild(guild, cfg.botNickname, reason);
}

async function applyConfiguredNicknames(client, store, log) {
  if (!client || !client.guilds || !client.guilds.cache || !store) return 0;
  let applied = 0;
  for (const guild of client.guilds.cache.values()) {
    const ok = await applyGuildNickname(guild, store);
    if (ok) applied++;
  }
  if (applied && typeof log === 'function') log('[CONFIGBOT] surnom applique sur ' + applied + ' serveur(s)');
  return applied;
}

async function applyNicknameToGuilds(client, nickname, log) {
  if (!client || !client.guilds || !client.guilds.cache || !nickname) return 0;
  let applied = 0;
  for (const guild of client.guilds.cache.values()) {
    const ok = await applyNicknameToGuild(guild, nickname);
    if (ok) applied++;
  }
  if (applied && typeof log === 'function') log('[CONFIGBOT] surnom applique sur ' + applied + ' serveur(s)');
  return applied;
}

module.exports = {
  MAX_IMAGE_BYTES,
  MAX_ACTIVITY_LENGTH,
  MAX_NICKNAME_LENGTH,
  MAX_USERNAME_LENGTH,
  ACTIVITY_TYPES,
  ACTIVITY_TYPE_KEYS,
  ACTIVITY_TYPE_LABELS,
  STATUS_LABELS,
  defaultBotConfig,
  normalizeBotConfig,
  parseStatus,
  normalizeStatus,
  parseActivityType,
  normalizeActivity,
  isStreamingUrl,
  normalizeNicknameValue,
  parseActivityArgs,
  resolvePresence,
  describeStatus,
  describeActivity,
  validateUsername,
  validateNickname,
  fetchImageAsset,
  detectImageMime,
  isPrivateHostname,
  applyNicknameToGuild,
  applyGuildNickname,
  applyConfiguredNicknames,
  applyNicknameToGuilds,
};

const COLORS = { ok: 0x2ecc71, err: 0xe74c3c, info: 0x3498db, warn: 0xf1c40f, purple: 0x9b59b6 };

function rand(min, max) {
  min = Math.ceil(Number(min));
  max = Math.floor(Number(max));
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(arr) {
  if (!arr || !arr.length) return undefined;
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle(arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

function formatDuration(ms) {
  const total = Math.floor(ms / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const parts = [];
  if (d) parts.push(d + 'j');
  if (h) parts.push(h + 'h');
  if (m) parts.push(m + 'm');
  parts.push(s + 's');
  return parts.join(' ');
}

function parseTime(input) {
  if (input === undefined || input === null || input === '') return null;
  const s = String(input).trim().toLowerCase();
  if (/^\d+$/.test(s)) return Number(s) * 1000;
  const re = /(\d+(?:\.\d+)?)\s*(secondes?|sec|s|minutes?|min|m|heures?|h|jours?|d|j)/g;
  let total = 0;
  let matched = false;
  let m;
  while ((m = re.exec(s)) !== null) {
    matched = true;
    const n = Number(m[1]);
    const u = m[2];
    let mult = 1000;
    if (/^(m|min|minutes?)$/.test(u)) mult = 60000;
    else if (/^(h|heures?)$/.test(u)) mult = 3600000;
    else if (/^(d|j|jours?)$/.test(u)) mult = 86400000;
    total += n * mult;
  }
  if (!matched) return null;
  const leftover = s.replace(re, '').replace(/[\s,]+/g, '');
  if (leftover) return null;
  return Math.floor(total);
}

async function resolveMember(message, arg) {
  if (!message.guild) return null;
  const mentioned = message.mentions && message.mentions.members ? message.mentions.members.first() : null;
  if (mentioned) return mentioned;
  if (!arg) return null;
  if (/^\d{17,20}$/.test(arg)) {
    try { return await message.guild.members.fetch(arg); } catch { return null; }
  }
  try {
    const found = await message.guild.members.fetch({ query: arg, limit: 1 });
    return found.first() || null;
  } catch { return null; }
}

function isMod(message) {
  if (!message.member) return false;
  return message.member.permissions.has('ModerateMembers') || message.member.permissions.has('Administrator');
}

async function resolveUser(ctx) {
  const mentioned = ctx.message && ctx.message.mentions && ctx.message.mentions.users ? ctx.message.mentions.users.first() : null;
  if (mentioned) return mentioned;
  const arg = ctx.args && ctx.args[0];
  if (!arg) return ctx.author || (ctx.message && ctx.message.author) || null;
  const id = /^\d{17,20}$/.test(arg) ? arg : (arg.match(/\d{17,20}/) || [null])[0];
  if (!id) return null;
  try { return await ctx.client.users.fetch(id); } catch { return null; }
}

function resolveRole(ctx, arg) {
  if (!ctx.guild) return null;
  const mentioned = ctx.message && ctx.message.mentions && ctx.message.mentions.roles ? ctx.message.mentions.roles.first() : null;
  if (mentioned) return mentioned;
  const id = arg ? (String(arg).match(/\d{17,20}/) || [null])[0] : null;
  if (id) {
    const byId = ctx.guild.roles.cache.get(id);
    if (byId) return byId;
  }
  if (!arg) return null;
  const needle = String(arg).toLowerCase();
  return ctx.guild.roles.cache.find(r => r.name.toLowerCase() === needle)
    || ctx.guild.roles.cache.find(r => r.name.toLowerCase().includes(needle))
    || null;
}

function resolveChannel(ctx, arg) {
  if (!ctx.guild) return ctx.channel;
  const mentioned = ctx.message && ctx.message.mentions && ctx.message.mentions.channels ? ctx.message.mentions.channels.first() : null;
  if (mentioned) return mentioned;
  if (!arg) return ctx.channel;
  const id = (String(arg).match(/\d{17,20}/) || [null])[0];
  if (id) {
    const byId = ctx.guild.channels.cache.get(id);
    if (byId) return byId;
  }
  const needle = String(arg).toLowerCase();
  return ctx.guild.channels.cache.find(c => c.name && c.name.toLowerCase() === needle)
    || ctx.guild.channels.cache.find(c => c.name && c.name.toLowerCase().includes(needle))
    || null;
}

module.exports = { COLORS, rand, pick, shuffle, clamp, formatDuration, parseTime, resolveMember, isMod, resolveUser, resolveRole, resolveChannel };

const MAX_LEN = 32;

function cleanName(value) {
  return Array.from(String(value == null ? '' : value).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, MAX_LEN).join('');
}

function guildLocks(store, guildId) {
  if (!store || typeof store.guild !== 'function') return {};
  const guild = store.guild(guildId);
  if (!guild.locknames || typeof guild.locknames !== 'object') guild.locknames = {};
  return guild.locknames;
}

function getLock(store, guildId, userId) {
  const locks = guildLocks(store, guildId);
  return typeof locks[userId] === 'string' && locks[userId] ? locks[userId] : null;
}

async function lockName(ctx, member, requestedName) {
  const store = ctx.state && ctx.state.store;
  if (!store) return { ok: false, error: 'Stockage indisponible.' };
  const value = cleanName(requestedName || member.nickname || member.displayName || member.user.username);
  if (!value) return { ok: false, error: 'Pseudo invalide.' };
  try {
    if (typeof member.setNickname === 'function') {
      await member.setNickname(value, 'Pseudo verrouillé par ' + (ctx.author && ctx.author.tag ? ctx.author.tag : 'modération'));
    }
  } catch (err) {
    return { ok: false, error: 'Impossible de modifier le pseudo : ' + (err && err.message ? err.message : err) };
  }
  const locks = guildLocks(store, member.guild.id);
  locks[member.id] = value;
  await store.save();
  return { ok: true, value };
}

async function unlockName(ctx, member) {
  const store = ctx.state && ctx.state.store;
  if (!store) return { ok: false, error: 'Stockage indisponible.' };
  const locks = guildLocks(store, member.guild.id);
  const had = typeof locks[member.id] === 'string';
  delete locks[member.id];
  await store.save();
  return { ok: true, had };
}

async function handleMemberUpdate(member, store) {
  try {
    if (!member || !member.guild || !store) return;
    const locked = getLock(store, member.guild.id, member.id);
    if (!locked) return;
    if (member.nickname === locked) return;
    const me = member.guild.members.me;
    if (me && member.roles && member.roles.highest && member.roles.highest.position >= me.roles.highest.position && member.id !== me.id) {
      return;
    }
    await member.setNickname(locked, 'Pseudo verrouillé');
  } catch (err) { /* permissions ou rate limit */ }
}

module.exports = { getLock, lockName, unlockName, handleMemberUpdate, guildLocks };

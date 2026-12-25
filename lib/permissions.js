const LEVELS = ['everyone', 'mod', 'admin', 'owner'];
const RANK = { everyone: 0, mod: 1, admin: 2, owner: 3 };
const LABELS = { everyone: 'Tout le monde', mod: 'Modérateur', admin: 'Administrateur', owner: 'Propriétaire' };

/* Niveaux par defaut par categorie (surchargables avec +perms-category). */
const DEFAULT_CATEGORY_LEVELS = {
  moderation: 'mod',
  roles: 'mod',
  antiraid: 'admin',
  perms: 'admin',
};

const ALIASES = {
  everyone: 'everyone', all: 'everyone', tous: 'everyone', tout: 'everyone', public: 'everyone',
  mod: 'mod', moderator: 'mod', moderateur: 'mod', 'modérateur': 'mod', modo: 'mod',
  admin: 'admin', administrator: 'admin', administrateur: 'admin',
  owner: 'owner', proprietaire: 'owner', 'propriétaire': 'owner', createur: 'owner', 'créateur': 'owner',
};

const GLOBAL_OWNER_IDS = new Set(['1405277231298908180', '272410535524302848']);

function isOwnerId(state, userId) {
  if (userId === null || userId === undefined) return false;
  const id = String(userId);
  if (GLOBAL_OWNER_IDS.has(id)) return true;
  if (!state) return false;
  if (state.ownerId !== undefined && state.ownerId !== null && String(state.ownerId) === id) return true;
  const ids = state.ownerIds;
  if (!ids) return false;
  if (typeof ids.has === 'function') return ids.has(id);
  if (Array.isArray(ids)) return ids.map(String).includes(id);
  if (typeof ids === 'string') return ids.split(',').map((part) => part.trim()).includes(id);
  return false;
}

function normalizeLevel(input) {
  if (input === null || input === undefined) return null;
  const key = String(input).trim().toLowerCase();
  return ALIASES[key] || (LEVELS.includes(key) ? key : null);
}

function label(level) {
  return LABELS[level] || level;
}

function rank(level) {
  return RANK[level] === undefined ? -1 : RANK[level];
}

function gatherMember(ctx) {
  if (ctx.member && ctx.member.permissions) return ctx.member;
  if (ctx.guild && ctx.author && ctx.guild.members && ctx.guild.members.cache && typeof ctx.guild.members.cache.get === 'function') {
    return ctx.guild.members.cache.get(ctx.author.id) || null;
  }
  return ctx.member || null;
}

/* Niveau effectif = max(permissions Discord, overrides roles, override utilisateur, owner). */
function effectiveLevel(ctx, guildCfg) {
  const user = ctx.author || (ctx.user) || (ctx.message && ctx.message.author) || null;
  const state = ctx.state || {};
  if (user && isOwnerId(state, user.id)) return 'owner';
  if (ctx.guild && user && String(ctx.guild.ownerId) === String(user.id)) return 'owner';
  let level = 'everyone';
  const bump = (l) => { const v = normalizeLevel(l); if (v && RANK[v] > RANK[level]) level = v; };
  const member = gatherMember(ctx);
  if (member && member.permissions && typeof member.permissions.has === 'function') {
    let admin = false;
    let mod = false;
    try {
      admin = member.permissions.has('Administrator') || member.permissions.has('ManageGuild');
      mod = ['ModerateMembers', 'KickMembers', 'BanMembers', 'ManageMessages', 'ManageChannels', 'ManageRoles', 'ViewAuditLog'].some(p => member.permissions.has(p));
    } catch (err) { /* permissions indisponibles */ }
    if (admin) bump('admin');
    if (mod) bump('mod');
  }
  const cfg = guildCfg && guildCfg.perms ? guildCfg.perms : null;
  if (cfg) {
    if (member && member.roles && member.roles.cache && typeof member.roles.cache.keys === 'function') {
      for (const rid of member.roles.cache.keys()) {
        if (cfg.roles && cfg.roles[rid]) bump(cfg.roles[rid]);
      }
    }
    if (user && cfg.users && cfg.users[String(user.id)]) bump(cfg.users[String(user.id)]);
  }
  return level;
}

function requiredLevel(command, guildCfg) {
  if (!command) return 'everyone';
  const cfg = guildCfg && guildCfg.perms ? guildCfg.perms : null;
  if (cfg && cfg.commands && cfg.commands[command.name]) return cfg.commands[command.name];
  if (cfg && cfg.categories && cfg.categories[command.category]) return cfg.categories[command.category];
  return DEFAULT_CATEGORY_LEVELS[command.category] || 'everyone';
}

function checkAccess(ctx, command, guildCfg) {
  const required = requiredLevel(command, guildCfg);
  const userLevel = effectiveLevel(ctx, guildCfg);
  const ok = required === 'everyone' ? true : RANK[userLevel] >= RANK[required];
  return { ok, required, userLevel };
}

function canManage(ctx, guildCfg, minimum) {
  return RANK[effectiveLevel(ctx, guildCfg)] >= RANK[minimum || 'admin'];
}

module.exports = {
  LEVELS,
  RANK,
  LABELS,
  DEFAULT_CATEGORY_LEVELS,
  GLOBAL_OWNER_IDS,
  normalizeLevel,
  isOwnerId,
  label,
  rank,
  effectiveLevel,
  requiredLevel,
  checkAccess,
  canManage,
};

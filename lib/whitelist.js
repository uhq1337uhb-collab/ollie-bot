const {
  ActionRowBuilder,
  RoleSelectMenuBuilder,
  UserSelectMenuBuilder,
} = require('discord.js');
const { emoji } = require('../commands/_emojis');
const ui = require('../commands/_ui');

const WL_PREFIX = 'wl:';
const MAX_LIST = 20;

function ensureCfg(cfg) {
  if (!Array.isArray(cfg.whitelist)) cfg.whitelist = [];
  if (!Array.isArray(cfg.whitelistRoles)) cfg.whitelistRoles = [];
  return cfg;
}

function memberRoleIds(member) {
  if (!member || !member.roles) return [];
  if (member.roles.cache) {
    if (typeof member.roles.cache.keys === 'function') return [...member.roles.cache.keys()];
    return [...member.roles.cache.values()].map((r) => (typeof r === 'string' ? r : (r && r.id))).filter(Boolean);
  }
  if (Array.isArray(member.roles)) return member.roles.map((r) => (typeof r === 'string' ? r : (r && r.id))).filter(Boolean);
  return [];
}

function isWhitelistedMember(member, cfg) {
  if (!member || !cfg) return false;
  const id = String(member.id || (member.user && member.user.id) || '');
  const users = Array.isArray(cfg.whitelist) ? cfg.whitelist.map(String) : [];
  const roles = Array.isArray(cfg.whitelistRoles) ? cfg.whitelistRoles.map(String) : [];
  if (id && (users.includes(id) || roles.includes(id))) return true;
  const memberRoles = memberRoleIds(member).map(String);
  for (const rid of memberRoles) {
    if (roles.includes(rid) || users.includes(rid)) return true;
  }
  return false;
}

function hasAdminBit(perms) {
  if (!perms) return false;
  if (typeof perms.has === 'function') return perms.has('Administrator');
  if (Array.isArray(perms)) return perms.includes('Administrator');
  if (typeof perms === 'bigint') return (perms & 8n) === 8n;
  if (typeof perms === 'number') return (BigInt(perms) & 8n) === 8n;
  if (typeof perms === 'string' && /^\d+$/.test(perms)) return (BigInt(perms) & 8n) === 8n;
  if (typeof perms.bitfield === 'bigint') return (perms.bitfield & 8n) === 8n;
  if (typeof perms.bitfield === 'string' && /^\d+$/.test(perms.bitfield)) return (BigInt(perms.bitfield) & 8n) === 8n;
  return false;
}

function isAdminMember(member) {
  return !!(member && hasAdminBit(member.permissions));
}

function isGuildOwner(interaction) {
  return !!(interaction && interaction.guild && interaction.user
    && String(interaction.guild.ownerId) === String(interaction.user.id));
}

function cleanCfg(guild, cfg) {
  ensureCfg(cfg);
  let changed = false;
  const users = [...new Set(cfg.whitelist.map(String).filter((id) => /^\d{17,20}$/.test(id)))];
  if (users.length !== cfg.whitelist.length || users.some((v, i) => v !== cfg.whitelist[i])) {
    cfg.whitelist = users;
    changed = true;
  }
  let roles = [...new Set(cfg.whitelistRoles.map(String).filter((id) => /^\d{17,20}$/.test(id)))];
  if (guild && guild.roles && guild.roles.cache && guild.roles.cache.size) {
    const filtered = roles.filter((id) => guild.roles.cache.has(id));
    if (filtered.length !== roles.length) {
      roles = filtered;
      changed = true;
    }
  }
  if (roles.length !== cfg.whitelistRoles.length || roles.some((v, i) => v !== cfg.whitelistRoles[i])) {
    cfg.whitelistRoles = roles;
    changed = true;
  }
  return changed;
}

function safeMentionList(guild, ids, kind) {
  const shown = ids.slice(0, MAX_LIST).map((id) => {
    if (kind === 'role') {
      const role = guild && guild.roles && guild.roles.cache ? guild.roles.cache.get(id) : null;
      return '<@&' + id + '>' + (role && guild.roles.cache.size ? '' : ' *(introuvable)*');
    }
    return '<@' + id + '>';
  });
  if (ids.length > MAX_LIST) shown.push('… et ' + (ids.length - MAX_LIST) + ' autre(s)');
  return shown.join('\n');
}

function buildPanel(ctx, guild, cfg) {
  ensureCfg(cfg);
  const roles = cfg.whitelistRoles;
  const users = cfg.whitelist;
  const embed = {
    color: 0x0EA5E9,
    title: emoji.rules + '  Whitelist — anti-raid & kickall',
    description: '> Les rôles et membres ci-dessous sont **protégés** : ils ne sont jamais expulsés, bannis ou bloqués par l\'anti-raid, et le kickall les épargne automatiquement.\n> Sélectionne dans les menus ci-dessous pour ajouter ou retirer une protection. Chaque choix est enregistré immédiatement.',
    fields: [
      { name: emoji.roles + '  Rôles protégés — ' + roles.length, value: roles.length ? safeMentionList(guild, roles, 'role') : 'Aucun rôle protégé.', inline: true },
      { name: emoji.members + '  Membres protégés — ' + users.length, value: users.length ? safeMentionList(guild, users, 'member') : 'Aucun membre protégé.', inline: true },
      { name: emoji.info + '  Bon à savoir', value: 'Les administrateurs du serveur peuvent modifier cette liste avec les menus ci-dessous. Seules les actions automatiques (anti-raid et kickall) respectent cette whitelist ; les commandes manuelles ciblant explicitement un membre ne sont pas bloquées.', inline: false },
    ],
  };
  const rows = [];
  rows.push(new ActionRowBuilder().addComponents(
    new RoleSelectMenuBuilder()
      .setCustomId(WL_PREFIX + 'addroles')
      .setPlaceholder('Ajouter des rôles à protéger...')
      .setMinValues(1)
      .setMaxValues(25)
  ));
  rows.push(new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder()
      .setCustomId(WL_PREFIX + 'addusers')
      .setPlaceholder('Ajouter des membres à protéger...')
      .setMinValues(1)
      .setMaxValues(25)
  ));
  if (roles.length) {
    rows.push(new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId(WL_PREFIX + 'delroles')
        .setPlaceholder('Retirer des rôles de la whitelist...')
        .setMinValues(1)
        .setMaxValues(25)
    ));
  }
  if (users.length) {
    rows.push(new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(WL_PREFIX + 'delusers')
        .setPlaceholder('Retirer des membres de la whitelist...')
        .setMinValues(1)
        .setMaxValues(25)
    ));
  }
  return { embed, components: rows };
}

function clearWhitelist(cfg) {
  ensureCfg(cfg);
  const had = cfg.whitelist.length + cfg.whitelistRoles.length;
  cfg.whitelist = [];
  cfg.whitelistRoles = [];
  return had;
}

async function handleInteraction(interaction, state) {
  const customId = String(interaction && interaction.customId ? interaction.customId : '');
  if (!customId.startsWith(WL_PREFIX)) return false;
  const guild = interaction.guild;
  const store = state && state.store;
  const client = interaction.client;
  const ctxLike = {
    client,
    author: interaction.user,
    member: interaction.member,
    guild,
    prefix: (state && state.prefix) || '+',
    state,
  };
  const deny = async (text) => {
    try {
      if (!interaction.replied && !interaction.deferred) await interaction.reply({ content: text, ephemeral: true, allowedMentions: { parse: [] } });
      else await interaction.followUp({ content: text, ephemeral: true, allowedMentions: { parse: [] } }).catch(() => {});
    } catch (err) { /* interaction expiree */ }
  };
  if (!store || !guild) {
    await deny('Whitelist indisponible sur ce serveur.');
    return true;
  }
  const isAdmin = hasAdminBit(interaction.memberPermissions) || isAdminMember(interaction.member) || isGuildOwner(interaction);
  if (!isAdmin) {
    await deny('Permission Administrateur requise pour modifier la whitelist.');
    return true;
  }
  const cfg = ensureCfg(store.guild(guild.id).antiraid);
  const action = customId.slice(WL_PREFIX.length);
  const values = Array.isArray(interaction.values) ? interaction.values.map(String) : [];
  let changed = false;
  if (action === 'addroles' && typeof interaction.isRoleSelectMenu === 'function' && interaction.isRoleSelectMenu()) {
    for (const id of values) {
      if (!/^\d{17,20}$/.test(id) || id === guild.id) continue;
      if (guild.roles && guild.roles.cache && guild.roles.cache.size && !guild.roles.cache.has(id)) continue;
      if (!cfg.whitelistRoles.includes(id)) {
        cfg.whitelistRoles.push(id);
        changed = true;
      }
    }
  } else if (action === 'addusers' && typeof interaction.isUserSelectMenu === 'function' && interaction.isUserSelectMenu()) {
    for (const id of values) {
      if (!/^\d{17,20}$/.test(id)) continue;
      if (!cfg.whitelist.includes(id)) {
        cfg.whitelist.push(id);
        changed = true;
      }
    }
  } else if (action === 'delroles' && typeof interaction.isRoleSelectMenu === 'function' && interaction.isRoleSelectMenu()) {
    const before = cfg.whitelistRoles.length;
    cfg.whitelistRoles = cfg.whitelistRoles.filter((id) => !values.includes(id));
    if (cfg.whitelistRoles.length !== before) changed = true;
  } else if (action === 'delusers' && typeof interaction.isUserSelectMenu === 'function' && interaction.isUserSelectMenu()) {
    const before = cfg.whitelist.length;
    cfg.whitelist = cfg.whitelist.filter((id) => !values.includes(id));
    if (cfg.whitelist.length !== before) changed = true;
  } else {
    await deny('Action whitelist inconnue.');
    return true;
  }
  if (cleanCfg(guild, cfg)) changed = true;
  if (changed) await store.save();
  const payload = buildPanel(ctxLike, guild, cfg);
  const branded = ui.brandEmbed(ctxLike, payload.embed, { category: 'antiraid' });
  await interaction.update({ embeds: [ui.toEmbedBuilder(branded)], components: payload.components }).catch(() => {});
  return true;
}

module.exports = {
  WL_PREFIX,
  ensureCfg,
  isWhitelistedMember,
  isAdminMember,
  cleanCfg,
  buildPanel,
  clearWhitelist,
  handleInteraction,
};

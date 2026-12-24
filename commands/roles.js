const { COLORS, resolveMember, resolveRole, resolveChannel } = require('./_util');

const PERMS = [
  'ViewChannel', 'SendMessages', 'SendMessagesInThreads', 'EmbedLinks', 'AttachFiles', 'AddReactions',
  'UseExternalEmojis', 'MentionEveryone', 'ManageMessages', 'ManageChannels', 'ManageRoles', 'ManageGuild',
  'ManageNicknames', 'ManageWebhooks', 'ManageThreads', 'CreatePublicThreads', 'CreatePrivateThreads',
  'ReadMessageHistory', 'Connect', 'Speak', 'Stream', 'MuteMembers', 'DeafenMembers', 'MoveMembers',
  'PrioritySpeaker', 'RequestToSpeak', 'ModerateMembers', 'KickMembers', 'BanMembers', 'Administrator',
  'ManageEmojisAndStickers', 'CreateInstantInvite', 'ChangeNickname', 'ViewAuditLog',
];

function hasPerm(ctx, perm) {
  return !!(ctx.member && ctx.member.permissions && typeof ctx.member.permissions.has === 'function' && ctx.member.permissions.has(perm));
}

function findPerm(input) {
  const needle = String(input || '').toLowerCase();
  return PERMS.find(p => p.toLowerCase() === needle) || null;
}

function resolveOverwriteTarget(ctx, arg) {
  if (!ctx.guild || !arg) return null;
  const raw = String(arg);
  if (raw.toLowerCase() === 'everyone' || raw === '@everyone') return ctx.guild.roles.everyone;
  const rMention = ctx.message.mentions && ctx.message.mentions.roles ? ctx.message.mentions.roles.first() : null;
  const mMention = ctx.message.mentions && ctx.message.mentions.members ? ctx.message.mentions.members.first() : null;
  const id = (raw.match(/\d{17,20}/) || [null])[0];
  if (mMention && (!id || mMention.id === id)) return mMention;
  if (rMention && (!id || rMention.id === id)) return rMention;
  if (id) {
    const member = ctx.guild.members.cache.get(id);
    if (member) return member;
    const role = ctx.guild.roles.cache.get(id);
    if (role) return role;
  }
  const role = resolveRole(ctx, raw);
  if (role) return role;
  return null;
}

function roleError(ctx, role) {
  const me = ctx.guild.members.me;
  if (role.id === ctx.guild.roles.everyone.id) return 'Impossible de modifier le role @everyone.';
  if (me && role.position >= me.roles.highest.position) return 'Mon role est trop bas pour modifier ce role.';
  return null;
}

module.exports = (api) => {
  const R = (name, desc, fn) => api.add(name, 'roles', desc, fn);
  const miss = (u) => 'Utilisation: +' + u;
  const needGuild = () => 'Commande serveur uniquement.';

  R('role-create', 'Cree un role: +role-create <nom> [couleur hex]', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageRoles')) return 'Permission Gerer les roles requise.';
    const name = ctx.args[0];
    if (!name) return miss('role-create <nom> [couleur hex]');
    let color = undefined;
    if (ctx.args[1]) {
      if (!/^#?[0-9a-fA-F]{6}$/.test(ctx.args[1])) return 'Couleur invalide (format hex attendu, ex #ff0000).';
      color = ctx.args[1].startsWith('#') ? ctx.args[1] : '#' + ctx.args[1];
    }
    const role = await ctx.guild.roles.create({ name: name.slice(0, 100), color, reason: 'Creation par ' + ctx.author.username });
    return 'Role cree: ' + role.name + ' (' + role.id + ')';
  });

  R('role-delete', 'Supprime un role', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageRoles')) return 'Permission Gerer les roles requise.';
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('role-delete <role>');
    const err = roleError(ctx, role); if (err) return err;
    if (role.managed) return 'Ce role est gere par une integration et ne peut pas etre supprime.';
    const name = role.name;
    await role.delete('Suppression par ' + ctx.author.username);
    return 'Role supprime: ' + name;
  });

  R('role-rename', 'Renomme un role: +role-rename <role> <nouveau nom>', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageRoles')) return 'Permission Gerer les roles requise.';
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('role-rename <role> <nouveau nom>');
    const name = ctx.args.slice(1).join(' ').slice(0, 100);
    if (!name) return miss('role-rename <role> <nouveau nom>');
    const err = roleError(ctx, role); if (err) return err;
    await role.setName(name, 'Renommage par ' + ctx.author.username);
    return 'Role renomme en: ' + name;
  });

  R('role-set-color', 'Change la couleur d un role: +role-set-color <role> <#hex|reset>', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageRoles')) return 'Permission Gerer les roles requise.';
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('role-set-color <role> <#hex|reset>');
    const col = ctx.args[1];
    if (!col) return miss('role-set-color <role> <#hex|reset>');
    if (col === 'reset') {
      const err = roleError(ctx, role); if (err) return err;
      await role.setColor(null);
      return 'Couleur du role ' + role.name + ' reinitialisee.';
    }
    if (!/^#?[0-9a-fA-F]{6}$/.test(col)) return 'Couleur invalide (format #ff0000).';
    const err = roleError(ctx, role); if (err) return err;
    const value = await role.setColor(col.startsWith('#') ? col : '#' + col);
    return 'Couleur du role ' + role.name + ' changee en #' + value.color.toString(16).padStart(6, '0') + '.';
  });

  R('role-hoist', 'Affiche ou masque un role separement: +role-hoist <role> <on|off>', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageRoles')) return 'Permission Gerer les roles requise.';
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('role-hoist <role> <on|off>');
    const v = (ctx.args[1] || '').toLowerCase();
    if (!['on', 'off', 'oui', 'non', 'true', 'false'].includes(v)) return miss('role-hoist <role> <on|off>');
    const err = roleError(ctx, role); if (err) return err;
    await role.setHoist(['on', 'oui', 'true'].includes(v));
    return 'Affichage separe de ' + role.name + ': ' + (role.hoist ? 'oui' : 'non');
  });

  R('role-mentionable', 'Rend un role mentionnable ou non', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageRoles')) return 'Permission Gerer les roles requise.';
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('role-mentionable <role> <on|off>');
    const v = (ctx.args[1] || '').toLowerCase();
    if (!['on', 'off', 'oui', 'non', 'true', 'false'].includes(v)) return miss('role-mentionable <role> <on|off>');
    const err = roleError(ctx, role); if (err) return err;
    await role.setMentionable(['on', 'oui', 'true'].includes(v));
    return 'Role ' + role.name + ' mentionnable: ' + (role.mentionable ? 'oui' : 'non');
  });

  R('role-move', 'Deplace un role a une position donnee', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageRoles')) return 'Permission Gerer les roles requise.';
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('role-move <role> <position>');
    const pos = Number(ctx.args[1]);
    if (!Number.isInteger(pos) || pos < 0) return miss('role-move <role> <position>');
    const err = roleError(ctx, role); if (err) return err;
    await role.setPosition(pos);
    return 'Role ' + role.name + ' deplace a la position ' + pos + '.';
  });

  R('role-perms', 'Affiche les permissions d un role', ctx => {
    if (!ctx.guild) return needGuild();
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('role-perms <role>');
    const perms = role.permissions.toArray();
    return 'Permissions de ' + role.name + ': ' + (perms.length ? perms.join(', ') : 'aucune');
  });

  R('role-clear', 'Retire un role de tous les membres qui l ont', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageRoles')) return 'Permission Gerer les roles requise.';
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('role-clear <role>');
    const err = roleError(ctx, role); if (err) return err;
    const members = [...role.members.values()];
    let count = 0;
    for (const m of members) {
      try { await m.roles.remove(role); count++; } catch {}
    }
    return 'Role ' + role.name + ' retire de ' + count + ' membre(s).';
  });

  R('channel-create', 'Cree un salon: +channel-create <nom> [text|voice|category|forum]', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const { ChannelType } = require('discord.js');
    const name = ctx.args[0];
    if (!name) return miss('channel-create <nom> [text|voice|category|forum]');
    const map = { text: ChannelType.GuildText, voice: ChannelType.GuildVoice, category: ChannelType.GuildCategory, forum: ChannelType.GuildForum };
    const kind = (ctx.args[1] || 'text').toLowerCase();
    if (!map[kind]) return 'Type invalide. Choix: text, voice, category, forum.';
    const ch = await ctx.guild.channels.create({ name: name.slice(0, 100), type: map[kind], reason: 'Creation par ' + ctx.author.username });
    return 'Salon cree: ' + ch.name + ' (' + ch.id + ')';
  });

  R('channel-delete', 'Supprime un salon', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return miss('channel-delete <salon>');
    const name = ch.name || ch.id;
    await ch.delete('Suppression par ' + ctx.author.username);
    return 'Salon supprime: ' + name;
  });

  R('channel-rename', 'Renomme un salon: +channel-rename <salon> <nouveau nom>', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return miss('channel-rename <salon> <nouveau nom>');
    const name = ctx.args.slice(1).join(' ').trim().slice(0, 100);
    if (!name) return miss('channel-rename <salon> <nouveau nom>');
    await ch.setName(name, 'Renommage par ' + ctx.author.username);
    return 'Salon renomme en: ' + name;
  });

  R('topic-set', 'Change le sujet d un salon: +topic-set <salon> <sujet>', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return miss('topic-set <salon> <sujet>');
    const topic = ctx.args.slice(1).join(' ').slice(0, 1024);
    if (!topic) return miss('topic-set <salon> <sujet>');
    await ch.setTopic(topic, 'Sujet modifie par ' + ctx.author.username);
    return 'Sujet mis a jour pour #' + ch.name + '.';
  });

  R('nsfw-set', 'Active ou desactive le mode NSFW d un salon', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return miss('nsfw-set <salon> <on|off>');
    const v = (ctx.args[1] || '').toLowerCase();
    if (!['on', 'off', 'oui', 'non', 'true', 'false'].includes(v)) return miss('nsfw-set <salon> <on|off>');
    const val = ['on', 'oui', 'true'].includes(v);
    await ch.setNSFW(val, 'NSFW modifie par ' + ctx.author.username);
    return 'Salon #' + ch.name + ' NSFW: ' + (val ? 'oui' : 'non');
  });

  R('slowmode-set', 'Regle le mode lent d un salon: +slowmode-set <salon> <secondes>', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return miss('slowmode-set <salon> <secondes>');
    const sec = Number(ctx.args[1]);
    if (!Number.isFinite(sec) || sec < 0 || sec > 21600) return 'Secondes entre 0 et 21600 attendues.';
    await ch.setRateLimitPerUser(Math.floor(sec), 'Slowmode par ' + ctx.author.username);
    return 'Mode lent de #' + ch.name + ' regle sur ' + Math.floor(sec) + 's.';
  });

  R('channel-clone', 'Clone un salon', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return miss('channel-clone <salon>');
    const cloned = await ch.clone();
    return 'Salon clone: ' + cloned.name + ' (' + cloned.id + ')';
  });

  R('channel-move', 'Deplace un salon a une position donnee', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return miss('channel-move <salon> <position>');
    const pos = Number(ctx.args[1]);
    if (!Number.isInteger(pos) || pos < 0) return miss('channel-move <salon> <position>');
    await ch.setPosition(pos);
    return 'Salon #' + ch.name + ' deplace a la position ' + pos + '.';
  });

  R('category-create', 'Cree une categorie de salons', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const name = ctx.args.join(' ').slice(0, 100);
    if (!name) return miss('category-create <nom>');
    const { ChannelType } = require('discord.js');
    const ch = await ctx.guild.channels.create({ name, type: ChannelType.GuildCategory });
    return 'Categorie creee: ' + ch.name + ' (' + ch.id + ')';
  });

  R('category-delete', 'Supprime une categorie (les salons enfants ne sont pas supprimes)', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch || ch.type !== 4) return miss('category-delete <nom de la categorie>');
    const name = ch.name;
    await ch.delete('Suppression par ' + ctx.author.username);
    return 'Categorie supprimee: ' + name;
  });

  R('category-rename', 'Renomme une categorie: +category-rename <categorie> <nouveau nom>', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch || ch.type !== 4) return miss('category-rename <categorie> <nouveau nom>');
    const name = ctx.args.slice(1).join(' ').trim().slice(0, 100);
    if (!name) return miss('category-rename <categorie> <nouveau nom>');
    await ch.setName(name);
    return 'Categorie renommee en: ' + name;
  });

  R('thread-create', 'Cree un fil dans un salon: +thread-create <nom> [salon]', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'CreatePublicThreads')) return 'Permission Creer des fils publics requise.';
    const name = ctx.args[0];
    if (!name) return miss('thread-create <nom> [salon]');
    const parent = ctx.args[1] ? resolveChannel(ctx, ctx.args[1]) : ctx.channel;
    if (!parent || !parent.threads || typeof parent.threads.create !== 'function') return 'Salon parent invalide (fils impossibles ici).';
    const thread = await parent.threads.create({ name: name.slice(0, 100), reason: 'Creation par ' + ctx.author.username });
    return 'Fil cree: <#' + thread.id + '>';
  });

  R('thread-lock', 'Verrouille le fil courant', async ctx => {
    const t = ctx.channel;
    if (!t || typeof t.setLocked !== 'function') return 'Commande a utiliser dans un fil.';
    await t.setLocked(true);
    return 'Fil verrouille.';
  });

  R('thread-unlock', 'Deverrouille le fil courant', async ctx => {
    const t = ctx.channel;
    if (!t || typeof t.setLocked !== 'function') return 'Commande a utiliser dans un fil.';
    await t.setLocked(false);
    return 'Fil deverrouille.';
  });

  R('thread-delete', 'Supprime le fil courant', async ctx => {
    const t = ctx.channel;
    if (!t || typeof t.delete !== 'function' || typeof t.setLocked !== 'function') return 'Commande a utiliser dans un fil.';
    const id = t.id;
    await t.delete('Suppression du fil');
    return 'Fil supprime (' + id + ').';
  });

  R('thread-rename', 'Renomme le fil courant', async ctx => {
    const t = ctx.channel;
    if (!t || typeof t.setLocked !== 'function') return 'Commande a utiliser dans un fil.';
    const name = ctx.argString.trim().slice(0, 100);
    if (!name) return miss('thread-rename <nouveau nom>');
    await t.setName(name);
    return 'Fil renomme en: ' + name;
  });

  R('thread-list', 'Liste les fils visibles dans le cache du serveur', ctx => {
    if (!ctx.guild) return needGuild();
    const threads = ctx.guild.channels.cache.filter(c => typeof c.isThread === 'function' && c.isThread());
    return threads.size ? threads.map(t => t.name + ' (' + t.id + ')').slice(0, 50).join('\n') : 'Aucun fil en cache.';
  });

  R('thread-archive', 'Archive le fil courant', async ctx => {
    const t = ctx.channel;
    if (!t || typeof t.setArchived !== 'function') return 'Commande a utiliser dans un fil.';
    await t.setArchived(true);
    return 'Fil archive.';
  });

  R('invite-create', 'Cree une invitation pour le salon courant: +invite-create [maxAgeSec] [maxUses]', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'CreateInstantInvite')) return 'Permission Creer une invitation requise.';
    const maxAge = ctx.args[0] !== undefined ? Math.max(0, Math.min(604800, Math.floor(Number(ctx.args[0]) || 0))) : 86400;
    const maxUses = ctx.args[1] !== undefined ? Math.max(0, Math.min(100, Math.floor(Number(ctx.args[1]) || 0))) : 0;
    const inv = await ctx.channel.createInvite({ maxAge, maxUses, unique: true, reason: 'Invitation par ' + ctx.author.username });
    return 'Invitation: https://discord.gg/' + inv.code;
  });

  R('invite-delete', 'Supprime une invitation du salon par son code', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageGuild')) return 'Permission Gerer le serveur requise.';
    const raw = ctx.args[0];
    if (!raw) return miss('invite-delete <code>');
    const code = raw.replace(/^https?:\/\/(discord\.gg\/|discord\.com\/invite\/)/i, '');
    try {
      const invites = await ctx.channel.fetchInvites();
      const inv = invites.find(i => i.code === code);
      if (!inv) return 'Invitation introuvable dans ce salon.';
      await inv.delete('Suppression par ' + ctx.author.username);
      return 'Invitation supprimee: ' + code;
    } catch { return 'Impossible de recuperer les invitations.'; }
  });

  function overwriteCmd(kind) {
    return async ctx => {
      if (!ctx.guild) return needGuild();
      if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
      const usage = 'Utilisation: +overwrite-' + kind + ' <salon|ici> <role/membre/@everyone> <permission>';
      const chArg = ctx.args[0];
      if (!chArg) return usage;
      const ch = chArg === 'ici' ? ctx.channel : resolveChannel(ctx, chArg);
      if (!ch) return 'Salon introuvable. ' + usage;
      const targetArg = ctx.args[1];
      const target = resolveOverwriteTarget(ctx, targetArg);
      if (!target) return 'Cible introuvable (role, membre ou @everyone). ' + usage;
      const perm = findPerm(ctx.args[2]);
      if (!perm) return 'Permission inconnue. Tape +perms-list pour la liste. ' + usage;
      const value = kind === 'allow' ? true : kind === 'deny' ? false : null;
      await ch.permissionOverwrites.edit(target, { [perm]: value }, { reason: 'Overwrite par ' + ctx.author.username });
      const label = kind === 'allow' ? 'autorisee' : kind === 'deny' ? 'refusee' : 'reinitialisee';
      return 'Permission ' + perm + ' ' + label + ' pour ' + (target.name || target.id) + ' sur #' + ch.name + '.';
    };
  }
  R('overwrite-allow', 'Autorise une permission sur un salon: +overwrite-allow <salon> <cible> <permission>', overwriteCmd('allow'));
  R('overwrite-deny', 'Refuse une permission sur un salon: +overwrite-deny <salon> <cible> <permission>', overwriteCmd('deny'));
  R('overwrite-reset', 'Reinitialise une permission sur un salon: +overwrite-reset <salon> <cible> <permission>', overwriteCmd('reset'));

  R('overwrite-list', 'Liste les permissions surchargees d un salon', ctx => {
    if (!ctx.guild) return needGuild();
    const ch = ctx.args[0] === 'ici' ? ctx.channel : resolveChannel(ctx, ctx.args[0]);
    if (!ch) return miss('overwrite-list <salon|ici>');
    const list = ch.permissionOverwrites ? ch.permissionOverwrites.cache.map(o => {
      const target = o.type === 1 ? 'membre ' + o.id : 'role ' + (ctx.guild.roles.cache.get(o.id) ? ctx.guild.roles.cache.get(o.id).name : o.id);
      return target + ': allow=' + o.allow.toArray().length + ' deny=' + o.deny.toArray().length;
    }) : [];
    return list.length ? list.slice(0, 25).join('\n') : 'Aucune surcharge de permission.';
  });

  R('perms-list', 'Liste les noms de permissions utilisables', () => PERMS.join(', '));

  R('emoji-add', 'Ajoute un emoji au serveur: +emoji-add <nom> <url>', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageEmojisAndStickers')) return 'Permission Gerer les emojis requise.';
    const name = ctx.args[0];
    const url = ctx.args[1];
    if (!name || !url) return miss('emoji-add <nom> <url>');
    if (!/^https:\/\//i.test(url)) return 'URL https valide attendue.';
    const emoji = await ctx.guild.emojis.create({ attachment: url, name: name.slice(0, 32), reason: 'Ajout par ' + ctx.author.username });
    return 'Emoji ajoute: ' + emoji.name + ' (' + emoji.id + ')';
  });

  function findEmoji(ctx, raw) {
    if (!ctx.guild || !raw) return null;
    const id = (String(raw).match(/\d{17,20}/) || [null])[0];
    if (id) { const e = ctx.guild.emojis.cache.get(id); if (e) return e; }
    const name = String(raw).replace(/:/g, '');
    return ctx.guild.emojis.cache.find(e => e.name === name) || null;
  }

  R('emoji-delete', 'Supprime un emoji du serveur', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageEmojisAndStickers')) return 'Permission Gerer les emojis requise.';
    const emoji = findEmoji(ctx, ctx.args[0]);
    if (!emoji) return miss('emoji-delete <nom ou emoji>');
    const name = emoji.name;
    await emoji.delete('Suppression par ' + ctx.author.username);
    return 'Emoji supprime: ' + name;
  });

  R('emoji-rename', 'Renomme un emoji du serveur', async ctx => {
    if (!ctx.guild) return needGuild();
    if (!hasPerm(ctx, 'ManageEmojisAndStickers')) return 'Permission Gerer les emojis requise.';
    const emoji = findEmoji(ctx, ctx.args[0]);
    if (!emoji) return miss('emoji-rename <emoji> <nouveau nom>');
    const name = (ctx.args[1] || '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32);
    if (!name) return 'Nom invalide (lettres, chiffres, underscore; 32 caracteres max).';
    await emoji.setName(name);
    return 'Emoji renomme en: ' + name;
  });
};

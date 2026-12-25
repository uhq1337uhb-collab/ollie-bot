const os = require('os');
const { COLORS, formatDuration, parseTime, resolveMember, resolveUser, resolveRole, resolveChannel } = require('./_util');
const ui = require('./_ui');
const { emoji } = require('./_emojis');
const { isOwnerId } = require('../lib/permissions');
const osintPanel = require('./_osint_panel');
const { defaultConfig } = require('../lib/store');
const { DEFAULT_WELCOME, sendGuildLog } = require('../lib/server-config');

const DISCORD_EPOCH = 1420070400000n;

function snowflakeToDate(id) {
  if (!/^\d{17,20}$/.test(String(id))) return null;
  try {
    const ms = Number((BigInt(id) >> 22n) + DISCORD_EPOCH);
    return new Date(ms);
  } catch { return null; }
}

function hexToRgb(hex) {
  const m = String(hex).trim().match(/^#?([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}

function permList(perms) {
  if (!perms) return 'Aucune permission.';
  const arr = typeof perms.toArray === 'function' ? perms.toArray() : [];
  return arr.length ? arr.join(', ') : 'Aucune permission.';
}


function isAdminMember(ctx) {
  return !!(ctx.member && ctx.member.permissions && typeof ctx.member.permissions.has === 'function' && ctx.member.permissions.has('Administrator'));
}
function hostedOwnerId(ctx) {
  return ctx && ctx.client && ctx.client.__hostedFor ? String(ctx.client.__hostedFor) : null;
}
function canChangePrefix(ctx) {
  if (!ctx || !ctx.author) return false;
  if (isOwnerId(ctx.state, ctx.author.id)) return true;
  const hostedFor = hostedOwnerId(ctx);
  if (hostedFor) return String(ctx.author.id) === hostedFor;
  return isAdminMember(ctx);
}
function prefixError(raw) {
  const p = String(raw === null || raw === undefined ? '' : raw).trim();
  if (!p || p.length > 5 || [...p].some((ch) => ch.charCodeAt(0) <= 32)) return null;
  return p;
}
function prefixDenied(ctx) {
  return hostedOwnerId(ctx)
    ? 'Seul le propriétaire de ce bot hébergé peut changer son préfixe.'
    : 'Permission Administrateur requise.';
}
function prefixChangedMessage(ctx, prefix, reset) {
  const scope = hostedOwnerId(ctx) ? 'Préfixe de ce bot' : 'Préfixe global';
  return scope + (reset ? ' remis à: ' : ' changé en: ') + prefix + (reset ? '' : ' (sauvegarde persistante)');
}

function findConfigChannel(ctx, arg) {
  if (!arg) return null;
  const direct = resolveChannel(ctx, arg);
  if (direct && typeof direct.send === 'function') return direct;
  const name = String(arg).replace(/^#/, '').toLowerCase();
  return ctx.guild.channels.cache.find((c) => c && c.name && c.name.toLowerCase() === name && typeof c.send === 'function') || null;
}

function configOverview(ctx, store, serverCfg) {
  const cfg = serverCfg.config;
  const ar = serverCfg.antiraid;
  const perms = serverCfg.perms || { categories: {}, commands: {}, roles: {}, users: {} };
  const permCount = Object.keys(perms.commands || {}).length + Object.keys(perms.categories || {}).length
    + Object.keys(perms.roles || {}).length + Object.keys(perms.users || {}).length;
  const logValue = cfg.logChannelId
    ? (ctx.guild.channels.cache.has(cfg.logChannelId) ? '<#' + cfg.logChannelId + '>' : '`' + cfg.logChannelId + '` (salon introuvable)')
    : 'Désactivé';
  const welcomeValue = cfg.welcomeChannelId
    ? (ctx.guild.channels.cache.has(cfg.welcomeChannelId) ? '<#' + cfg.welcomeChannelId + '>' : '`' + cfg.welcomeChannelId + '` (salon introuvable)')
    : 'Désactivée';
  const roleValue = cfg.autoRoleId
    ? (ctx.guild.roles.cache.has(cfg.autoRoleId) ? '<@&' + cfg.autoRoleId + '>' : '`' + cfg.autoRoleId + '` (rôle introuvable)')
    : 'Désactivé';
  return {
    color: 0x22C55E,
    title: emoji.utility + '  Configuration du bot',
    description: '> Réglages du serveur **' + ctx.guild.name + '** — réservés aux administrateurs.\n> ' + (hostedOwnerId(ctx) ? 'Préfixe actuel de ce bot' : 'Préfixe global actuel') + ' : `' + ctx.prefix + '`',
    fields: [
      { name: emoji.folder + '  Journal d\'événements', value: logValue, inline: true },
      { name: emoji.speech + '  Bienvenue', value: welcomeValue, inline: true },
      { name: emoji.rules + '  Auto-rôle', value: roleValue, inline: true },
      { name: emoji.clipboard + '  Message de bienvenue', value: (cfg.welcomeMessage || DEFAULT_WELCOME).slice(0, 500), inline: false },
      { name: emoji.moderation + '  Anti-raid', value: ar.enabled ? 'Activé • seuil **' + ar.threshold + '** en **' + ar.windowSeconds + ' s** • action **' + ar.action + '**' : 'Désactivé', inline: true },
      { name: emoji.stats + '  Permissions', value: permCount + ' règle(s) personnalisée(s)', inline: true },
      { name: emoji.info + '  Commandes de configuration', value: '`' + ctx.prefix + 'config logs <#salon|off>` — journal d\'événements\n`' + ctx.prefix + 'config welcome <#salon|off> [message]` — accueil des nouveaux membres\n`' + ctx.prefix + 'config welcome-message <texte>` — placeholders `{user}`, `{server}`, `{count}`\n`' + ctx.prefix + 'config autorole <@rôle|off>` — rôle automatique à l\'arrivée\n`' + ctx.prefix + 'config prefix <préfixe>` — préfixe global\n`' + ctx.prefix + 'config reset` — réinitialise logs, bienvenue et auto-rôle', inline: false },
    ],
  };
}

module.exports = (api) => {
  const U = (name, desc, fn, opts) => api.add(name, 'utility', desc, fn, opts || {});
  const miss = (u) => 'Utilisation: +' + u;
  const needGuild = (ctx) => ctx.guild ? null : 'Cette commande doit etre utilisee dans un serveur.';

  U('ping', 'Affiche la latence du bot', ctx => {
    const apiPing = Math.max(0, Date.now() - (ctx.message.createdTimestamp || Date.now()));
    const ws = ctx.client.ws && typeof ctx.client.ws.ping === 'number' ? ctx.client.ws.ping : 0;
    return 'Pong ! Latence: ' + apiPing + 'ms | WebSocket: ' + ws + 'ms';
  });

  U('uptime', 'Depuis combien de temps le bot tourne', ctx => 'Uptime: ' + formatDuration(Date.now() - (ctx.state.startedAt || Date.now())));

  U('botinfo', 'Informations sur le bot', ctx => ({
    embed: {
      title: 'Informations du bot',
      color: COLORS.info,
      thumbnail: ctx.client.user.displayAvatarURL({ size: 256 }),
      fields: [
        { name: 'Nom', value: ctx.client.user.tag, inline: true },
        { name: 'ID', value: ctx.client.user.id, inline: true },
        { name: 'Uptime', value: formatDuration(Date.now() - (ctx.state.startedAt || Date.now())), inline: true },
        { name: 'Commandes', value: String(ctx.commands.total), inline: true },
        { name: 'Serveurs', value: String(ctx.client.guilds.cache.size), inline: true },
        { name: 'Latence', value: (ctx.client.ws.ping || 0) + 'ms', inline: true },
      ],
      footer: 'Prefix: ' + ctx.prefix,
    },
  }));

  U('userinfo', 'Affiche les informations d un utilisateur', async ctx => {
    const user = await resolveUser(ctx);
    if (!user) return 'Utilisateur introuvable. Mentionne-le ou donne son ID.';
    const member = ctx.guild ? (ctx.guild.members.cache.get(user.id) || await ctx.guild.members.fetch(user.id).catch(() => null)) : null;
    const fields = [
      { name: 'Pseudo', value: user.username, inline: true },
      { name: 'ID', value: user.id, inline: true },
      { name: 'Bot', value: user.bot ? 'Oui' : 'Non', inline: true },
      { name: 'Compte cree', value: new Date(user.createdTimestamp).toISOString().slice(0, 10), inline: true },
    ];
    if (member) {
      fields.push({ name: 'Surnom serveur', value: member.nickname || 'Aucun', inline: true });
      fields.push({ name: 'A rejoint', value: member.joinedTimestamp ? new Date(member.joinedTimestamp).toISOString().slice(0, 10) : 'Inconnu', inline: true });
      fields.push({ name: 'Roles', value: member.roles.cache.filter(r => r.id !== ctx.guild.id).map(r => r.name).slice(0, 15).join(', ') || 'Aucun', inline: false });
    }
    return { embed: { title: 'Infos utilisateur', color: COLORS.info, thumbnail: user.displayAvatarURL({ size: 256 }), fields } };
  });

  U('avatar', 'Affiche l avatar d un utilisateur', async ctx => {
    const user = await resolveUser(ctx);
    if (!user) return 'Utilisateur introuvable.';
    const url = user.displayAvatarURL({ size: 1024 });
    return { embed: { title: 'Avatar de ' + user.username, color: COLORS.info, image: url, description: url } };
  });

  U('avatar-url', 'Donne le lien de l avatar d un utilisateur', async ctx => {
    const user = await resolveUser(ctx);
    if (!user) return 'Utilisateur introuvable.';
    return user.displayAvatarURL({ size: 1024 });
  });

  U('banner', 'Affiche la banniere d un utilisateur', async ctx => {
    const user = await resolveUser(ctx);
    if (!user) return 'Utilisateur introuvable.';
    const url = user.bannerURL({ size: 1024 });
    if (!url) return user.username + ' n a pas de banniere.';
    return { embed: { title: 'Banniere de ' + user.username, color: COLORS.info, image: url, description: url } };
  });

  U('banner-url', 'Donne le lien de la banniere d un utilisateur', async ctx => {
    const user = await resolveUser(ctx);
    if (!user) return 'Utilisateur introuvable.';
    const url = user.bannerURL({ size: 1024 });
    return url || user.username + ' n a pas de banniere.';
  });

  U('serverinfo', 'Informations sur le serveur', ctx => {
    const g = ctx.guild;
    if (!g) return needGuild(ctx);
    return {
      embed: {
        title: 'Infos serveur',
        color: COLORS.info,
        thumbnail: g.iconURL({ size: 256 }) || undefined,
        fields: [
          { name: 'Nom', value: g.name, inline: true },
          { name: 'ID', value: g.id, inline: true },
          { name: 'Proprietaire', value: '<@' + g.ownerId + '>', inline: true },
          { name: 'Membres', value: String(g.memberCount), inline: true },
          { name: 'Salons', value: String(g.channels.cache.size), inline: true },
          { name: 'Roles', value: String(g.roles.cache.size), inline: true },
          { name: 'Boosts', value: (g.premiumSubscriptionCount || 0) + ' (niveau ' + g.premiumTier + ')', inline: true },
          { name: 'Cree le', value: new Date(g.createdTimestamp).toISOString().slice(0, 10), inline: true },
          { name: 'Verification', value: String(g.verificationLevel), inline: true },
        ],
      },
    };
  });

  U('servericon', 'Affiche l icone du serveur', ctx => {
    const g = ctx.guild;
    if (!g) return needGuild(ctx);
    const url = g.iconURL({ size: 1024 });
    return url ? { embed: { title: 'Icone de ' + g.name, color: COLORS.info, image: url, description: url } } : 'Ce serveur n a pas d icone.';
  });

  U('serverbanner', 'Affiche la banniere du serveur', ctx => {
    const g = ctx.guild;
    if (!g) return needGuild(ctx);
    const url = g.bannerURL({ size: 1024 });
    return url ? { embed: { title: 'Banniere de ' + g.name, color: COLORS.info, image: url, description: url } } : 'Ce serveur n a pas de banniere.';
  });

  U('membercount', 'Nombre de membres du serveur', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    return 'Membres: ' + ctx.guild.memberCount;
  });

  U('channelinfo', 'Informations sur un salon', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return 'Salon introuvable.';
    return {
      embed: {
        title: 'Infos salon',
        color: COLORS.info,
        fields: [
          { name: 'Nom', value: ch.name || '(inconnu)', inline: true },
          { name: 'ID', value: ch.id, inline: true },
          { name: 'Type', value: String(ch.type), inline: true },
          { name: 'Categorie', value: ch.parent ? ch.parent.name : 'Aucune', inline: true },
          { name: 'Cree le', value: new Date(ch.createdTimestamp).toISOString().slice(0, 10), inline: true },
          { name: 'Sujet', value: (ch.topic || 'Aucun').slice(0, 1024), inline: false },
        ],
      },
    };
  });

  U('roleinfo', 'Informations sur un role', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('roleinfo <nom ou mention du role>');
    return {
      embed: {
        title: 'Infos role: ' + role.name,
        color: role.color || COLORS.info,
        fields: [
          { name: 'ID', value: role.id, inline: true },
          { name: 'Couleur', value: '#' + role.color.toString(16).padStart(6, '0'), inline: true },
          { name: 'Position', value: String(role.position), inline: true },
          { name: 'Membres', value: String(role.members.size), inline: true },
          { name: 'Mentionnable', value: role.mentionable ? 'Oui' : 'Non', inline: true },
          { name: 'Affiche separement', value: role.hoist ? 'Oui' : 'Non', inline: true },
          { name: 'Geree par integration', value: role.managed ? 'Oui' : 'Non', inline: true },
        ],
      },
    };
  });

  U('roles', 'Liste les roles du serveur', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const list = ctx.guild.roles.cache.sort((a, b) => b.position - a.position).map(r => r.name);
    return list.slice(0, 100).join(', ') || 'Aucun role.';
  });

  U('channels', 'Liste les salons du serveur', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const list = ctx.guild.channels.cache.map(c => '#' + (c.name || c.id));
    return list.slice(0, 150).join(', ') || 'Aucun salon.';
  });

  U('emojis', 'Liste les emojis du serveur', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const list = ctx.guild.emojis.cache.map(e => e.name + ' (' + e.id + ')');
    return list.slice(0, 80).join(', ') || 'Aucun emoji.';
  });

  U('help', "Affiche l'aide et la liste des commandes", ctx => {
    const reg = ctx.commands;
    const prefix = ctx.prefix;
    const arg = (ctx.args[0] || '').toLowerCase().replace(/^\+/, '');
    if (!arg) return ui.helpHome(ctx);
    if (arg === 'osint') return osintPanel.panelData(ctx, null, null);
    if (reg.categories.has(arg)) return ui.helpCategory(ctx, arg);
    const cmd = reg.commands.get(arg) || reg.commands.get(reg.aliases.get(arg));
    if (cmd) return ui.helpCommand(ctx, cmd);
    return 'Categorie ou commande inconnue : ' + arg + '. Tape ' + prefix + 'help pour ouvrir le menu.';
  });

  function formatCommand(cmd, prefix) {
    const lines = [prefix + cmd.name + (cmd.usage ? ' ' + cmd.usage : '')];
    lines.push('Categorie: ' + cmd.category);
    lines.push('Description: ' + cmd.description);
    if (cmd.aliases && cmd.aliases.length) lines.push('Alias: ' + cmd.aliases.map(a => prefix + a).join(', '));
    return lines.join('\n');
  }


  U('search-commands', 'Recherche des commandes par mot-cle', ctx => {
    const q = ctx.argString.toLowerCase().trim();
    if (!q) return miss('search-commands <terme>');
    const found = ctx.commands.list().filter(c => c.name.includes(q) || c.description.toLowerCase().includes(q)).slice(0, 40);
    if (!found.length) return 'Aucune commande trouvee pour : ' + ctx.argString;
    return {
      embed: {
        title: 'Recherche : ' + ctx.argString.slice(0, 80),
        description: found.map(c => '**' + ctx.prefix + c.name + '** — ' + c.description).join('\n'),
        footer: found.length + ' resultat(s)',
      },
    };
  });

  U('command-info', 'Details sur une commande', ctx => {
    const name = (ctx.args[0] || '').toLowerCase().replace(/^\+/, '');
    if (!name) return miss('command-info <commande>');
    const cmd = ctx.commands.commands.get(name) || ctx.commands.commands.get(ctx.commands.aliases.get(name));
    return cmd ? ui.helpCommand(ctx, cmd) : 'Commande inconnue: ' + name;
  });

  U('commandcount', 'Nombre total de commandes du bot', ctx => 'Le bot dispose de ' + ctx.commands.total + ' commandes.');

  U('prefix', 'Affiche le prefix actuel', ctx => 'Prefix actuel: ' + ctx.prefix);

  U('setprefix', 'Change le prefix du bot (proprietaire du bot ou admin)', async ctx => {
    if (!canChangePrefix(ctx)) return prefixDenied(ctx);
    const p = prefixError(ctx.args[0]);
    if (!p) return miss('setprefix <nouveau prefix (1 a 5 caracteres, sans espace)>');
    await ctx.setPrefix(p);
    return prefixChangedMessage(ctx, p, false);
  }, { admin: true });

  U('set', 'Modifie un reglage du bot (prefix)', async ctx => {
    const sub = String(ctx.args[0] || '').toLowerCase();
    if (sub === 'prefix' || sub === 'préfixe') {
      if (!canChangePrefix(ctx)) return prefixDenied(ctx);
      const raw = String(ctx.args[1] || '').trim();
      if (/^(reset|off|defaut|défaut)$/i.test(raw)) {
        await ctx.setPrefix('+');
        return prefixChangedMessage(ctx, '+', true);
      }
      const p = prefixError(raw);
      if (!p) return 'Utilisation: ' + ctx.prefix + 'set prefix <nouveau prefix (1 a 5 caracteres, sans espace)>';
      await ctx.setPrefix(p);
      return prefixChangedMessage(ctx, p, false);
    }
    return 'Utilisation: ' + ctx.prefix + 'set prefix <nouveau prefix>';
  }, { usage: 'prefix <nouveau prefix>' });

  U('prefix-reset', 'Remet le prefix par defaut + (proprietaire du bot ou admin)', async ctx => {
    if (!canChangePrefix(ctx)) return prefixDenied(ctx);
    await ctx.setPrefix('+');
    return prefixChangedMessage(ctx, '+', true);
  }, { admin: true });

  U('say', 'Fait parler le bot dans le salon', async ctx => {
    if (!ctx.argString) return miss('say <texte>');
    await ctx.channel.send({ content: ctx.argString.slice(0, 2000), allowedMentions: { parse: [] } });
    return null;
  });

  U('embed', 'Envoie un embed: +embed Titre | Description', ctx => {
    if (!ctx.argString.includes('|')) return miss('embed <titre> | <description>');
    const idx = ctx.argString.indexOf('|');
    const title = ctx.argString.slice(0, idx).trim();
    const description = ctx.argString.slice(idx + 1).trim();
    if (!title || !description) return miss('embed <titre> | <description>');
    return { embed: { title, description, color: COLORS.purple } };
  });

  U('user-id', 'Affiche l ID d un utilisateur', async ctx => {
    const user = await resolveUser(ctx);
    return user ? user.id : 'Utilisateur introuvable.';
  });

  U('snowflake-time', 'Date de creation d un ID Discord (snowflake)', ctx => {
    const d = snowflakeToDate(ctx.args[0]);
    return d ? d.toISOString() : miss('snowflake-time <id Discord>');
  });

  U('timestamp', 'Formatte un timestamp Unix pour Discord', ctx => {
    const raw = ctx.args[0] ? Number(ctx.args[0]) : Math.floor(Date.now() / 1000);
    if (!Number.isFinite(raw)) return miss('timestamp [secondes unix]');
    return '<t:' + Math.floor(raw) + ':F>';
  });

  U('now', 'Date et heure actuelles (ISO)', () => new Date().toISOString());
  U('unixtime', 'Timestamp Unix actuel en secondes', () => String(Math.floor(Date.now() / 1000)));
  U('date', 'Date actuelle (AAAA-MM-JJ)', () => new Date().toISOString().slice(0, 10));
  U('time', 'Heure actuelle (HH:MM:SS UTC)', () => new Date().toISOString().slice(11, 19));
  U('utc-time', 'Date et heure UTC lisibles', () => new Date().toUTCString());
  U('paris-time', 'Date et heure a Paris', () => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full', timeStyle: 'long' }).format(new Date()));

  U('bot-perms', 'Permissions du bot dans ce salon', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const me = ctx.guild.members.me;
    if (!me) return 'Membre du bot introuvable.';
    const perms = ctx.channel.permissionsFor(me);
    return 'Permissions du bot ici: ' + permList(perms);
  });

  U('user-perms', 'Permissions d un utilisateur dans ce salon', async ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const member = ctx.args.length ? await resolveMember(ctx.message, ctx.args[0]) : ctx.member;
    if (!member) return 'Membre introuvable.';
    const perms = ctx.channel.permissionsFor(member);
    return 'Permissions de ' + member.user.username + ' ici: ' + permList(perms);
  });

  U('invite', 'Lien pour inviter le bot sur un serveur', ctx => {
    const id = ctx.client.user ? ctx.client.user.id : 'CLIENT_ID';
    return 'https://discord.com/api/oauth2/authorize?client_id=' + id + '&permissions=8&scope=bot%20applications.commands';
  });

  U('guild-owner', 'Affiche le proprietaire du serveur', async ctx => {
    if (!ctx.guild) return needGuild(ctx);
    try {
      const owner = await ctx.guild.fetchOwner();
      return 'Proprietaire: ' + owner.user.tag + ' (' + owner.id + ')';
    } catch {
      return 'Proprietaire: <@' + ctx.guild.ownerId + '>';
    }
  });

  U('guild-created', 'Date de creation du serveur', ctx => ctx.guild ? new Date(ctx.guild.createdTimestamp).toISOString() : needGuild(ctx));

  U('user-created', 'Date de creation du compte utilisateur', async ctx => {
    const user = await resolveUser(ctx);
    return user ? new Date(user.createdTimestamp).toISOString() : 'Utilisateur introuvable.';
  });

  U('boost-count', 'Nombre de boosts du serveur', ctx => ctx.guild ? String(ctx.guild.premiumSubscriptionCount || 0) : needGuild(ctx));
  U('boost-level', 'Niveau de boost du serveur', ctx => ctx.guild ? String(ctx.guild.premiumTier) : needGuild(ctx));
  U('guild-features', 'Fonctionnalites du serveur', ctx => ctx.guild ? ((ctx.guild.features && ctx.guild.features.length) ? ctx.guild.features.join(', ') : 'Aucune') : needGuild(ctx));

  U('channel-topic', 'Sujet du salon', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return 'Salon introuvable.';
    return ch.topic || 'Aucun sujet.';
  });

  U('channel-slowmode', 'Mode lent du salon en secondes', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return 'Salon introuvable.';
    return 'Mode lent: ' + (ch.rateLimitPerUser || 0) + ' secondes.';
  });

  U('channel-nsfw', 'Indique si le salon est NSFW', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return 'Salon introuvable.';
    return ch.nsfw ? 'Oui, salon NSFW.' : 'Non, salon classique.';
  });

  U('channel-type', 'Type du salon', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return 'Salon introuvable.';
    return String(ch.type);
  });

  U('channel-category', 'Categorie du salon', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const ch = resolveChannel(ctx, ctx.args[0]);
    if (!ch) return 'Salon introuvable.';
    return ch.parent ? ch.parent.name : 'Aucune categorie.';
  });

  U('role-color', 'Couleur hexadecimale d un role', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('role-color <nom du role>');
    return '#' + role.color.toString(16).padStart(6, '0');
  });

  U('role-members', 'Liste les membres ayant un role', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('role-members <nom du role>');
    const names = role.members.map(m => m.user.username).slice(0, 50);
    return 'Membres avec ' + role.name + ' (' + role.members.size + '): ' + (names.join(', ') || 'aucun');
  });

  U('role-position', 'Position hierarchique d un role', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('role-position <nom du role>');
    return 'Position de ' + role.name + ': ' + role.position;
  });

  U('highest-role', 'Role le plus haut d un membre', async ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const member = ctx.args.length ? await resolveMember(ctx.message, ctx.args[0]) : ctx.member;
    if (!member) return 'Membre introuvable.';
    const top = member.roles.highest;
    return 'Role le plus haut de ' + member.user.username + ': ' + (top ? top.name : 'Aucun');
  });

  U('emoji-info', 'Informations sur un emoji du serveur', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const raw = ctx.args[0];
    if (!raw) return miss('emoji-info <nom ou emoji>');
    let emoji = null;
    const idMatch = raw.match(/\d{17,20}/);
    if (idMatch) emoji = ctx.guild.emojis.cache.get(idMatch[0]) || null;
    if (!emoji) emoji = ctx.guild.emojis.cache.find(e => e.name === raw) || ctx.guild.emojis.cache.find(e => e.name === raw.replace(/:/g, ''));
    if (!emoji) return 'Emoji introuvable.';
    return 'Nom: ' + emoji.name + '\nID: ' + emoji.id + '\nAnime: ' + (emoji.animated ? 'Oui' : 'Non') + '\nURL: ' + emoji.url;
  });

  U('bot-avatar', 'Avatar du bot', ctx => {
    const url = ctx.client.user.displayAvatarURL({ size: 1024 });
    return { embed: { title: 'Avatar du bot', color: COLORS.info, image: url, description: url } };
  });

  U('bot-guilds', 'Nombre de serveurs ou le bot est present', ctx => String(ctx.client.guilds.cache.size));
  U('memory', 'Utilisation memoire du bot', () => {
    const m = process.memoryUsage();
    return 'RSS: ' + (m.rss / 1048576).toFixed(1) + ' MB | Heap: ' + (m.heapUsed / 1048576).toFixed(1) + ' / ' + (m.heapTotal / 1048576).toFixed(1) + ' MB';
  });
  U('node-version', 'Version de Node.js', () => process.version);
  U('djs-version', 'Version de discord.js installee', () => { try { return require('discord.js').version || 'Inconnue'; } catch { return 'discord.js non installe'; } });
  U('platform', 'Plateforme et architecture du bot', () => process.platform + ' / ' + process.arch);
  U('cpu-count', 'Nombre de coeurs CPU disponibles', () => String(os.cpus().length));
  U('server-age', 'Age du serveur', ctx => ctx.guild ? formatDuration(Date.now() - ctx.guild.createdTimestamp) : needGuild(ctx));
  U('account-age', 'Age du compte utilisateur', async ctx => {
    const user = await resolveUser(ctx);
    return user ? formatDuration(Date.now() - user.createdTimestamp) : 'Utilisateur introuvable.';
  });
  U('member-joined', 'Date d arrivee d un membre', async ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const member = await resolveMember(ctx.message, ctx.args[0]);
    if (!member) return 'Membre introuvable.';
    return member.joinedTimestamp ? new Date(member.joinedTimestamp).toISOString() : 'Inconnue.';
  });
  U('member-roles', 'Liste les roles d un membre', async ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const member = ctx.args.length ? await resolveMember(ctx.message, ctx.args[0]) : ctx.member;
    if (!member) return 'Membre introuvable.';
    const names = member.roles.cache.filter(r => r.id !== ctx.guild.id).sort((a, b) => b.position - a.position).map(r => r.name);
    return names.length ? names.join(', ') : 'Aucun role.';
  });

  U('format-duration', 'Convertit des secondes en jours/heures/minutes/secondes', ctx => {
    const n = Number(ctx.args[0]);
    if (!Number.isFinite(n) || n < 0) return miss('format-duration <secondes>');
    return formatDuration(n * 1000);
  });

  U('parse-duration', 'Convertit une duree (ex: 1h, 30m, 2d) en millisecondes', ctx => {
    const ms = parseTime(ctx.args[0]);
    return ms === null ? miss('parse-duration <ex: 1h, 30m, 2d>') : ms + ' ms';
  });

  U('hex-to-rgb', 'Convertit une couleur hex en RGB', ctx => {
    const rgb = hexToRgb(ctx.args[0]);
    return rgb ? 'rgb(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ')' : miss('hex-to-rgb <#ff00aa>');
  });

  U('rgb-to-hex', 'Convertit des valeurs RGB en hexadecimal', ctx => {
    const n = ctx.args.slice(0, 3).map(Number);
    if (n.length < 3 || n.some(v => !Number.isInteger(v) || v < 0 || v > 255)) return miss('rgb-to-hex <r> <g> <b>');
    return '#' + n.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  });

  U('message-link', 'Genere un lien vers un message', ctx => {
    if (!ctx.guild) return needGuild(ctx);
    const a = ctx.args[0], b = ctx.args[1];
    if (!a) return miss('message-link <id message> [id salon]');
    if (b) return 'https://discord.com/channels/' + ctx.guild.id + '/' + b + '/' + a;
    return 'https://discord.com/channels/' + ctx.guild.id + '/' + ctx.channel.id + '/' + a;
  });

  U('remind', 'Programme un rappel: +remind <duree> <texte>', ctx => {
    const ms = parseTime(ctx.args[0]);
    if (ms === null || ms < 1000) return miss('remind <duree ex 10m> <texte>');
    if (ms > 86400000) return 'Duree maximale: 24h.';
    const text = ctx.args.slice(1).join(' ');
    if (!text) return miss('remind <duree> <texte>');
    const author = ctx.author.id;
    const channel = ctx.channel;
    const timer = setTimeout(() => {
      channel.send({ content: 'Rappel pour <@' + author + '>: ' + text, allowedMentions: { users: [author] } }).catch(() => {});
    }, ms);
    if (timer.unref) timer.unref();
    return 'Rappel programme dans ' + formatDuration(ms) + '.';
  });

  U('timer', 'Lance un minuteur: +timer <duree>', ctx => {
    const ms = parseTime(ctx.args[0]);
    if (ms === null || ms < 1000) return miss('timer <duree ex 5m>');
    if (ms > 86400000) return 'Duree maximale: 24h.';
    const channel = ctx.channel;
    const author = ctx.author.id;
    const timer = setTimeout(() => {
      channel.send({ content: 'Minuteur termine pour <@' + author + '> !', allowedMentions: { users: [author] } }).catch(() => {});
    }, ms);
    if (timer.unref) timer.unref();
    return 'Minuteur lance pour ' + formatDuration(ms) + '.';
  });

  U('random-command', 'Choisit une commande aleatoire a decouvrir', ctx => {
    const all = ctx.commands.list();
    const cmd = all[Math.floor(Math.random() * all.length)];
    return ui.helpCommand(ctx, cmd);
  });

  U('invites', 'Liste les invitations du serveur', async ctx => {
    if (!ctx.guild) return needGuild(ctx);
    try {
      const invites = await ctx.guild.invites.fetch();
      if (!invites.size) return 'Aucune invitation active.';
      return invites.map(i => i.code + ' -> ' + (i.uses || 0) + ' utilisation(s)').slice(0, 50).join('\n');
    } catch {
      return 'Impossible de lire les invitations (permission Gestion du serveur requise).';
    }
  });

  U('config', 'Configure le bot sur ce serveur (logs, bienvenue, auto-rôle, préfixe)', async ctx => {
    if (!ctx.guild) return 'Cette commande doit etre utilisee dans un serveur.';
    if (!isAdminMember(ctx)) return 'Permission Administrateur requise.';
    const store = ctx.state && ctx.state.store;
    if (!store) return 'Configuration indisponible.';
    const missCfg = (u) => 'Utilisation: +' + u;
    const serverCfg = store.guild(ctx.guild.id);
    const cfg = serverCfg.config;
    const sub = String(ctx.args[0] || 'show').toLowerCase();

    if (sub === 'show' || sub === 'status' || sub === 'voir') {
      return { embed: configOverview(ctx, store, serverCfg) };
    }

    if (sub === 'logs') {
      const which = ctx.args[1];
      if (!which) return missCfg('config logs <#salon|off>');
      if (/^(off|none|non|disable|desactive|désactivé|0)$/i.test(which)) {
        cfg.logChannelId = null;
        await store.save();
        return 'Journal d\'événements désactivé sur ce serveur.';
      }
      const channel = findConfigChannel(ctx, which);
      if (!channel) return missCfg('config logs <#salon|off>');
      cfg.logChannelId = channel.id;
      await store.save();
      await sendGuildLog(store, ctx.guild, {
        color: 0x22C55E,
        title: emoji.folder + '  Journal d\'événements activé',
        description: '> Les actions de modération, les arrivées et les kickall seront consignés dans <#' + channel.id + '>.',
        fields: [{ name: emoji.rules + '  Configuré par', value: '<@' + ctx.author.id + '>', inline: true }],
      });
      return 'Journal d\'événements activé dans <#' + channel.id + '>.';
    }

    if (sub === 'welcome') {
      const which = ctx.args[1];
      if (!which) return missCfg('config welcome <#salon|off> [message]');
      if (/^(off|none|non|disable|desactive|désactivé|0)$/i.test(which)) {
        cfg.welcomeChannelId = null;
        await store.save();
        await sendGuildLog(store, ctx.guild, { color: 0x64748B, title: emoji.speech + '  Bienvenue désactivée', description: '> Les messages de bienvenue sont désactivés sur **' + ctx.guild.name + '**.' });
        return 'Message de bienvenue désactivé.';
      }
      const channel = findConfigChannel(ctx, which);
      if (!channel) return missCfg('config welcome <#salon|off> [message]');
      cfg.welcomeChannelId = channel.id;
      const custom = ctx.args.slice(2).join(' ').trim();
      if (custom) cfg.welcomeMessage = custom.slice(0, 500);
      await store.save();
      await sendGuildLog(store, ctx.guild, {
        color: 0x22C55E,
        title: emoji.speech + '  Bienvenue activée',
        description: '> Les nouveaux membres seront accueillis dans <#' + channel.id + '>.\n> **Message :** ' + (cfg.welcomeMessage || DEFAULT_WELCOME).slice(0, 300),
      });
      return 'Message de bienvenue activé dans <#' + channel.id + '>.' + (custom ? ' Message personnalisé enregistré.' : ' Message par défaut utilisé.');
    }

    if (sub === 'welcome-message' || sub === 'bienvenue-message') {
      const text = ctx.args.slice(1).join(' ').trim();
      if (!text) return missCfg('config welcome-message <texte avec {user} {server} {count}>');
      cfg.welcomeMessage = text.slice(0, 500);
      await store.save();
      return 'Message de bienvenue enregistré :\n> ' + cfg.welcomeMessage;
    }

    if (sub === 'autorole' || sub === 'auto-role') {
      const which = ctx.args[1];
      if (!which) return missCfg('config autorole <@rôle|off>');
      if (/^(off|none|non|disable|desactive|désactivé|0)$/i.test(which)) {
        cfg.autoRoleId = null;
        await store.save();
        await sendGuildLog(store, ctx.guild, { color: 0x64748B, title: emoji.rules + '  Auto-rôle désactivé', description: '> Aucun rôle automatique ne sera attribué aux nouveaux membres.' });
        return 'Auto-rôle désactivé.';
      }
      const role = resolveRole(ctx, which);
      if (!role || role.id === ctx.guild.id || role.name === '@everyone') return 'Rôle introuvable.';
      const me = ctx.guild.members.me;
      if (!me || !me.permissions.has('ManageRoles')) return 'Permission Gérer les rôles requise pour le bot.';
      if (role.position >= me.roles.highest.position) return 'Mon rôle est trop bas pour attribuer ce rôle.';
      if (role.managed) return 'Ce rôle est géré par une intégration et ne peut pas être attribué manuellement.';
      cfg.autoRoleId = role.id;
      await store.save();
      await sendGuildLog(store, ctx.guild, {
        color: 0x22C55E,
        title: emoji.rules + '  Auto-rôle activé',
        description: '> Les nouveaux membres recevront automatiquement <@&' + role.id + '>.',
      });
      return 'Auto-rôle activé : <@&' + role.id + '> sera attribué à chaque nouveau membre.';
    }

    if (sub === 'prefix' || sub === 'préfixe') {
      const p = ctx.args[1];
      if (!p || p.length > 5 || /\s/.test(p)) return missCfg('config prefix <nouveau préfixe (max 5 caractères)>');
      await ctx.setPrefix(p);
      await sendGuildLog(store, ctx.guild, { color: 0x22C55E, title: emoji.stats + '  Préfixe modifié', description: '> Nouveau préfixe global : `' + p + '`' });
      return 'Préfixe ' + (hostedOwnerId(ctx) ? 'de ce bot' : 'global') + ' changé en `' + p + '` (sauvegarde persistante).';
    }

    if (sub === 'reset' || sub === 'réinitialiser') {
      Object.assign(cfg, defaultConfig());
      await store.save();
      await sendGuildLog(store, ctx.guild, { color: 0xF59E0B, title: emoji.stats + '  Configuration réinitialisée', description: '> Logs, bienvenue et auto-rôle ont été remis à zéro. Permissions, anti-raid et lockurl conservés.' });
      return 'Configuration du serveur réinitialisée : logs, bienvenue et auto-rôle. Les permissions, l\'anti-raid et lockurl sont conservés.';
    }

    return missCfg('config <show|logs|welcome|welcome-message|autorole|prefix|reset>');
  }, { aliases: ['settings'], admin: true, usage: '[logs|welcome|welcome-message|autorole|prefix|reset]' });

  U('botstats', 'Statistiques completes du bot', ctx => {
    const m = process.memoryUsage();
    return {
      embed: {
        title: 'Statistiques du bot',
        color: COLORS.info,
        fields: [
          { name: 'Uptime', value: formatDuration(Date.now() - (ctx.state.startedAt || Date.now())), inline: true },
          { name: 'Commandes', value: String(ctx.commands.total), inline: true },
          { name: 'Serveurs', value: String(ctx.client.guilds.cache.size), inline: true },
          { name: 'Salons en cache', value: String(ctx.client.channels.cache.size), inline: true },
          { name: 'Utilisateurs (total serveurs)', value: String(ctx.client.guilds.cache.reduce((s, g) => s + (g.memberCount || 0), 0)), inline: true },
          { name: 'Memoire RSS', value: (m.rss / 1048576).toFixed(1) + ' MB', inline: true },
        ],
      },
    };
  });

  U('renew', 'Recrée le salon courant ou ciblé (clone + suppression)', async ctx => {
    if (!ctx.guild) return needGuild(ctx);
    if (!ctx.member || !ctx.member.permissions || !ctx.member.permissions.has('ManageChannels')) {
      return 'Permission Gérer les salons requise.';
    }
    const channel = resolveChannel(ctx, ctx.args[0]);
    if (!channel || typeof channel.clone !== 'function') return 'Salon introuvable ou non renouvelable.';
    const position = typeof channel.position === 'number' ? channel.position : null;
    let clone;
    try {
      clone = await channel.clone({ reason: 'Renew par ' + (ctx.author.tag || ctx.author.username || 'modérateur') });
    } catch (err) {
      return 'Impossible de recréer le salon : ' + (err && err.message ? err.message : err);
    }
    if (position !== null) {
      try { await clone.setPosition(position, { relative: false }); } catch (err) { /* position best-effort */ }
    }
    try {
      await channel.delete('Renew par ' + (ctx.author.tag || ctx.author.username || 'modérateur'));
    } catch (err) {
      try { await clone.delete('Rollback renew'); } catch (e) { /* ignore */ }
      return 'Impossible de supprimer l\'ancien salon : ' + (err && err.message ? err.message : err);
    }
    try {
      await clone.send({
        embeds: [{
          color: 0x22C55E,
          title: emoji.renew + '  Salon renouvelé',
          description: '> Ce salon a été recréé proprement avec les mêmes permissions, en conservant son nom et sa position.\n> Par **' + (ctx.author.username || 'modérateur') + '**.',
          timestamp: new Date().toISOString(),
        }],
        allowedMentions: { parse: [] },
      });
    } catch (err) { /* envoi best-effort */ }
    if (ctx.channel && channel.id !== ctx.channel.id) return 'Salon renouvelé : <#' + clone.id + '>';
    return null;
  }, { usage: '[#salon]', aliases: ['recreate-channel'] });
};

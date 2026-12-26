const { COLORS, parseTime, formatDuration, resolveMember, resolveChannel } = require('./_util');
const lockname = require('../lib/lockname');
const { emoji } = require('./_emojis');
const { AUTO_DELETE_MS } = require('../lib/autodelete');

const warnings = new Map();
const AUTO_DELETE_COMMANDS = new Set([
  'kick', 'ban', 'unban', 'softban', 'tempban', 'timeout', 'untimeout', 'tempmute',
  'warn', 'clearwarnings', 'delwarn',
  'clear', 'clear-user', 'clear-bots', 'clear-embeds', 'clear-text', 'clear-links', 'clear-invites', 'clear-mentions',
  'slowmode', 'lock', 'unlock', 'hide', 'unhide',
  'addrole', 'removerole', 'nick', 'nick-reset',
  'voicekick', 'voicemute', 'voiceunmute', 'voicedeafen', 'voiceundeafen',
  'verification', 'derank', 'lockname', 'unlockname',
]);

function warnKey(guildId, userId) { return guildId + ':' + userId; }

function hasPerm(ctx, perm) {
  return !!(ctx.member && ctx.member.permissions && typeof ctx.member.permissions.has === 'function' && ctx.member.permissions.has(perm));
}

function targetError(ctx, target) {
  if (!ctx.guild) return 'Commande serveur uniquement.';
  if (!target) return 'Membre introuvable.';
  if (target.id === ctx.author.id) return 'Tu ne peux pas te cibler toi-meme.';
  if (target.id === ctx.client.user.id) return 'Je ne peux pas me cibler moi-meme.';
  const me = ctx.guild.members.me;
  if (ctx.guild.ownerId !== ctx.author.id && ctx.member && ctx.member.roles && target.roles) {
    if (target.roles.highest.position >= ctx.member.roles.highest.position) return 'Cette cible a un role superieur ou egal au tien.';
  }
  if (me && target.roles && ctx.guild.ownerId !== ctx.client.user.id) {
    if (target.roles.highest.position >= me.roles.highest.position) return 'Mon role est trop bas pour agir sur ce membre.';
  }
  return null;
}

async function clearWhere(ctx, count, predicate) {
  const n = Math.min(100, Math.max(1, Math.floor(Number(count) || 50)));
  const fetched = await ctx.channel.messages.fetch({ limit: n });
  const targets = fetched.filter(predicate);
  if (!targets.size) return 'Aucun message correspondant a supprimer.';
  const deleted = await ctx.channel.bulkDelete(targets, true);
  return 'Messages supprimes: ' + deleted.size;
}

module.exports = (api) => {
  const M = (name, desc, fn, opts) => {
    const o = Object.assign({}, opts || {});
    if (AUTO_DELETE_COMMANDS.has(name) && !o.autoDeleteMs) o.autoDeleteMs = AUTO_DELETE_MS;
    return api.add(name, 'moderation', desc, fn, o);
  };
  const miss = (u) => 'Utilisation: +' + u;

  M('kick', 'Expulse un membre', async ctx => {
    if (!hasPerm(ctx, 'KickMembers')) return 'Permission Expulser des membres requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    const err = targetError(ctx, target); if (err) return err;
    if (!target.kickable) return 'Je ne peux pas expulser ce membre (position ou permissions).';
    const reason = ctx.args.slice(1).join(' ') || 'Aucune raison';
    await target.kick(reason);
    return target.user.username + ' a ete expulse. Raison: ' + reason;
  });

  M('kickall', 'Expulse tout le serveur sauf la whitelist (propriétaire du serveur uniquement)', async ctx => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    if (ctx.guild.ownerId !== ctx.author.id) return 'Seul le propriétaire du serveur peut lancer un kickall.';
    const manager = ctx.state && ctx.state.kickall;
    if (!manager) return 'Service kickall indisponible.';
    return manager.createPanel(ctx);
  }, { usage: '[raison]' });

  M('ban', 'Bannit un membre ou un ID', async ctx => {
    if (!hasPerm(ctx, 'BanMembers')) return 'Permission Bannir des membres requise.';
    const reason = ctx.args.slice(1).join(' ') || 'Aucune raison';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (target) {
      const err = targetError(ctx, target); if (err) return err;
      if (!target.bannable) return 'Je ne peux pas bannir ce membre.';
      await target.ban({ reason });
      return target.user.username + ' a ete banni. Raison: ' + reason;
    }
    const id = (String(ctx.args[0] || '').match(/\d{17,20}/) || [null])[0];
    if (!id) return miss('ban <membre ou ID> [raison]');
    await ctx.guild.members.ban(id, { reason });
    return 'ID ' + id + ' banni. Raison: ' + reason;
  });

  M('unban', 'Debannit un utilisateur par son ID', async ctx => {
    if (!hasPerm(ctx, 'BanMembers')) return 'Permission Bannir des membres requise.';
    const id = (String(ctx.args[0] || '').match(/\d{17,20}/) || [null])[0];
    if (!id) return miss('unban <ID utilisateur>');
    try { await ctx.guild.bans.fetch(id); } catch { return 'Cet utilisateur n est pas banni.'; }
    await ctx.guild.bans.remove(id, ctx.args.slice(1).join(' ') || 'Unban');
    return 'ID ' + id + ' debanni.';
  });

  M('softban', 'Bannit puis debannit pour supprimer les messages du membre', async ctx => {
    if (!hasPerm(ctx, 'BanMembers')) return 'Permission Bannir des membres requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    const err = targetError(ctx, target); if (err) return err;
    if (!target.bannable) return 'Je ne peux pas softban ce membre.';
    const reason = ctx.args.slice(1).join(' ') || 'Softban';
    await target.ban({ reason, deleteMessageSeconds: 604800 });
    await ctx.guild.bans.remove(target.id, 'Softban');
    return target.user.username + ' softban (messages supprimes).';
  });

  M('tempban', 'Bannit temporairement: +tempban <membre> <duree> [raison]', async ctx => {
    if (!hasPerm(ctx, 'BanMembers')) return 'Permission Bannir des membres requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    const err = targetError(ctx, target); if (err) return err;
    const ms = parseTime(ctx.args[1]);
    if (ms === null || ms < 1000) return miss('tempban <membre> <duree ex 1h> [raison]');
    if (ms > 30 * 86400000) return 'Duree maximale: 30 jours.';
    const reason = ctx.args.slice(2).join(' ') || 'Tempban';
    await target.ban({ reason });
    const guild = ctx.guild, id = target.id;
    const t = setTimeout(() => { guild.bans.remove(id, 'Tempban expire').catch(() => {}); }, ms);
    if (t.unref) t.unref();
    return target.user.username + ' banni pour ' + formatDuration(ms) + '.';
  });

  M('timeout', 'Mute un membre (timeout): +timeout <membre> <duree> [raison]', async ctx => {
    if (!hasPerm(ctx, 'ModerateMembers')) return 'Permission Moderation des membres requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    const err = targetError(ctx, target); if (err) return err;
    const ms = parseTime(ctx.args[1]);
    if (ms === null || ms < 1000) return miss('timeout <membre> <duree ex 10m> [raison]');
    if (ms > 28 * 86400000) return 'Duree maximale: 28 jours.';
    await target.timeout(ms, ctx.args.slice(2).join(' ') || 'Timeout');
    return target.user.username + ' en timeout pour ' + formatDuration(ms) + '.';
  });

  M('untimeout', 'Retire le timeout d un membre', async ctx => {
    if (!hasPerm(ctx, 'ModerateMembers')) return 'Permission Moderation des membres requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    const err = targetError(ctx, target); if (err) return err;
    await target.timeout(null);
    return 'Timeout retire pour ' + target.user.username + '.';
  });

  M('tempmute', 'Alias de timeout avec duree', async ctx => {
    if (!hasPerm(ctx, 'ModerateMembers')) return 'Permission Moderation des membres requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    const err = targetError(ctx, target); if (err) return err;
    const ms = parseTime(ctx.args[1]);
    if (ms === null || ms < 1000) return miss('tempmute <membre> <duree> [raison]');
    if (ms > 28 * 86400000) return 'Duree maximale: 28 jours.';
    await target.timeout(ms, ctx.args.slice(2).join(' ') || 'Tempmute');
    return target.user.username + ' mute pour ' + formatDuration(ms) + '.';
  });

  M('warn', 'Avertit un membre', async ctx => {
    if (!hasPerm(ctx, 'ModerateMembers')) return 'Permission Moderation des membres requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    const err = targetError(ctx, target); if (err) return err;
    const reason = ctx.args.slice(1).join(' ') || 'Aucune raison';
    const key = warnKey(ctx.guild.id, target.id);
    const list = warnings.get(key) || [];
    list.push({ reason, by: ctx.author.id, at: Date.now() });
    warnings.set(key, list);
    return target.user.username + ' averti (' + list.length + ' avertissement(s)). Raison: ' + reason;
  });

  M('warnings', 'Liste les avertissements d un membre', async ctx => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('warnings <membre>');
    const list = warnings.get(warnKey(ctx.guild.id, target.id)) || [];
    if (!list.length) return 'Aucun avertissement pour ' + target.user.username + '.';
    return 'Avertissements de ' + target.user.username + ':\n' + list.map((w, i) => (i + 1) + '. ' + w.reason + ' (par ' + w.by + ')').join('\n');
  });

  M('clearwarnings', 'Efface tous les avertissements d un membre', async ctx => {
    if (!hasPerm(ctx, 'ModerateMembers')) return 'Permission Moderation des membres requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('clearwarnings <membre>');
    const key = warnKey(ctx.guild.id, target.id);
    const n = (warnings.get(key) || []).length;
    warnings.delete(key);
    return n + ' avertissement(s) efface(s) pour ' + target.user.username + '.';
  });

  M('delwarn', 'Supprime un avertissement par son numero', async ctx => {
    if (!hasPerm(ctx, 'ModerateMembers')) return 'Permission Moderation des membres requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('delwarn <membre> <numero>');
    const idx = Number(ctx.args[1]);
    const key = warnKey(ctx.guild.id, target.id);
    const list = warnings.get(key) || [];
    if (!Number.isInteger(idx) || idx < 1 || idx > list.length) return 'Numero d avertissement invalide.';
    const [removed] = list.splice(idx - 1, 1);
    if (list.length) warnings.set(key, list); else warnings.delete(key);
    return 'Avertissement supprime: ' + removed.reason;
  });

  M('clear', 'Efface les N derniers messages du salon (1-100)', async ctx => {
    if (!hasPerm(ctx, 'ManageMessages')) return 'Permission Gerer les messages requise.';
    const n = Math.floor(Number(ctx.args[0]));
    if (!Number.isFinite(n) || n < 1 || n > 100) return miss('clear <1-100>');
    const deleted = await ctx.channel.bulkDelete(n, true);
    return 'Messages supprimes: ' + deleted.size;
  }, { usage: '<1-100>' });

  M('clear-user', 'Supprime les N derniers messages d un membre', async ctx => {
    if (!hasPerm(ctx, 'ManageMessages')) return 'Permission Gerer les messages requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('clear-user <membre> [nombre 1-100]');
    return clearWhere(ctx, ctx.args[1] || 50, m => m.author.id === target.id);
  });

  M('clear-bots', 'Supprime les messages des bots', async ctx => {
    if (!hasPerm(ctx, 'ManageMessages')) return 'Permission Gerer les messages requise.';
    return clearWhere(ctx, ctx.args[0] || 50, m => m.author.bot);
  });

  M('clear-embeds', 'Supprime les messages contenant un embed', async ctx => {
    if (!hasPerm(ctx, 'ManageMessages')) return 'Permission Gerer les messages requise.';
    return clearWhere(ctx, ctx.args[0] || 50, m => m.embeds && m.embeds.length > 0);
  });

  M('clear-text', 'Supprime les messages contenant un texte: +clear-text <texte> [nombre]', async ctx => {
    if (!hasPerm(ctx, 'ManageMessages')) return 'Permission Gerer les messages requise.';
    const needle = (ctx.args[0] || '').toLowerCase();
    if (!needle) return miss('clear-text <texte> [nombre]');
    return clearWhere(ctx, ctx.args[1] || 50, m => (m.content || '').toLowerCase().includes(needle));
  });

  M('clear-links', 'Supprime les messages contenant un lien', async ctx => {
    if (!hasPerm(ctx, 'ManageMessages')) return 'Permission Gerer les messages requise.';
    return clearWhere(ctx, ctx.args[0] || 50, m => /https?:\/\//i.test(m.content || ''));
  });

  M('clear-invites', 'Supprime les messages contenant une invitation Discord', async ctx => {
    if (!hasPerm(ctx, 'ManageMessages')) return 'Permission Gerer les messages requise.';
    return clearWhere(ctx, ctx.args[0] || 50, m => /(discord\.gg|discord\.com\/invite)\//i.test(m.content || ''));
  });

  M('clear-mentions', 'Supprime les messages contenant des mentions', async ctx => {
    if (!hasPerm(ctx, 'ManageMessages')) return 'Permission Gerer les messages requise.';
    return clearWhere(ctx, ctx.args[0] || 50, m => {
      if (!m.mentions) return false;
      if (m.mentions.everyone) return true;
      return !!((m.mentions.users && m.mentions.users.size) || (m.mentions.roles && m.mentions.roles.size));
    });
  });

  M('slowmode', 'Regle le mode lent du salon en secondes', async ctx => {
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const sec = Math.floor(Number(ctx.args[0]));
    if (!Number.isFinite(sec) || sec < 0 || sec > 21600) return miss('slowmode <secondes 0-21600>');
    await ctx.channel.setRateLimitPerUser(sec, 'Slowmode');
    return sec === 0 ? 'Mode lent desactive.' : 'Mode lent regle sur ' + sec + ' secondes.';
  });

  M('lock', 'Verrouille le salon', async ctx => {
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]) || ctx.channel;
    await ch.permissionOverwrites.edit(ctx.guild.roles.everyone, { SendMessages: false });
    return 'Salon verrouille: #' + ch.name;
  });

  M('unlock', 'Deverrouille le salon', async ctx => {
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]) || ctx.channel;
    await ch.permissionOverwrites.edit(ctx.guild.roles.everyone, { SendMessages: null });
    return 'Salon deverrouille: #' + ch.name;
  });

  M('hide', 'Cache le salon pour @everyone', async ctx => {
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]) || ctx.channel;
    await ch.permissionOverwrites.edit(ctx.guild.roles.everyone, { ViewChannel: false });
    return 'Salon masque: #' + ch.name;
  });

  M('unhide', 'Rend le salon visible pour @everyone', async ctx => {
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const ch = resolveChannel(ctx, ctx.args[0]) || ctx.channel;
    await ch.permissionOverwrites.edit(ctx.guild.roles.everyone, { ViewChannel: null });
    return 'Salon de nouveau visible: #' + ch.name;
  });

  M('nuke', 'Recree le salon a l identique', async ctx => {
    if (!hasPerm(ctx, 'ManageChannels')) return 'Permission Gerer les salons requise.';
    const old = ctx.channel;
    if (typeof old.clone !== 'function') return 'Ce type de salon ne peut pas etre recree.';
    const pos = old.position;
    const cloned = await old.clone();
    await cloned.setPosition(pos).catch(() => {});
    await old.delete('Nuke');
    await cloned.send({ content: 'Salon recree.' }).catch(() => {});
    return null;
  });

  M('addrole', 'Ajoute un role a un membre', async ctx => {
    if (!hasPerm(ctx, 'ManageRoles')) return 'Permission Gerer les roles requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('addrole <membre> <role>');
    const role = resolveRoleSafe(ctx, ctx.args.slice(1).join(' ')) || resolveRoleSafe(ctx, ctx.args[1]);
    if (!role) return 'Role introuvable.';
    const me = ctx.guild.members.me;
    if (me && role.position >= me.roles.highest.position) return 'Mon role est trop bas pour attribuer ce role.';
    if (role.position >= ctx.member.roles.highest.position && ctx.guild.ownerId !== ctx.author.id) return 'Ce role est au-dessus de ton role le plus haut.';
    await target.roles.add(role);
    return 'Role ' + role.name + ' ajoute a ' + target.user.username + '.';
  });

  M('removerole', 'Retire un role a un membre', async ctx => {
    if (!hasPerm(ctx, 'ManageRoles')) return 'Permission Gerer les roles requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('removerole <membre> <role>');
    const role = resolveRoleSafe(ctx, ctx.args.slice(1).join(' ')) || resolveRoleSafe(ctx, ctx.args[1]);
    if (!role) return 'Role introuvable.';
    if (!target.roles.cache.has(role.id)) return 'Ce membre n a pas ce role.';
    await target.roles.remove(role);
    return 'Role ' + role.name + ' retire a ' + target.user.username + '.';
  });

  M('nick', 'Change le surnom d un membre', async ctx => {
    if (!hasPerm(ctx, 'ManageNicknames')) return 'Permission Gerer les pseudos requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('nick <membre> <nouveau surnom>');
    const nick = ctx.args.slice(1).join(' ').slice(0, 32);
    if (!nick) return miss('nick <membre> <nouveau surnom>');
    await target.setNickname(nick);
    return 'Surnom change pour ' + target.user.username + '.';
  });

  M('nick-reset', 'Retire le surnom d un membre', async ctx => {
    if (!hasPerm(ctx, 'ManageNicknames')) return 'Permission Gerer les pseudos requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('nick-reset <membre>');
    await target.setNickname(null);
    return 'Surnom retire pour ' + target.user.username + '.';
  });

  M('announce', 'Envoie une annonce en embed', ctx => {
    if (!ctx.argString) return miss('announce <message>');
    return { embed: { title: 'Annonce', description: ctx.argString, color: COLORS.purple, footer: 'Par ' + ctx.author.username } };
  });

  M('dm', 'Envoie un message prive a un membre', async ctx => {
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('dm <membre> <message>');
    const text = ctx.args.slice(1).join(' ');
    if (!text) return miss('dm <membre> <message>');
    try {
      await target.send({ content: text.slice(0, 2000), allowedMentions: { parse: [] } });
      return 'Message prive envoye a ' + target.user.username + '.';
    } catch { return 'Impossible d envoyer un MP a ce membre (MP fermes).'; }
  });

  M('voicekick', 'Deconnecte un membre d un salon vocal', async ctx => {
    if (!hasPerm(ctx, 'MoveMembers')) return 'Permission Deplacer des membres requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('voicekick <membre>');
    if (!target.voice || !target.voice.channel) return 'Ce membre n est pas en vocal.';
    await target.voice.disconnect();
    return target.user.username + ' deconnecte du vocal.';
  });

  M('voicemute', 'Mute un membre en vocal', async ctx => {
    if (!hasPerm(ctx, 'MuteMembers')) return 'Permission Rendre muet requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('voicemute <membre>');
    if (!target.voice || !target.voice.channel) return 'Ce membre n est pas en vocal.';
    await target.voice.setMute(true);
    return target.user.username + ' rendu muet en vocal.';
  });

  M('voiceunmute', 'Retire le mute vocal d un membre', async ctx => {
    if (!hasPerm(ctx, 'MuteMembers')) return 'Permission Rendre muet requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('voiceunmute <membre>');
    if (!target.voice || !target.voice.channel) return 'Ce membre n est pas en vocal.';
    await target.voice.setMute(false);
    return target.user.username + ' n est plus muet en vocal.';
  });

  M('voicedeafen', 'Assourdit un membre en vocal', async ctx => {
    if (!hasPerm(ctx, 'DeafenMembers')) return 'Permission Assourdir des membres requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('voicedeafen <membre>');
    if (!target.voice || !target.voice.channel) return 'Ce membre n est pas en vocal.';
    await target.voice.setDeaf(true);
    return target.user.username + ' assourdi en vocal.';
  });

  M('voiceundeafen', 'Retire l assourdissement vocal d un membre', async ctx => {
    if (!hasPerm(ctx, 'DeafenMembers')) return 'Permission Assourdir des membres requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('voiceundeafen <membre>');
    if (!target.voice || !target.voice.channel) return 'Ce membre n est pas en vocal.';
    await target.voice.setDeaf(false);
    return target.user.username + ' n est plus assourdi.';
  });

  M('banlist', 'Liste les membres bannis du serveur', async ctx => {
    if (!hasPerm(ctx, 'BanMembers')) return 'Permission Bannir des membres requise.';
    const bans = await ctx.guild.bans.fetch();
    if (!bans.size) return 'Aucun membre banni.';
    return bans.map(b => b.user.tag + ' (' + b.user.id + ')' + (b.reason ? ': ' + b.reason : '')).slice(0, 50).join('\n');
  });

  M('is-banned', 'Verifie si un ID est banni', async ctx => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    const id = (String(ctx.args[0] || '').match(/\d{17,20}/) || [null])[0];
    if (!id) return miss('is-banned <ID utilisateur>');
    try { await ctx.guild.bans.fetch(id); return 'Oui, ' + id + ' est banni.'; } catch { return 'Non, ' + id + ' n est pas banni.'; }
  });

  M('verification', 'Regle le niveau de verification du serveur (0-4)', async ctx => {
    if (!hasPerm(ctx, 'ManageGuild')) return 'Permission Gerer le serveur requise.';
    const level = Number(ctx.args[0]);
    if (!Number.isInteger(level) || level < 0 || level > 4) return miss('verification <niveau 0-4>');
    await ctx.guild.setVerificationLevel(level);
    return 'Niveau de verification regle sur ' + level + '.';
  });

  M('derank', 'Retire tous les rôles d\'un membre', async ctx => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    if (!hasPerm(ctx, 'ManageRoles')) return 'Permission Gérer les rôles requise.';
    const member = await resolveMember(ctx.message, ctx.args[0]);
    if (!member) return miss('derank <membre>');
    const err = targetError(ctx, member);
    if (err) return err;
    if (member.id === ctx.guild.ownerId) return 'Impossible de derank le propriétaire du serveur.';
    const me = ctx.guild.members.me;
    if (me && member.roles.highest.position >= me.roles.highest.position) return 'Mon rôle est trop bas pour retirer les rôles de ce membre.';
    const targets = member.roles.cache.filter(r => r.id !== ctx.guild.id && !r.managed);
    if (!targets.size) return { embed: { color: 0xF59E0B, title: emoji.info + '  Aucun rôle à retirer', description: '> **' + member.user.username + '** n\'a aucun rôle retirable.' } };
    const removed = [];
    const failed = [];
    for (const role of targets.values()) {
      try {
        await member.roles.remove(role, 'Derank par ' + (ctx.author.tag || ctx.author.username));
        removed.push(role.name);
      } catch (e) {
        failed.push(role.name + ' (' + String(e && e.message || e).slice(0, 60) + ')');
      }
    }
    return {
      embed: {
        color: failed.length ? 0xF59E0B : 0xEF4444,
        title: emoji.derank + '  Derank — ' + member.user.username,
        description: '> **' + removed.length + '** rôle(s) retiré(s)' + (failed.length ? '  •  **' + failed.length + '** échec(s)' : '') + '.',
        fields: [
          { name: emoji.check + '  Retirés', value: removed.length ? removed.join(', ').slice(0, 1024) : 'Aucun', inline: false },
          ...(failed.length ? [{ name: emoji.warning + '  Échecs', value: failed.join(', ').slice(0, 1024), inline: false }] : []),
        ],
        footer: { text: 'Par ' + (ctx.author.username || 'inconnu') },
      },
    };
  }, { usage: '<membre>' });

  M('lockname', 'Verrouille le pseudo d\'un membre', async ctx => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    if (!hasPerm(ctx, 'ManageNicknames')) return 'Permission Gérer les pseudos requise.';
    const member = await resolveMember(ctx.message, ctx.args[0]);
    if (!member) return miss('lockname <membre> [pseudo]');
    const err = targetError(ctx, member);
    if (err) return err;
    if (member.id === ctx.guild.ownerId) return 'Impossible de verrouiller le pseudo du propriétaire du serveur.';
    const requested = ctx.args.slice(1).join(' ').trim();
    const res = await lockname.lockName(ctx, member, requested || undefined);
    if (!res.ok) return emoji.error + '  ' + res.error;
    return {
      embed: {
        color: 0x22C55E,
        title: emoji.lock + '  Pseudo verrouillé',
        description: '> Le pseudo de **' + member.user.username + '** est bloqué sur **' + res.value + '**.\n> Toute tentative de changement sera annulée automatiquement.',
      },
    };
  }, { usage: '<membre> [pseudo]' });

  M('unlockname', 'Débloque le pseudo d\'un membre', async ctx => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    if (!hasPerm(ctx, 'ManageNicknames')) return 'Permission Gérer les pseudos requise.';
    const member = await resolveMember(ctx.message, ctx.args[0]);
    if (!member) return miss('unlockname <membre>');
    const res = await lockname.unlockName(ctx, member);
    if (!res.ok) return emoji.error + '  ' + res.error;
    return {
      embed: {
        color: res.had ? 0x22C55E : 0xF59E0B,
        title: emoji.unlock + '  Pseudo débloqué',
        description: res.had ? '> **' + member.user.username + '** peut maintenant changer de pseudo librement.' : '> Aucun verrou de pseudo actif pour **' + member.user.username + '**.',
      },
    };
  }, { usage: '<membre>' });

  M('audit-log', 'Affiche les dernieres entrees du journal d audit', async ctx => {
    if (!hasPerm(ctx, 'ViewAuditLog')) return 'Permission Voir les logs d audit requise.';
    const n = Math.min(20, Math.max(1, Math.floor(Number(ctx.args[0]) || 5)));
    const logs = await ctx.guild.fetchAuditLogs({ limit: n });
    const entries = [...logs.entries.values()];
    if (!entries.length) return 'Aucune entree d audit.';
    return entries.map(e => '[' + e.action + '] ' + (e.executor ? e.executor.tag : 'inconnu') + ' -> cible ' + (e.targetId || 'n/a')).join('\n');
  });
};

function resolveRoleSafe(ctx, arg) {
  if (!ctx.guild || !arg) return null;
  const mentioned = ctx.message.mentions && ctx.message.mentions.roles ? ctx.message.mentions.roles.first() : null;
  if (mentioned) return mentioned;
  const id = (String(arg).match(/\d{17,20}/) || [null])[0];
  if (id) { const r = ctx.guild.roles.cache.get(id); if (r) return r; }
  const needle = String(arg).toLowerCase();
  return ctx.guild.roles.cache.find(r => r.name.toLowerCase() === needle)
    || ctx.guild.roles.cache.find(r => r.name.toLowerCase().includes(needle))
    || null;
}

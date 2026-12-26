const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
} = require('discord.js');
const permissions = require('./permissions');
const { emoji } = require('../commands/_emojis');
const { resolveTextChannel } = require('./server-config');

const TICKET_PREFIX = 'ticket:';
const MAX_SUBJECT = 180;
const MAX_TRANSCRIPT_MESSAGES = 200;
const CLOSE_DELETE_DELAY_MS = 2000;
const ID_RE = /^[0-9]{17,20}$/;

const SUPPORT_ALLOW = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.AttachFiles,
  PermissionFlagsBits.EmbedLinks,
];
const BOT_ALLOW = SUPPORT_ALLOW.concat([
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageMessages,
]);
const OWNER_ALLOW = SUPPORT_ALLOW;

function padNumber(n) {
  return String(Math.max(0, Math.floor(Number(n) || 0))).padStart(4, '0');
}
function cleanSubject(raw) {
  return String(raw == null ? '' : raw)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SUBJECT);
}
function defaultTicketConfig() {
  return { categoryId: null, logChannelId: null, supportRoles: [], counter: 0, open: {} };
}
function ensureTicketConfig(guildData) {
  if (!guildData.tickets || typeof guildData.tickets !== 'object') guildData.tickets = defaultTicketConfig();
  const cfg = guildData.tickets;
  if (!Array.isArray(cfg.supportRoles)) cfg.supportRoles = [];
  if (!cfg.open || typeof cfg.open !== 'object') cfg.open = {};
  if (!Number.isFinite(Number(cfg.counter))) cfg.counter = 0;
  cfg.counter = Math.max(0, Math.floor(Number(cfg.counter) || 0));
  return cfg;
}
function guildDataOf(state, guildId) {
  const store = state && state.store;
  if (!store || typeof store.guild !== 'function' || !guildId) return null;
  return store.guild(String(guildId));
}
async function saveState(state) {
  try {
    if (state && state.store && typeof state.store.save === 'function') await state.store.save();
    return true;
  } catch (err) {
    return false;
  }
}
function roleIdsOf(member) {
  const out = new Set();
  const roles = member && member.roles;
  if (!roles) return out;
  if (Array.isArray(roles)) {
    for (const role of roles) {
      if (typeof role === 'string' && ID_RE.test(role)) out.add(role);
      else if (role && role.id) out.add(String(role.id));
    }
    return out;
  }
  if (roles.cache) {
    if (typeof roles.cache.keys === 'function') {
      for (const id of roles.cache.keys()) out.add(String(id));
    } else if (typeof roles.cache.forEach === 'function') {
      roles.cache.forEach((role) => { if (role && role.id) out.add(String(role.id)); });
    }
  } else if (typeof roles.forEach === 'function') {
    roles.forEach((role) => { if (typeof role === 'string') out.add(role); else if (role && role.id) out.add(String(role.id)); });
  }
  return out;
}
function permissionHas(source, bit) {
  if (!source) return false;
  try {
    if (typeof source.has === 'function') return !!source.has(bit);
  } catch (err) { /* permissions indisponibles */ }
  return false;
}
function isTicketStaff(options) {
  const opts = options || {};
  const state = opts.state;
  const guild = opts.guild;
  const member = opts.member;
  const user = opts.user || (member && member.user) || null;
  const uid = String((user && user.id) || (member && member.id) || '');
  if (!uid) return false;
  if (guild && String(guild.ownerId || '') === uid) return true;
  if (permissions.isOwnerId(state, uid)) return true;
  const cfg = opts.cfg || null;
  if (cfg && Array.isArray(cfg.supportRoles) && cfg.supportRoles.length) {
    const roles = roleIdsOf(member);
    for (const roleId of cfg.supportRoles) if (roles.has(String(roleId))) return true;
  }
  const perms = [member && member.permissions, opts.memberPermissions];
  for (const source of perms) {
    if (!source) continue;
    for (const bit of ['Administrator', 'ManageChannels', 'ManageGuild', 'ModerateMembers', 'KickMembers', 'BanMembers', 'ManageMessages', 'ManageRoles']) {
      if (permissionHas(source, bit)) return true;
    }
  }
  return false;
}
function ticketByChannel(state, guildId, channelId) {
  const data = guildDataOf(state, guildId);
  if (!data) return null;
  const cfg = ensureTicketConfig(data);
  const record = cfg.open[String(channelId)];
  if (!record) return null;
  return { data, cfg, record };
}
async function botMemberOf(guild) {
  if (!guild || !guild.members) return null;
  if (guild.members.me) return guild.members.me;
  if (typeof guild.members.fetchMe === 'function') {
    try { return await guild.members.fetchMe(); } catch (err) { return null; }
  }
  return null;
}
async function channelExists(guild, channelId) {
  const id = String(channelId);
  const cache = guild && guild.channels && guild.channels.cache;
  if (cache && typeof cache.has === 'function' && cache.has(id)) return true;
  if (guild && guild.channels && typeof guild.channels.fetch === 'function') {
    try { return !!(await guild.channels.fetch(id)); } catch (err) { return false; }
  }
  return false;
}
async function resolveCategory(guild, cfg) {
  const channels = guild && guild.channels;
  if (!channels) return null;
  let category = null;
  if (cfg.categoryId) {
    if (channels.cache && typeof channels.cache.get === 'function') category = channels.cache.get(String(cfg.categoryId)) || null;
    if (!category && typeof channels.fetch === 'function') {
      category = await channels.fetch(String(cfg.categoryId)).catch(() => null);
    }
    if (category && Number(category.type) !== ChannelType.GuildCategory) category = null;
    if (!category) cfg.categoryId = null;
  }
  if (!category && channels.cache && typeof channels.cache.find === 'function') {
    category = channels.cache.find((c) => c && Number(c.type) === ChannelType.GuildCategory && /^tickets?$/i.test(String(c.name || '').trim())) || null;
  }
  if (!category && typeof channels.create === 'function') {
    category = await channels.create({ name: 'Tickets', type: ChannelType.GuildCategory, reason: 'Catégorie de tickets' });
  }
  if (category && category.id) cfg.categoryId = String(category.id);
  return category || null;
}
async function editOverwrite(channel, targetId, options, reason) {
  if (!channel || !channel.permissionOverwrites || typeof channel.permissionOverwrites.edit !== 'function') return false;
  try {
    await channel.permissionOverwrites.edit(String(targetId), options, { reason: reason || 'Tickets' });
    return true;
  } catch (err) {
    return false;
  }
}
function introEmbed(record, user) {
  return {
    color: 0x0EA5E9,
    title: emoji.vote + '  Ticket #' + padNumber(record.number),
    description: '> Bienvenue <@' + record.userId + '> !\n> Explique ta demande ici, un membre du staff va te répondre.\n> Sujet : **' + (record.subject || 'Aucun sujet précisé') + '**',
    fields: [
      { name: emoji.members + '  Ouvert par', value: '<@' + record.userId + '>', inline: true },
      { name: emoji.stats + '  Statut', value: 'En attente de prise en charge', inline: true },
    ],
    timestamp: record.createdAt,
    footer: { text: 'Ticket #' + padNumber(record.number) + ' • ' + ((user && user.username) || 'membre') },
  };
}
function ticketControls() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(TICKET_PREFIX + 'claim')
      .setLabel('Prendre en charge')
      .setEmoji(emoji.check)
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(TICKET_PREFIX + 'unclaim')
      .setLabel('Libérer')
      .setEmoji(emoji.unlock)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(TICKET_PREFIX + 'close')
      .setLabel('Fermer le ticket')
      .setEmoji(emoji.cross)
      .setStyle(ButtonStyle.Danger)
  );
}
async function openTicket(options) {
  const opts = options || {};
  const state = opts.state;
  const guild = opts.guild;
  const user = opts.user;
  const subject = cleanSubject(opts.subject);
  if (!state || !guild || !user || !ID_RE.test(String(user.id || ''))) {
    return { ok: false, error: 'Contexte serveur indisponible.' };
  }
  const data = guildDataOf(state, guild.id);
  if (!data) return { ok: false, error: 'Stockage des tickets indisponible.' };
  const cfg = ensureTicketConfig(data);
  const uid = String(user.id);
  for (const [channelId, rec] of Object.entries(cfg.open)) {
    if (!rec || String(rec.userId) !== uid) continue;
    if (await channelExists(guild, channelId)) {
      return { ok: false, error: 'Tu as déjà un ticket ouvert : <#' + channelId + '>.', channelId };
    }
    delete cfg.open[channelId];
    await saveState(state);
  }
  const me = await botMemberOf(guild);
  if (me && me.permissions) {
    const canManage = permissionHas(me.permissions, 'ManageChannels') || permissionHas(me.permissions, 'Administrator');
    if (!canManage) return { ok: false, error: "Je n'ai pas la permission **Gérer les salons** pour créer un ticket." };
  }
  let category;
  try {
    category = await resolveCategory(guild, cfg);
  } catch (err) {
    return { ok: false, error: 'Impossible de trouver ou créer la catégorie de tickets : ' + String(err && err.message ? err.message : err).slice(0, 180) };
  }
  if (!category || !category.id) {
    return { ok: false, error: 'Aucune catégorie de tickets configurée. Un administrateur peut faire `+ticket-config category <catégorie>`.' };
  }
  const maxOpenNumber = Object.values(cfg.open).reduce((max, rec) => Math.max(max, Number(rec && rec.number) || 0), 0);
  const number = Math.max(cfg.counter, maxOpenNumber) + 1;
  cfg.counter = number;
  const everyoneId = guild.roles && guild.roles.everyone && guild.roles.everyone.id ? guild.roles.everyone.id : guild.id;
  const overwrites = [{ id: String(everyoneId), deny: [PermissionFlagsBits.ViewChannel] }];
  if (me && me.id) overwrites.push({ id: String(me.id), allow: BOT_ALLOW });
  overwrites.push({ id: uid, allow: OWNER_ALLOW });
  for (const roleId of cfg.supportRoles) {
    const rid = String(roleId);
    if (!ID_RE.test(rid)) continue;
    if (guild.roles && guild.roles.cache && guild.roles.cache.size && typeof guild.roles.cache.has === 'function' && !guild.roles.cache.has(rid)) continue;
    if (!overwrites.some((entry) => entry.id === rid)) overwrites.push({ id: rid, allow: SUPPORT_ALLOW });
  }
  const channelName = ('ticket-' + padNumber(number)).slice(0, 100);
  const topic = ('Ticket #' + padNumber(number) + ' • ' + (user.tag || user.username || uid) + (subject ? ' • ' + subject : '')).slice(0, 1024);
  let channel;
  try {
    channel = await guild.channels.create({
      name: channelName,
      type: ChannelType.GuildText,
      parent: String(category.id),
      topic,
      permissionOverwrites: overwrites,
      reason: 'Ticket #' + padNumber(number) + ' par ' + (user.tag || user.username || uid),
    });
  } catch (err) {
    return { ok: false, error: 'Création du ticket impossible : ' + String(err && err.message ? err.message : err).slice(0, 200) };
  }
  const record = {
    channelId: String(channel.id),
    userId: uid,
    number,
    subject,
    createdAt: new Date().toISOString(),
    claimedBy: null,
    added: [],
  };
  cfg.open[record.channelId] = record;
  await saveState(state);
  try {
    if (channel && typeof channel.send === 'function') {
      await channel.send({
        content: '<@' + uid + '>',
        embeds: [introEmbed(record, user)],
        components: [ticketControls()],
        allowedMentions: { users: [uid] },
      });
    }
  } catch (err) { /* message d'accueil best-effort */ }
  return { ok: true, channel, record, category };
}
async function claimTicket(options) {
  const opts = options || {};
  const state = opts.state;
  const guild = opts.guild;
  const channel = opts.channel;
  const user = opts.user;
  if (!state || !guild || !channel || !user) return { ok: false, error: 'Contexte serveur indisponible.' };
  const found = ticketByChannel(state, guild.id, channel.id);
  if (!found) return { ok: false, error: "Ce salon n'est pas un ticket ouvert." };
  if (!isTicketStaff({ state, guild, user, member: opts.member, memberPermissions: opts.memberPermissions, cfg: found.cfg })) {
    return { ok: false, error: 'Seul le staff peut prendre en charge un ticket.' };
  }
  const uid = String(user.id);
  if (found.record.claimedBy) {
    if (String(found.record.claimedBy) === uid) return { ok: true, already: true, record: found.record };
    return { ok: false, error: 'Ce ticket est déjà pris en charge par <@' + found.record.claimedBy + '>.' };
  }
  found.record.claimedBy = uid;
  await saveState(state);
  return { ok: true, record: found.record };
}
async function unclaimTicket(options) {
  const opts = options || {};
  const state = opts.state;
  const guild = opts.guild;
  const channel = opts.channel;
  const user = opts.user;
  if (!state || !guild || !channel || !user) return { ok: false, error: 'Contexte serveur indisponible.' };
  const found = ticketByChannel(state, guild.id, channel.id);
  if (!found) return { ok: false, error: "Ce salon n'est pas un ticket ouvert." };
  if (!isTicketStaff({ state, guild, user, member: opts.member, memberPermissions: opts.memberPermissions, cfg: found.cfg })) {
    return { ok: false, error: 'Seul le staff peut libérer un ticket.' };
  }
  if (!found.record.claimedBy) return { ok: false, error: "Ce ticket n'est pas pris en charge." };
  const previous = found.record.claimedBy;
  found.record.claimedBy = null;
  await saveState(state);
  return { ok: true, record: found.record, previous };
}
async function buildTranscript(channel, record) {
  if (!channel || !channel.messages || typeof channel.messages.fetch !== 'function') return null;
  try {
    const fetched = await channel.messages.fetch({ limit: MAX_TRANSCRIPT_MESSAGES });
    const messages = typeof fetched.values === 'function' ? [...fetched.values()] : [];
    messages.sort((a, b) => (Number(a && a.createdTimestamp) || 0) - (Number(b && b.createdTimestamp) || 0));
    const lines = messages.map((message) => {
      const author = message && message.author ? (message.author.tag || message.author.username || message.author.id || 'inconnu') : 'inconnu';
      const stamp = new Date((message && message.createdTimestamp) || Date.now()).toISOString();
      const content = String((message && message.content) || '').replace(/\r?\n/g, ' | ');
      const attachments = message && message.attachments && typeof message.attachments.size === 'number' && message.attachments.size
        ? ' [pieces jointes: ' + [...message.attachments.values()].map((a) => a && a.name).filter(Boolean).join(', ') + ']'
        : '';
      const embeds = message && Array.isArray(message.embeds) && message.embeds.length ? ' [embed]' : '';
      return '[' + stamp + '] ' + author + ': ' + content + attachments + embeds;
    });
    const body = 'Ticket #' + padNumber(record.number) + ' — ' + (record.subject || 'Sans sujet') + '\n' + lines.join('\n') + '\n';
    return {
      count: messages.length,
      name: 'ticket-' + padNumber(record.number) + '.txt',
      buffer: Buffer.from(body, 'utf8'),
    };
  } catch (err) {
    return null;
  }
}
async function closeTicket(options) {
  const opts = options || {};
  const state = opts.state;
  const guild = opts.guild;
  const channel = opts.channel;
  const user = opts.user;
  if (!state || !guild || !channel || !user) return { ok: false, error: 'Contexte serveur indisponible.' };
  const found = ticketByChannel(state, guild.id, channel.id);
  if (!found) return { ok: false, error: "Ce salon n'est pas un ticket ouvert." };
  const uid = String(user.id);
  const owner = String(found.record.userId) === uid;
  const staff = isTicketStaff({ state, guild, user, member: opts.member, memberPermissions: opts.memberPermissions, cfg: found.cfg });
  if (!owner && !staff) return { ok: false, error: "Seul l'auteur du ticket ou le staff peut le fermer." };
  const reason = cleanSubject(opts.reason || '');
  const record = found.record;
  const guildCfg = found.data;
  delete found.cfg.open[record.channelId];
  await saveState(state);
  const logChannelId = found.cfg.logChannelId || (guildCfg.config && guildCfg.config.logChannelId) || null;
  let transcript = null;
  if (logChannelId) {
    const logChannel = await resolveTextChannel(guild, logChannelId);
    if (logChannel && typeof logChannel.send === 'function') {
      transcript = await buildTranscript(channel, record);
      const logEmbed = {
        color: 0x64748B,
        title: emoji.vote + '  Ticket #' + padNumber(record.number) + ' fermé',
        description: '> Ticket fermé par <@' + uid + '>.' + (reason ? '\n> Raison : **' + reason + '**' : ''),
        fields: [
          { name: emoji.members + '  Ouvert par', value: '<@' + record.userId + '>', inline: true },
          { name: emoji.check + '  Pris en charge par', value: record.claimedBy ? '<@' + record.claimedBy + '>' : 'Personne', inline: true },
          { name: emoji.speech + '  Messages archivés', value: transcript ? String(transcript.count) : 'Indisponible', inline: true },
          { name: emoji.clipboard + '  Sujet', value: record.subject || 'Aucun sujet précisé', inline: false },
        ],
        timestamp: new Date().toISOString(),
      };
      try {
        const payload = { embeds: [logEmbed], allowedMentions: { parse: [] } };
        if (transcript) payload.files = [{ attachment: transcript.buffer, name: transcript.name }];
        await logChannel.send(payload);
      } catch (err) { /* journal best-effort */ }
    }
  }
  const reasonText = 'Ticket fermé par ' + (user.tag || user.username || uid);
  if (typeof channel.setName === 'function') {
    try { await channel.setName(('ferme-' + padNumber(record.number)).slice(0, 100), reasonText); } catch (err) { /* renommage best-effort */ }
  }
  await editOverwrite(channel, record.userId, {
    SendMessages: false,
    SendMessagesInThreads: false,
    AddReactions: false,
    AttachFiles: false,
  }, reasonText);
  for (const addedId of Array.isArray(record.added) ? record.added : []) {
    await editOverwrite(channel, addedId, {
      ViewChannel: false,
      SendMessages: false,
      SendMessagesInThreads: false,
      AttachFiles: false,
    }, reasonText);
  }
  const closingEmbed = {
    color: 0x64748B,
    title: emoji.vote + '  Ticket #' + padNumber(record.number) + ' fermé',
    description: '> Ticket fermé par <@' + uid + '>.' + (reason ? '\n> Raison : **' + reason + '**' : '') + '\n> Le salon va être supprimé automatiquement.',
    fields: [
      { name: emoji.members + '  Ouvert par', value: '<@' + record.userId + '>', inline: true },
      { name: emoji.check + '  Pris en charge par', value: record.claimedBy ? '<@' + record.claimedBy + '>' : 'Personne', inline: true },
      { name: emoji.speech + '  Messages archivés', value: transcript ? String(transcript.count) : 'Journal non configuré', inline: true },
    ],
    timestamp: new Date().toISOString(),
  };
  const deleteDelayMs = opts.deleteDelayMs === undefined
    ? CLOSE_DELETE_DELAY_MS
    : Math.max(0, Number(opts.deleteDelayMs) || 0);
  if (typeof channel.delete === 'function') {
    const timer = setTimeout(() => {
      try {
        Promise.resolve(channel.delete('Ticket fermé par ' + (user.tag || user.username || uid))).catch(() => {});
      } catch (err) { /* salon deja supprime */ }
    }, deleteDelayMs);
    if (timer && typeof timer.unref === 'function') timer.unref();
  }
  return { ok: true, record, embed: closingEmbed, transcript };
}
async function addTicketMember(options) {
  const opts = options || {};
  const state = opts.state;
  const guild = opts.guild;
  const channel = opts.channel;
  const actor = opts.actor;
  if (!state || !guild || !channel || !actor) return { ok: false, error: 'Contexte serveur indisponible.' };
  const found = ticketByChannel(state, guild.id, channel.id);
  if (!found) return { ok: false, error: "Ce salon n'est pas un ticket ouvert." };
  const actorId = String(actor.id || '');
  const owner = String(found.record.userId) === actorId;
  const staff = isTicketStaff({ state, guild, user: actor, member: opts.member, memberPermissions: opts.memberPermissions, cfg: found.cfg });
  if (!owner && !staff) return { ok: false, error: "Seul l'auteur du ticket ou le staff peut ajouter un membre." };
  const targetId = String(opts.targetId || (opts.target && opts.target.id) || '');
  if (!ID_RE.test(targetId)) return { ok: false, error: 'Membre introuvable.' };
  if (targetId === String(found.record.userId)) return { ok: false, error: 'Ce membre est déjà le propriétaire du ticket.' };
  if (Array.isArray(found.record.added) && found.record.added.map(String).includes(targetId)) {
    return { ok: false, error: 'Ce membre est déjà ajouté au ticket.' };
  }
  const edited = await editOverwrite(channel, targetId, {
    ViewChannel: true,
    SendMessages: true,
    SendMessagesInThreads: true,
    ReadMessageHistory: true,
    AttachFiles: true,
    EmbedLinks: true,
  }, 'Membre ajouté au ticket par ' + (actor.tag || actor.username || actorId));
  if (!edited) return { ok: false, error: "Impossible de modifier les permissions de ce salon (permission Gérer les salons requise)." };
  if (!Array.isArray(found.record.added)) found.record.added = [];
  found.record.added.push(targetId);
  await saveState(state);
  return { ok: true, record: found.record, targetId };
}
async function removeTicketMember(options) {
  const opts = options || {};
  const state = opts.state;
  const guild = opts.guild;
  const channel = opts.channel;
  const actor = opts.actor;
  if (!state || !guild || !channel || !actor) return { ok: false, error: 'Contexte serveur indisponible.' };
  const found = ticketByChannel(state, guild.id, channel.id);
  if (!found) return { ok: false, error: "Ce salon n'est pas un ticket ouvert." };
  const actorId = String(actor.id || '');
  const owner = String(found.record.userId) === actorId;
  const staff = isTicketStaff({ state, guild, user: actor, member: opts.member, memberPermissions: opts.memberPermissions, cfg: found.cfg });
  if (!owner && !staff) return { ok: false, error: "Seul l'auteur du ticket ou le staff peut retirer un membre." };
  const targetId = String(opts.targetId || (opts.target && opts.target.id) || '');
  if (!ID_RE.test(targetId)) return { ok: false, error: 'Membre introuvable.' };
  if (targetId === String(found.record.userId)) return { ok: false, error: 'Impossible de retirer le propriétaire du ticket.' };
  const added = Array.isArray(found.record.added) ? found.record.added.map(String) : [];
  if (!added.includes(targetId)) return { ok: false, error: "Ce membre n'est pas ajouté au ticket." };
  await editOverwrite(channel, targetId, {
    ViewChannel: false,
    SendMessages: false,
    SendMessagesInThreads: false,
    AttachFiles: false,
  }, 'Membre retiré du ticket par ' + (actor.tag || actor.username || actorId));
  found.record.added = added.filter((id) => id !== targetId);
  await saveState(state);
  return { ok: true, record: found.record, targetId };
}
async function listTickets(options) {
  const opts = options || {};
  const state = opts.state;
  const guild = opts.guild;
  const user = opts.user;
  if (!state || !guild || !user) return { ok: false, error: 'Contexte serveur indisponible.', tickets: [], staff: false };
  const data = guildDataOf(state, guild.id);
  if (!data) return { ok: false, error: 'Stockage des tickets indisponible.', tickets: [], staff: false };
  const cfg = ensureTicketConfig(data);
  let changed = false;
  for (const [channelId, record] of Object.entries(cfg.open)) {
    if (!record || !(await channelExists(guild, channelId))) {
      delete cfg.open[channelId];
      changed = true;
    }
  }
  if (changed) await saveState(state);
  const staff = isTicketStaff({ state, guild, user, member: opts.member, memberPermissions: opts.memberPermissions, cfg });
  const uid = String(user.id);
  const tickets = Object.values(cfg.open)
    .filter((record) => staff || String(record.userId) === uid)
    .sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0));
  return { ok: true, tickets, staff };
}
async function handleChannelDelete(state, channel) {
  if (!state || !channel || !channel.guild) return false;
  const data = guildDataOf(state, channel.guild.id);
  if (!data) return false;
  const cfg = ensureTicketConfig(data);
  let changed = false;
  if (cfg.open[String(channel.id)]) {
    delete cfg.open[String(channel.id)];
    changed = true;
  }
  if (cfg.categoryId && String(cfg.categoryId) === String(channel.id)) {
    cfg.categoryId = null;
    changed = true;
  }
  if (changed) await saveState(state);
  return changed;
}
function buildPanel(guildData, customMessage) {
  const cfg = ensureTicketConfig(guildData);
  const message = cleanSubject(customMessage);
  const embed = {
    color: 0x0EA5E9,
    title: emoji.vote + '  Support — ouvrir un ticket',
    description: message || "> Besoin d'aide ? Clique sur le bouton ci-dessous pour ouvrir un salon privé avec l'équipe du serveur.\n> Un seul ticket ouvert à la fois par membre.",
    fields: [],
  };
  if (cfg.supportRoles && cfg.supportRoles.length) {
    embed.fields.push({
      name: emoji.members + '  Équipe support',
      value: cfg.supportRoles.slice(0, 25).map((id) => '<@&' + id + '>').join(', ').slice(0, 1024),
      inline: false,
    });
  }
  embed.fields.push({
    name: emoji.info + '  Fonctionnement',
    value: '> Clique sur **Ouvrir un ticket** : un salon privé est créé rien que pour toi.\n> Le staff peut prendre en charge, ajouter des membres et fermer le ticket.',
    inline: false,
  });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(TICKET_PREFIX + 'open')
      .setLabel('Ouvrir un ticket')
      .setEmoji(emoji.vote)
      .setStyle(ButtonStyle.Primary)
  );
  return { embed, components: [row] };
}
async function replyEphemeral(interaction, content) {
  try {
    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({ content, ephemeral: true, allowedMentions: { parse: [] } });
    } else if (typeof interaction.editReply === 'function') {
      await interaction.editReply({ content, embeds: [], components: [] });
    } else if (typeof interaction.followUp === 'function') {
      await interaction.followUp({ content, ephemeral: true, allowedMentions: { parse: [] } });
    }
  } catch (err) { /* interaction expirée */ }
}
async function deferEphemeral(interaction) {
  if (interaction.deferred || interaction.replied) return;
  try {
    if (typeof interaction.deferReply === 'function') await interaction.deferReply({ ephemeral: true });
  } catch (err) { /* defer impossible */ }
}
async function handleInteraction(client, interaction, state) {
  const customId = String((interaction && interaction.customId) || '');
  if (!customId.startsWith(TICKET_PREFIX)) return false;
  if (typeof interaction.isButton === 'function' && !interaction.isButton()) return true;
  const action = customId.slice(TICKET_PREFIX.length);
  const guild = interaction.guild;
  const user = interaction.user;
  if (!guild || !user) {
    await replyEphemeral(interaction, 'Commande serveur uniquement.');
    return true;
  }
  try {
    if (action === 'open') {
      await deferEphemeral(interaction);
      const res = await openTicket({ state, guild, user, member: interaction.member, subject: '' });
      if (!res.ok) {
        await replyEphemeral(interaction, emoji.error + '  ' + res.error);
        return true;
      }
      await replyEphemeral(interaction, emoji.check + '  Ton ticket est ouvert : <#' + res.channel.id + '>');
      return true;
    }
    const channel = interaction.channel;
    if (!channel) {
      await replyEphemeral(interaction, 'Salon du ticket introuvable.');
      return true;
    }
    if (action === 'claim' || action === 'unclaim') {
      await deferEphemeral(interaction);
      const opts = { state, guild, channel, user, member: interaction.member, memberPermissions: interaction.memberPermissions };
      const res = action === 'claim' ? await claimTicket(opts) : await unclaimTicket(opts);
      if (!res.ok) {
        await replyEphemeral(interaction, emoji.error + '  ' + res.error);
        return true;
      }
      if (action === 'claim' && res.already) {
        await replyEphemeral(interaction, 'Ce ticket est déjà pris en charge par toi.');
        return true;
      }
      const publicEmbed = action === 'claim'
        ? {
            color: 0x22C55E,
            title: emoji.check + '  Ticket pris en charge',
            description: '> <@' + user.id + '> prend en charge le ticket **#' + padNumber(res.record.number) + '**.',
            timestamp: new Date().toISOString(),
          }
        : {
            color: 0xF59E0B,
            title: emoji.unlock + '  Ticket libéré',
            description: '> <@' + user.id + '> libère le ticket **#' + padNumber(res.record.number) + '**.',
            timestamp: new Date().toISOString(),
          };
      if (typeof channel.send === 'function') await channel.send({ embeds: [publicEmbed], allowedMentions: { parse: [] } }).catch(() => {});
      await replyEphemeral(interaction, action === 'claim' ? 'Ticket pris en charge.' : 'Ticket libéré.');
      return true;
    }
    if (action === 'close') {
      await deferEphemeral(interaction);
      const res = await closeTicket({
        state,
        guild,
        channel,
        user,
        member: interaction.member,
        memberPermissions: interaction.memberPermissions,
        reason: '',
      });
      if (!res.ok) {
        await replyEphemeral(interaction, emoji.error + '  ' + res.error);
        return true;
      }
      if (typeof channel.send === 'function') await channel.send({ embeds: [res.embed], allowedMentions: { parse: [] } }).catch(() => {});
      await replyEphemeral(interaction, 'Ticket fermé.');
      return true;
    }
    await replyEphemeral(interaction, 'Action ticket inconnue.');
    return true;
  } catch (err) {
    await replyEphemeral(interaction, emoji.error + '  Erreur ticket : ' + String(err && err.message ? err.message : err).slice(0, 200));
    return true;
  }
}

module.exports = {
  TICKET_PREFIX,
  CLOSE_DELETE_DELAY_MS,
  MAX_SUBJECT,
  padNumber,
  cleanSubject,
  defaultTicketConfig,
  ensureTicketConfig,
  guildDataOf,
  isTicketStaff,
  roleIdsOf,
  openTicket,
  claimTicket,
  unclaimTicket,
  closeTicket,
  addTicketMember,
  removeTicketMember,
  listTickets,
  handleChannelDelete,
  buildPanel,
  handleInteraction,
};

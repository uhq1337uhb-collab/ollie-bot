const fs = require('fs');
const path = require('path');
const http = require('http');
const { Client, GatewayIntentBits, Partials, ActivityType } = require('discord.js');
const registry = require('./commands');
const ui = require('./commands/_ui');
const botconfigPanel = require('./lib/botconfig-panel');
const osintPanel = require('./commands/_osint_panel');
const lockname = require('./lib/lockname');
const { emoji } = require('./commands/_emojis');
const permissions = require('./lib/permissions');
const { HostedBots, normalizePrefix } = require('./lib/hosted');
const { GuildStore } = require('./lib/store');
const { AntiRaid } = require('./lib/antiraid');
const { VanityLock } = require('./lib/lockurl');
const { KickallManager } = require('./lib/kickall');
const { ensureApplicationEmojis } = require('./lib/emoji-sync');
const { runWithClientEmojis } = require('./lib/emoji-context');
const { sendGuildLog, handleMemberJoin } = require('./lib/server-config');
const botConfig = require('./lib/bot-config');
const whitelist = require('./lib/whitelist');
const tickets = require('./lib/tickets');
const { isAutoDeleteSuccess, scheduleMessageDelete } = require('./lib/autodelete');

function loadConfig() {
  const cfg = { token: '', prefix: '+', invite: '' };
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
    if (parsed && typeof parsed === 'object') {
      if (typeof parsed.token === 'string' && parsed.token !== 'TON_TOKEN_ICI') cfg.token = parsed.token;
      if (typeof parsed.prefix === 'string' && parsed.prefix) cfg.prefix = parsed.prefix;
      if (typeof parsed.invite === 'string' && parsed.invite) cfg.invite = parsed.invite;
      if (parsed.ownerId !== undefined && parsed.ownerId !== null) cfg.ownerId = String(parsed.ownerId);
      if (parsed.ownerIds !== undefined && parsed.ownerIds !== null) cfg.ownerIds = parsed.ownerIds;
    }
  } catch (err) {
    if (err && err.code !== 'ENOENT') console.error('config.json illisible, utilisation des variables d environnement.');
  }
  if (process.env.DISCORD_TOKEN) cfg.token = process.env.DISCORD_TOKEN;
  if (process.env.PREFIX) cfg.prefix = process.env.PREFIX;
  if (process.env.DISCORD_INVITE) cfg.invite = process.env.DISCORD_INVITE;
  return cfg;
}

const config = loadConfig();
// Proprietaire de l'application Discord (aska.ez) + operateur du serveur de test.
const DEFAULT_OWNER_ID = '1565432608454737991';
const EXTRA_OWNER_IDS = ['272410535524302848', '1405277231298908180'];
const OWNER_IDS = new Set();
function registerOwnerIds(raw) {
  if (raw === null || raw === undefined) return;
  const parts = Array.isArray(raw) ? raw : String(raw).split(/[,\s;]+/);
  for (const part of parts) {
    const id = String(part || '').trim().replace(/^<@!?/, '').replace(/>$/, '');
    if (/^\d{16,22}$/.test(id)) OWNER_IDS.add(id);
  }
}
registerOwnerIds(DEFAULT_OWNER_ID);
registerOwnerIds(EXTRA_OWNER_IDS);
registerOwnerIds(config.ownerId);
registerOwnerIds(config.ownerIds);
registerOwnerIds(process.env.OWNER_ID);
registerOwnerIds(process.env.OWNER_IDS);
const OWNER_ID = DEFAULT_OWNER_ID;
function isOwnerUser(userId) {
  return OWNER_IDS.has(String(userId || ''));
}

const state = {
  prefix: config.prefix || '+',
  invite: config.invite || '',
  ownerId: OWNER_ID,
  ownerIds: OWNER_IDS,
  startedAt: Date.now(),
  commands: registry,
  polls: new Map(),
  buyers: new Map(),
  hosted: null,
  store: null,
  antiraid: null,
  lockurl: null,
  kickall: null,
  activity: [],
  interactionLog: [],
  connection: { main: 'starting', lastReadyAt: null, reconnectCount: 0, loginFailures: 0, keepalive: [] },
  usage: { executed: 0, errors: 0, byCommand: new Map() },
};

function log(...args) {
  console.log('[' + new Date().toISOString() + ']', ...args);
}

function pushActivity(entry) {
  try {
    state.activity.unshift(Object.assign({ at: new Date().toISOString() }, entry));
    if (state.activity.length > 24) state.activity.length = 24;
  } catch (err) { /* activite best-effort */ }
}

function createClient() {
  return new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.DirectMessages,
    ],
    partials: [Partials.Channel],
  });
}

let masterClient = null;
const hosted = new HostedBots({
  ownerId: OWNER_ID,
  log: (...args) => log(...args),
  createClient: () => createClient(),
  attachClient: (client, entry) => attachClient(client, entry),
  getMasterClient: () => masterClient,
  syncEmojis: (client) => ensureApplicationEmojis(client, { log: (...args) => log(...args) }),
  dataFile: path.join(__dirname, 'data', 'buyers.json'),
  defaultPrefix: config.prefix || '+',
  guildId: process.env.BACKUP_GUILD_ID || '1585743754474692720',
});
state.hosted = hosted;
state.buyers = hosted.entries;

const store = new GuildStore({
  getMasterClient: () => masterClient,
  dataFile: path.join(__dirname, 'data', 'store.json'),
  guildId: process.env.BACKUP_GUILD_ID || '1585743754474692720',
  log: (...args) => log(...args),
});
state.store = store;

const antiraid = new AntiRaid({ store, ownerId: OWNER_ID, ownerIds: OWNER_IDS, log: (...args) => log(...args) });
state.antiraid = antiraid;

const vanityLock = new VanityLock({ store, log: (...args) => log(...args) });
state.lockurl = vanityLock;

const kickall = new KickallManager({ log: (...args) => log(...args) });
state.kickall = kickall;

const commandNames = [...registry.commands.keys()];

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array(b.length + 1);
  let curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const swap = prev;
    prev = curr;
    curr = swap;
  }
  return prev[b.length];
}

function closestCommand(name) {
  if (!name) return null;
  const starts = commandNames.find((n) => n.startsWith(name) || name.startsWith(n));
  if (starts && Math.abs(starts.length - name.length) <= 3) return starts;
  let best = null;
  let bestDistance = name.length <= 5 ? 2 : 3;
  for (const candidate of commandNames) {
    if (Math.abs(candidate.length - name.length) > bestDistance) continue;
    const distance = levenshtein(name, candidate);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  }
  return best;
}

function inviteCode() {
  const raw = String(state.invite || '').trim();
  if (!raw) return '';
  return raw.replace(/\/+$/, '').split('/').pop();
}

function defaultActivity() {
  const code = inviteCode();
  return code
    ? { name: 'discord.gg/' + code, type: ActivityType.Playing }
    : { name: registry.total + ' commandes', type: ActivityType.Playing };
}

function botConfigFor(client, override) {
  if (override) return botConfig.normalizeBotConfig(override);
  if (client && client.__hostedEntry) return botConfig.normalizeBotConfig(client.__hostedEntry.botConfig);
  if (store && store.data && store.data.bot) return botConfig.normalizeBotConfig(store.data.bot);
  return botConfig.defaultBotConfig();
}

function updatePresence(client, override) {
  if (!client || !client.user) return;
  try {
    const cfg = botConfigFor(client, override);
    const resolved = botConfig.resolvePresence(cfg, { defaultActivity: defaultActivity() });
    client.user.setPresence({ status: resolved.status, activities: resolved.activities });
    if (!client.__hostedFor) log('Presence: ' + resolved.status + ' — ' + (resolved.activities[0] ? resolved.activities[0].name : 'aucune activite'));
  } catch (err) {
    console.error('[PRESENCE] ' + err.message);
  }
}

function effectivePrefixFor(client) {
  const entry = client && client.__hostedEntry ? client.__hostedEntry : null;
  if (entry) {
    const own = normalizePrefix(entry.prefix, null);
    if (own) return own;
  }
  return state.prefix;
}
function ctxForMessage(client, message, command) {
  const ctx = {
    client,
    message,
    guild: message.guild,
    channel: message.channel,
    author: message.author,
    member: message.member,
    args: [],
    argString: '',
    prefix: effectivePrefixFor(client),
    state,
    commands: registry,
    setPrefix: async (p) => {
      const clean = normalizePrefix(p, null);
      if (!clean) throw new Error('Préfixe invalide : 1 à 5 caractères, sans espace.');
      const ownEntry = client && client.__hostedEntry ? client.__hostedEntry : null;
      if (ownEntry) {
        ownEntry.prefix = clean;
        ctx.prefix = clean;
        try {
          if (state.hosted && typeof state.hosted.persist === 'function') await state.hosted.persist();
        } catch (err) {
          console.error('[PREFIX] sauvegarde du bot hébergé impossible: ' + (err && err.message ? err.message : err));
        }
        return clean;
      }
      state.prefix = clean;
      ctx.prefix = clean;
      try {
        if (state.store) await state.store.setPrefix(state.prefix);
      } catch (err) {
        console.error('[PREFIX] sauvegarde impossible: ' + (err && err.message ? err.message : err));
      }
      updatePresence(masterClient);
      for (const entry of hosted.entries.values()) if (entry.client) updatePresence(entry.client);
      return state.prefix;
    },
    reply: async (r) => {
      if (r === null || r === undefined) return null;
      const payload = ui.renderResult(ctx, command || null, r);
      if (!payload) return null;
      return message.reply({ ...payload, allowedMentions: { parse: [] } });
    },
  };
  return ctx;
}

function ctxForInteraction(client, interaction) {
  return {
    client,
    author: interaction.user,
    member: interaction.member,
    guild: interaction.guild,
    channel: interaction.channel,
    args: [],
    argString: '',
    prefix: effectivePrefixFor(client),
    state,
    commands: registry,
  };
}

function gateCommand(ctx, command, isHosted) {
  if (!command) return null;
  if (command.category === 'owner') {
    if (!isOwnerUser(ctx.author.id)) return ui.deniedPayload(ctx, 'owner');
  }
  if (command.category === 'buyer') {
    const hostedFor = ctx.client && ctx.client.__hostedFor ? String(ctx.client.__hostedFor) : null;
    const allowed = isOwnerUser(ctx.author.id) || (!!hostedFor && hostedFor === String(ctx.author.id)) || state.buyers.has(String(ctx.author.id));
    if (!allowed) return ui.deniedPayload(ctx, 'buyer');
  }
  return null;
}

async function sendPayload(message, payload) {
  const options = { ...payload, allowedMentions: { parse: [] } };
  try {
    return await message.reply(options);
  } catch (replyErr) {
    if (message.channel && typeof message.channel.send === 'function') {
      return await message.channel.send(options);
    }
    throw replyErr;
  }
}

function waitForClientEmojis(client) {
  const ready = client && client.__emojiReady;
  if (!ready || typeof ready.then !== 'function') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 25000);
    if (timer.unref) timer.unref();
    Promise.resolve(ready).catch(() => null).then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function describeCommandResult(result) {
  let text = '';
  if (typeof result === 'string') text = result;
  else if (result && typeof result === 'object') {
    if (typeof result.content === 'string') text = result.content;
    else if (result.embed) text = result.embed.title || result.embed.description || '';
    else if (Array.isArray(result.embeds) && result.embeds[0]) {
      const e = result.embeds[0];
      text = (typeof e.toJSON === 'function' ? (e.toJSON().title || e.toJSON().description) : (e.title || e.description)) || '';
    }
  }
  text = String(text || '').replace(/<a?:[^:>]+:\d+>/g, '').replace(/\s+/g, ' ').trim();
  return text.length > 600 ? text.slice(0, 599) + '…' : text;
}

/* Journal d'événements (+config logs) : actions de modération, rôles et anti-raid. */
function logGuildCommand(message, command, result) {
  if (!store || !message.guild) return;
  const summary = describeCommandResult(result);
  const fields = [
    { name: emoji.clipboard + '  Commande', value: '`' + effectivePrefixFor(message.client) + command.name + '`', inline: true },
    { name: emoji.members + '  Auteur', value: '<@' + message.author.id + '>', inline: true },
    { name: emoji.folder + '  Salon', value: message.channel ? '<#' + message.channel.id + '>' : '—', inline: true },
  ];
  if (summary) fields.push({ name: emoji.info + '  Résultat', value: summary.slice(0, 1024), inline: false });
  sendGuildLog(store, message.guild, {
    color: command.category === 'moderation' ? 0xEF4444 : 0x7C5CFF,
    title: emoji.moderation + '  +' + command.name,
    description: '> <@' + message.author.id + '> a utilisé `' + effectivePrefixFor(message.client) + command.name + '`' + (message.channel ? ' dans <#' + message.channel.id + '>' : '') + '.',
    fields,
  }).catch(() => {});
}

async function notifyExpiredBuyer(bot) {
  try {
    if (!masterClient || !masterClient.isReady || !masterClient.isReady()) return;
    const user = await masterClient.users.fetch(bot.userId).catch(() => null);
    if (!user) return;
    await user.send({ content: 'Ton bot hébergé **' + (bot.botTag || bot.botName || 'Bot') + '** a expiré et a été arrêté. Contacte le propriétaire pour le renouveler avec la durée de ton choix.' });
  } catch (err) { /* MP fermes */ }
}

let expiryWatcher = null;
function startExpiryWatcher() {
  if (expiryWatcher) return;
  const tick = async () => {
    try {
      const expired = await hosted.expireDue();
      for (const bot of expired) {
        log('[HOSTED] abonnement expiré, bot arrêté : ' + bot.userId + ' (' + (bot.botTag || bot.botName || bot.botId || 'bot') + ')');
        notifyExpiredBuyer(bot).catch(() => {});
      }
    } catch (err) {
      log('[HOSTED] verification des expirations impossible: ' + (err && err.message ? err.message : err));
    }
  };
  expiryWatcher = setInterval(tick, 30000);
  if (expiryWatcher.unref) expiryWatcher.unref();
  tick();
}

async function handleMessage(client, message, hostedEntry) {
  if (!message || !message.author || message.author.bot) return;
  const content = String(message.content || '').trim();
  const prefix = effectivePrefixFor(client);
  const label = hostedEntry ? 'bot:' + hostedEntry.userId : 'main';
  const botUser = client.user;

  if (!content.startsWith(prefix)) {
    const mentions = message.mentions;
    const mentioned = !!(botUser && mentions && mentions.users && typeof mentions.users.has === 'function' && mentions.users.has(botUser.id));
    const replied = !!(botUser && mentions && mentions.repliedUser && String(mentions.repliedUser.id) === String(botUser.id));
    if (mentioned || replied) {
      const ctx = ctxForMessage(client, message, null);
      try {
        await sendPayload(message, ui.pingPrefixPayload(ctx));
        pushActivity({ kind: 'prefix', name: 'prefix', user: message.author.username, guild: message.guild ? message.guild.name : 'DM', ok: true, bot: label });
      } catch (err) {
        console.error('[PING] ' + (err && err.message ? err.message : err));
      }
    }
    return;
  }

  const raw = content.slice(prefix.length).trim();
  if (!raw) return;
  const args = raw.split(/\s+/);
  const name = args.shift().toLowerCase();
  const command = registry.commands.get(name) || registry.commands.get(registry.aliases.get(name));
  const ctx = ctxForMessage(client, message, command || null);
  ctx.args = args;
  ctx.argString = args.join(' ');
  if (!command) {
    log('[INCONNU] (' + label + ') ' + prefix + name + ' par ' + message.author.username);
    pushActivity({ kind: 'unknown', name: name, user: message.author.username, guild: message.guild ? message.guild.name : 'DM', ok: false, bot: label });
    try {
      await sendPayload(message, ui.unknownPayload(ctx, name, closestCommand(name)));
    } catch (err) {
      console.error('[REPLY] ' + (err && err.message ? err.message : err));
    }
    return;
  }
  const denied = gateCommand(ctx, command, !!hostedEntry);
  if (denied) {
    log('[REFUSE] (' + label + ') +' + command.name + ' par ' + message.author.username);
    pushActivity({ kind: 'denied', name: command.name, user: message.author.username, guild: message.guild ? message.guild.name : 'DM', ok: false, bot: label });
    try { await sendPayload(message, denied); } catch (err) { /* ignore */ }
    return;
  }
  if (command.category !== 'owner' && command.category !== 'buyer') {
    const guildCfg = ctx.guild ? store.guild(ctx.guild.id) : null;
    const access = permissions.checkAccess(ctx, command, guildCfg);
    if (!access.ok) {
      log('[PERM] (' + label + ') +' + command.name + ' refusee pour ' + message.author.username + ' (' + access.userLevel + ' < ' + access.required + ')');
      pushActivity({ kind: 'denied', name: command.name, user: message.author.username, guild: message.guild ? message.guild.name : 'DM', ok: false, bot: label });
      try { await sendPayload(message, ui.permDeniedPayload(ctx, command, access)); } catch (err) { /* ignore */ }
      return;
    }
  }
  state.usage.executed++;
  state.usage.byCommand.set(command.name, (state.usage.byCommand.get(command.name) || 0) + 1);
  log('[CMD] (' + label + ') ' + prefix + command.name + ' par ' + message.author.username + (message.guild ? ' @ ' + message.guild.name : ' (DM)'));
  try {
    const result = await command.execute(ctx);
    const payload = ui.renderResult(ctx, command, result);
    const sent = payload ? await sendPayload(message, payload) : null;
    if (sent && command.autoDeleteMs && isAutoDeleteSuccess(result)) {
      scheduleMessageDelete(sent, command.autoDeleteMs);
    }
    if (message.guild && ['moderation', 'roles', 'antiraid'].includes(command.category) && command.name !== 'kickall') {
      logGuildCommand(message, command, result);
    }
    pushActivity({ kind: 'command', name: command.name, user: message.author.username, guild: message.guild ? message.guild.name : 'DM', ok: true, bot: label });
  } catch (err) {
    state.usage.errors++;
    console.error('[ERREUR] +' + command.name + ':', err);
    pushActivity({ kind: 'command', name: command.name, user: message.author.username, guild: message.guild ? message.guild.name : 'DM', ok: false, bot: label });
    try {
      await sendPayload(message, ui.errorPayload(ctx, command, err));
    } catch (replyErr) {
      console.error('[REPLY] ' + (replyErr && replyErr.message ? replyErr.message : replyErr));
    }
  }
}

async function handleInteraction(client, interaction) {
  try {
    if (interaction.customId && String(interaction.customId).startsWith('botconfig:')) {
      await botconfigPanel.handleInteraction(client, interaction, state);
      return;
    }
    if (interaction.customId && String(interaction.customId).startsWith('osint:')) {
      await osintPanel.handleInteraction(client, interaction, state);
      return;
    }
    if (interaction.customId && String(interaction.customId).startsWith('wl:')) {
      await whitelist.handleInteraction(interaction, state);
      return;
    }
    if (interaction.customId && String(interaction.customId).startsWith('ticket:')) {
      await tickets.handleInteraction(client, interaction, state);
      return;
    }
    if (interaction.customId && String(interaction.customId).startsWith('kickall:')) {
      if (state.kickall) await state.kickall.handleInteraction(client, interaction, state);
      else if (typeof interaction.reply === 'function' && !interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'Service kickall indisponible.', ephemeral: true }).catch(() => {});
      }
      return;
    }
    if (interaction.isStringSelectMenu() && interaction.customId === 'help:category') {
      const value = interaction.values[0];
      const ctx = ctxForInteraction(client, interaction);
      if (value === 'osint') {
        await interaction.update(ui.renderResult(ctx, { name: 'osint', category: 'osint' }, osintPanel.panelData(ctx, null, null)));
        return;
      }
      await interaction.update(ui.helpCategory(ctx, value));
      return;
    }
    if (interaction.isButton()) {
      if (interaction.customId === 'help:home') {
        await interaction.update(ui.helpHome(ctxForInteraction(client, interaction)));
        return;
      }
      if (interaction.customId === 'help:random') {
        await interaction.update(ui.helpRandom(ctxForInteraction(client, interaction)));
        return;
      }
      if (interaction.customId.startsWith('poll:')) {
        const parts = interaction.customId.split(':');
        const poll = state.polls.get(parts[1]);
        if (!poll) {
          await interaction.reply({ content: 'Ce sondage est terminé.', ephemeral: true }).catch(() => {});
          return;
        }
        const choice = parts[2] === 'yes' ? 'yes' : 'no';
        poll.votes.set(interaction.user.id, choice);
        await interaction.update(ui.buildPollPayload(poll));
        return;
      }
    }
    if (typeof interaction.isRepliable === 'function' && interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: 'Interaction inconnue.', ephemeral: true }).catch(() => {});
    }
  } catch (err) {
    console.error('[INTERACTION]', err);
    try {
      if (Array.isArray(state.interactionLog)) {
        state.interactionLog.unshift({ at: new Date().toISOString(), id: String(interaction && interaction.customId ? interaction.customId : '?'), error: String(err && err.message ? err.message : err).slice(0, 300) });
        if (state.interactionLog.length > 20) state.interactionLog.length = 20;
      }
    } catch (logErr) { /* journal best-effort */ }
    try {
      if (typeof interaction.isRepliable === 'function' && interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'Une erreur est survenue.', ephemeral: true });
      }
    } catch (replyErr) {
      /* ignore */
    }
  }
}

let hostedStarted = false;

function attachClient(client, hostedEntry) {
  const isHosted = !!hostedEntry;
  client.__applyPresence = (cfg) => updatePresence(client, cfg);
  if (!isHosted) {
    client.on('clientReady', async () => {
      state.connection.main = 'online';
      state.connection.lastReadyAt = new Date().toISOString();
      client.__emojiReady = ensureApplicationEmojis(client, { log: (...args) => log(...args) })
        .then((sync) => {
          if (sync && !sync.ok) log('[EMOJI] synchronisation principale incomplete: ' + (sync.error || (sync.failed + ' echec(s)')));
          return sync;
        })
        .catch((err) => {
          log('[EMOJI] synchronisation principale impossible: ' + (err && err.message ? err.message : err));
          return { ok: false, total: 0, uploaded: 0, existing: 0, failed: 0, error: String(err && err.message ? err.message : err) };
        });
      try {
        await client.application.fetch();
        const appOwner = client.application.owner;
        if (appOwner && appOwner.id) registerOwnerIds(String(appOwner.id));
        else if (appOwner && Array.isArray(appOwner.members)) {
          for (const member of appOwner.members.values()) if (member && member.user && member.user.id) registerOwnerIds(String(member.user.id));
        }
      } catch (err) {
        console.error('[OWNER] proprietaire de l\'application introuvable: ' + (err && err.message ? err.message : err));
      }
      log('Connecté en tant que ' + client.user.tag + ' (' + client.user.id + ')');
      log('Préfixe: ' + state.prefix + ' | Commandes chargées: ' + registry.total + ' | Owners: ' + [...OWNER_IDS].join(', '));
      updatePresence(client);
      if (hostedStarted) return;
      hostedStarted = true;
      try {
        await store.load();
        if (!process.env.PREFIX && store.prefix) state.prefix = store.prefix;
        updatePresence(client);
        botConfig.applyConfiguredNicknames(client, store, log).catch(() => {});
        log('Préfixe actif (persistant): ' + state.prefix);
        antiraid.resumeAll(client).catch(err => console.error('[ANTIRAID] reprise: ' + (err && err.message ? err.message : err)));
        vanityLock.resumeAll(client).catch(err => console.error('[LOCKURL] reprise: ' + (err && err.message ? err.message : err)));
        vanityLock.start(() => {
          const list = masterClient ? [masterClient] : [];
          for (const entry of hosted.entries.values()) if (entry.client) list.push(entry.client);
          return list;
        }, Number(process.env.LOCKURL_INTERVAL_MS) || 30000);
        startExpiryWatcher();
        const restored = await hosted.restore();
        if (restored) hosted.startAll();
      } catch (err) {
        console.error('[READY] initialisation: ' + (err && err.stack ? err.stack : err));
      }
    });
    client.on('shardDisconnect', () => { state.connection.main = 'reconnecting'; state.connection.reconnectCount++; log('[SHARD] déconnecté, reconnexion automatique...'); });
    client.on('shardResume', () => { state.connection.main = 'online'; log('[SHARD] connexion rétablie.'); });
    client.on('shardReconnecting', () => { state.connection.main = 'reconnecting'; });
    client.on('shardError', (err) => console.error('[SHARD] ' + (err && err.message ? err.message : err)));
    client.on('invalidated', () => { state.connection.main = 'error'; console.error('[CLIENT] session invalidée (token révoqué ?).'); });
  } else {
    client.on('clientReady', () => {
      updatePresence(client);
      const entry = client.__hostedEntry || hostedEntry;
      const nick = entry && entry.botConfig ? entry.botConfig.nickname : null;
      if (nick) botConfig.applyNicknameToGuilds(client, nick, log).catch(() => {});
    });
  }
  client.on('guildCreate', (guild) => {
    try {
      if (isHosted) {
        const entry = hostedEntry || client.__hostedEntry;
        const nick = entry && entry.botConfig ? entry.botConfig.nickname : null;
        if (nick) botConfig.applyNicknameToGuild(guild, nick).catch(() => {});
      } else if (store) {
        botConfig.applyGuildNickname(guild, store).catch(() => {});
      }
    } catch (err) { /* surnom best-effort */ }
  });
  client.on('error', (err) => console.error('[CLIENT' + (isHosted ? ':' + hostedEntry.userId : '') + '] ' + (err && err.message ? err.message : err)));
  client.on('warn', (msg) => console.warn('[WARN] ' + msg));
  client.on('channelDelete', (channel) => {
    tickets.handleChannelDelete(state, channel).catch(() => {});
  });
  client.on('messageCreate', (message) => {
    waitForClientEmojis(client)
      .then(() => runWithClientEmojis(client, () => handleMessage(client, message, hostedEntry)))
      .catch((err) => console.error('[MESSAGE] ' + (err && err.message ? err.message : err)));
  });
  client.on('interactionCreate', (interaction) => {
    waitForClientEmojis(client)
      .then(() => runWithClientEmojis(client, () => handleInteraction(client, interaction)))
      .catch((err) => console.error('[INTERACTION] ' + (err && err.message ? err.message : err)));
  });
  client.on('guildMemberUpdate', (oldMember, newMember) => {
    lockname.handleMemberUpdate(newMember, store).catch(() => {});
  });
  client.on('guildMemberAdd', (member) => {
    waitForClientEmojis(client)
      .then(() => runWithClientEmojis(client, () => antiraid.handleMemberAdd(member)))
      .then(() => runWithClientEmojis(client, () => handleMemberJoin(member, store, (...args) => log(...args))))
      .catch((err) => console.error('[ANTIRAID] ' + (err && err.message ? err.message : err)));
  });
  client.on('guildUpdate', (oldGuild, newGuild) => {
    vanityLock.handleGuildUpdate(client, oldGuild, newGuild).catch((err) => console.error('[LOCKURL] ' + (err && err.message ? err.message : err)));
  });
}

function startMaster() {
  const client = createClient();
  masterClient = client;
  attachClient(client, null);
  let attempt = 0;
  const tryLogin = () => {
    if (client !== masterClient) return;
    client.login(config.token).then(() => {
      log('Connexion Discord établie.');
    }).catch((err) => {
      attempt++;
      state.connection.main = 'error';
      state.connection.loginFailures = attempt;
      const message = err && err.message ? err.message : String(err);
      console.error('[LOGIN] tentative ' + attempt + ' échouée: ' + message);
      if (/disallowed intents/i.test(message)) {
        console.error("Active l'intent 'Message Content' dans le Discord Developer Portal > Bot > Privileged Gateway Intents.");
      }
      const delay = Math.min(60000, 5000 * attempt);
      setTimeout(() => {
        if (client !== masterClient) return;
        try { client.destroy(); } catch (e) { /* ignore */ }
        startMaster();
      }, delay).unref();
    });
  };
  tryLogin();
}

/* ---------- HTTP : dashboard + statut + health check (Render) ---------- */

const dashboardPath = path.join(__dirname, 'lib', 'dashboard.html');
let dashboardCache = '';

function dashboardHtml() {
  if (dashboardCache) return dashboardCache;
  try {
    dashboardCache = fs.readFileSync(dashboardPath, 'utf8');
  } catch (err) {
    dashboardCache = '<!doctype html><html lang="fr"><meta charset="utf-8"><title>Supermacy</title><body style="background:#05060f;color:#eef1ff;font-family:sans-serif;padding:40px"><h1>Supermacy</h1><p>Dashboard indisponible.</p></body></html>';
  }
  return dashboardCache;
}

function sortedByCategory() {
  const out = {};
  for (const [cat] of registry.categories) out[cat] = [];
  for (const cmd of registry.list()) {
    if (!out[cmd.category]) out[cmd.category] = [];
    out[cmd.category].push(cmd.name);
  }
  for (const cat of Object.keys(out)) out[cat].sort((a, b) => a.localeCompare(b, 'fr'));
  return out;
}

function statusSnapshot() {
  const ready = !!(masterClient && masterClient.isReady());
  const categories = {};
  for (const [key, count] of registry.categories) categories[key] = count;
  const topCommands = [...state.usage.byCommand.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, count }));
  let guilds = 0;
  let members = 0;
  let channels = 0;
  if (ready) {
    guilds = masterClient.guilds.cache.size;
    for (const g of masterClient.guilds.cache.values()) {
      members += g.memberCount || 0;
      channels += g.channels ? g.channels.cache.size : 0;
    }
  }
  const hostedStats = hosted ? hosted.stats() : { total: 0, online: 0, error: 0, expired: 0, bots: [] };
  const sec = store ? store.stats() : { antiraidGuilds: 0, activeRaids: 0, lockedChannels: 0, whitelisted: 0, commandRules: 0, categoryRules: 0, roleRules: 0, userRules: 0, lockurlGuilds: 0 };
  return {
    status: ready ? 'online' : (state.connection.main === 'error' ? 'starting' : state.connection.main),
    pingMs: ready ? Math.max(0, Math.round(masterClient.ws.ping)) : null,
    uptimeSeconds: Math.floor((Date.now() - state.startedAt) / 1000),
    guilds,
    members,
    channels,
    prefix: state.prefix,
    invite: state.invite || null,
    ownerId: state.ownerId,
    ownerIds: [...OWNER_IDS],
    bot: ready && masterClient.user
      ? {
          id: masterClient.user.id,
          username: masterClient.user.username,
          tag: masterClient.user.tag,
          avatar: masterClient.user.displayAvatarURL({ size: 256, extension: 'png' }),
        }
      : null,
    commands: { total: registry.total, categories, byCategory: sortedByCategory() },
    emojis: ready && masterClient && masterClient.__emojiSync ? masterClient.__emojiSync : null,
    usage: { executed: state.usage.executed, errors: state.usage.errors, topCommands },
    hosted: {
      total: hostedStats.total,
      online: hostedStats.online,
      error: hostedStats.error,
      expired: hostedStats.expired || 0,
      bots: hostedStats.bots.map((b) => ({ userId: b.userId, botId: b.botId, botName: b.botName, botTag: b.botTag, avatar: b.avatar, prefix: b.prefix || null, status: b.status, addedAt: b.addedAt, expiresAt: b.expiresAt || null, expired: !!b.expired, emojiSync: b.emojiSync || null, botConfig: b.botConfig || null })),
    },
    profile: store && typeof store.botConfig === 'function' ? store.botConfig() : null,
    security: {
      antiraid: {
        enabledGuilds: sec.antiraidGuilds,
        activeRaids: sec.activeRaids,
        lockedChannels: sec.lockedChannels,
        whitelisted: sec.whitelisted,
      },
      perms: {
        commandRules: sec.commandRules,
        categoryRules: sec.categoryRules,
        roleRules: sec.roleRules,
        userRules: sec.userRules,
      },
      lockurl: {
        lockedGuilds: sec.lockurlGuilds || 0,
      },
    },
    activity: state.activity.slice(0, 12),
    interactions: state.interactionLog.slice(0, 12),
    connection: {
      main: state.connection.main,
      lastReadyAt: state.connection.lastReadyAt,
      reconnectCount: state.connection.reconnectCount,
      loginFailures: state.connection.loginFailures,
      keepalive: state.connection.keepalive.slice(-4),
    },
    service: process.env.RENDER_SERVICE_NAME || null,
    region: process.env.RENDER_REGION || null,
    now: new Date().toISOString(),
  };
}

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
      res.end('Method Not Allowed');
      return;
    }
    const head = req.method === 'HEAD';
    if (url.pathname === '/' || url.pathname === '/dashboard' || url.pathname === '/index.html') {
      const html = dashboardHtml();
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(html),
      });
      res.end(head ? undefined : html);
      return;
    }
    if (url.pathname === '/api/status') {
      const body = JSON.stringify(statusSnapshot());
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(body),
      });
      res.end(head ? undefined : body);
      return;
    }
    if (url.pathname === '/healthz') {
      const body = masterClient && masterClient.isReady() ? 'ok' : 'starting';
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(body),
      });
      res.end(head ? undefined : body);
      return;
    }
    if (url.pathname.startsWith('/emojis/')) {
      const name = url.pathname.slice('/emojis/'.length);
      // Whitelist stricte : uniquement les fichiers plats du dossier emojis/ (aucun sous-dossier, aucune traversee).
      if (/^[A-Za-z0-9_-]+\.(png|gif)$/i.test(name)) {
        const filePath = path.join(__dirname, 'emojis', name);
        fs.readFile(filePath, (err, data) => {
          if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Not found');
            return;
          }
          res.writeHead(200, {
            'Content-Type': /\.gif$/i.test(name) ? 'image/gif' : 'image/png',
            'Cache-Control': 'public, max-age=86400',
            'Content-Length': data.length,
          });
          res.end(head ? undefined : data);
        });
        return;
      }
    }
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal error');
  }
});

let serverListening = false;

function startServer() {
  const port = Number(process.env.PORT) || 3000;
  server.once('error', (err) => {
    console.error('[HTTP] serveur indisponible: ' + err.message + ' (le bot continue de tourner)');
  });
  server.listen(port, '0.0.0.0', () => {
    serverListening = true;
    log('Dashboard en ligne sur le port ' + port);
  });
}

function startKeepalive() {
  const baseUrl = process.env.KEEPALIVE_URL || process.env.RENDER_EXTERNAL_URL;
  if (!baseUrl) return;
  const configured = Number(process.env.KEEPALIVE_INTERVAL_MS) || 240000;
  const intervalMs = Math.max(60000, Math.min(600000, configured));
  const target = String(baseUrl).replace(/\/+$/, '') + '/healthz';
  const ping = () => {
    const startedAt = Date.now();
    fetch(target, { headers: { 'User-Agent': 'Supermacy-keepalive' }, signal: AbortSignal.timeout(20000) })
      .then((r) => {
        const ms = Date.now() - startedAt;
        state.connection.keepalive.push({ at: new Date().toISOString(), status: r.status, ms });
        if (state.connection.keepalive.length > 10) state.connection.keepalive.shift();
        log('[KEEPALIVE] ' + r.status + ' en ' + ms + 'ms');
      })
      .catch((err) => {
        state.connection.keepalive.push({ at: new Date().toISOString(), status: 0, ms: Date.now() - startedAt });
        if (state.connection.keepalive.length > 10) state.connection.keepalive.shift();
        console.warn('[KEEPALIVE] échec: ' + (err && err.message ? err.message : err));
      });
  };
  setInterval(ping, intervalMs);
  const first = setTimeout(ping, 15000);
  if (first.unref) first.unref();
  log('[KEEPALIVE] ping toutes les ' + Math.round(intervalMs / 60000) + ' min vers ' + target);
}

/* ---------- Cycle de vie ---------- */

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log('Arrêt demandé (' + signal + ')...');
  try { antiraid.stopAll(); } catch (err) { /* ignore */ }
  try { vanityLock.stop(); } catch (err) { /* ignore */ }
  try { await hosted.stopAll(); } catch (err) { /* ignore */ }
  try { if (masterClient) await masterClient.destroy(); } catch (err) { /* ignore */ }
  try { if (serverListening) server.close(); } catch (err) { /* ignore */ }
  setTimeout(() => process.exit(0), 300).unref();
}

process.on('SIGTERM', () => { shutdown('SIGTERM'); });
process.on('SIGINT', () => { shutdown('SIGINT'); });
process.on('unhandledRejection', (err) => {
  console.error('[UNHANDLED] ' + (err && err.message ? err.message : err));
});
process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT] ' + (err && err.stack ? err.stack : err));
});

if (!config.token) {
  console.error('Token manquant: renseigne config.json (champ token) ou la variable d environnement DISCORD_TOKEN.');
  process.exit(1);
}

setInterval(() => {
  try { ui.prunePolls(state.polls); } catch (err) { /* ignore */ }
}, 60 * 60 * 1000).unref();

startServer();
startKeepalive();
startMaster();

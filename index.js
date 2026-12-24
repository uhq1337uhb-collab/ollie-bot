const fs = require('fs');
const path = require('path');
const http = require('http');
const { Client, GatewayIntentBits, Partials, ActivityType } = require('discord.js');
const registry = require('./commands');
const ui = require('./commands/_ui');

function loadConfig() {
  const cfg = { token: '', prefix: '+', invite: '' };
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
    if (parsed && typeof parsed === 'object') {
      if (typeof parsed.token === 'string' && parsed.token !== 'TON_TOKEN_ICI') cfg.token = parsed.token;
      if (typeof parsed.prefix === 'string' && parsed.prefix) cfg.prefix = parsed.prefix;
      if (typeof parsed.invite === 'string' && parsed.invite) cfg.invite = parsed.invite;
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

const state = {
  prefix: config.prefix || '+',
  invite: config.invite || '',
  startedAt: Date.now(),
  commands: registry,
  polls: new Map(),
  usage: { executed: 0, errors: 0, byCommand: new Map() },
};

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel],
});

function log(...args) {
  console.log('[' + new Date().toISOString() + ']', ...args);
}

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

function updatePresence() {
  if (!client.user) return;
  try {
    const code = inviteCode();
    const activity = code
      ? { name: 'discord.gg/' + code, type: ActivityType.Playing }
      : { name: state.prefix + 'help  •  ' + registry.total + ' commandes', type: ActivityType.Playing };
    client.user.setPresence({ status: 'online', activities: [activity] });
    log('Presence: ' + activity.name);
  } catch (err) {
    console.error('[PRESENCE] ' + err.message);
  }
}

function ctxForMessage(message, command) {
  const ctx = {
    client,
    message,
    guild: message.guild,
    channel: message.channel,
    author: message.author,
    member: message.member,
    args: [],
    argString: '',
    prefix: state.prefix,
    state,
    commands: registry,
    setPrefix: (p) => {
      state.prefix = String(p);
      updatePresence();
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

function ctxForInteraction(interaction) {
  return {
    client,
    author: interaction.user,
    member: interaction.member,
    guild: interaction.guild,
    channel: interaction.channel,
    args: [],
    argString: '',
    prefix: state.prefix,
    state,
    commands: registry,
  };
}

/* ---------- HTTP : dashboard + statut + health check (Render) ---------- */

const dashboardPath = path.join(__dirname, 'lib', 'dashboard.html');
let dashboardCache = '';

function dashboardHtml() {
  if (dashboardCache) return dashboardCache;
  try {
    dashboardCache = fs.readFileSync(dashboardPath, 'utf8');
  } catch (err) {
    dashboardCache = '<!doctype html><html lang="fr"><meta charset="utf-8"><title>Supermacy</title><body style="background:#070a17;color:#eef1ff;font-family:sans-serif;padding:40px"><h1>Supermacy</h1><p>Dashboard indisponible.</p></body></html>';
  }
  return dashboardCache;
}

function statusSnapshot() {
  const ready = client.isReady();
  const categories = {};
  for (const [key, count] of registry.categories) categories[key] = count;
  const topCommands = [...state.usage.byCommand.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([name, count]) => ({ name, count }));
  let guilds = 0;
  let members = 0;
  let channels = 0;
  if (ready) {
    guilds = client.guilds.cache.size;
    for (const g of client.guilds.cache.values()) {
      members += g.memberCount || 0;
      channels += g.channels ? g.channels.cache.size : 0;
    }
  }
  return {
    status: ready ? 'online' : 'starting',
    pingMs: ready ? Math.max(0, Math.round(client.ws.ping)) : null,
    uptimeSeconds: Math.floor((Date.now() - state.startedAt) / 1000),
    guilds,
    members,
    channels,
    prefix: state.prefix,
    invite: state.invite || null,
    bot: client.user
      ? {
          id: client.user.id,
          username: client.user.username,
          tag: client.user.tag,
          avatar: client.user.displayAvatarURL({ size: 256, extension: 'png' }),
        }
      : null,
    commands: { total: registry.total, categories },
    usage: { executed: state.usage.executed, errors: state.usage.errors, topCommands },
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
      const body = client.isReady() ? 'ok' : 'starting';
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
      // Whitelist strict : uniquement les fichiers plats du dossier emojis/ (aucun sous-dossier, aucune traversee).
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
  const intervalMs = Math.max(60 * 1000, Number(process.env.KEEPALIVE_INTERVAL_MS) || 10 * 60 * 1000);
  const target = String(baseUrl).replace(/\/+$/, '') + '/healthz';
  const ping = () => {
    const startedAt = Date.now();
    fetch(target, { headers: { 'User-Agent': 'Supermacy-keepalive' }, signal: AbortSignal.timeout(20000) })
      .then((r) => log('[KEEPALIVE] ' + r.status + ' en ' + (Date.now() - startedAt) + 'ms'))
      .catch((err) => console.warn('[KEEPALIVE] echec: ' + (err && err.message ? err.message : err)));
  };
  setInterval(ping, intervalMs);
  const first = setTimeout(ping, 20000);
  if (first.unref) first.unref();
  log('[KEEPALIVE] ping toutes les ' + Math.round(intervalMs / 60000) + ' min vers ' + target);
}

/* ---------- Discord ---------- */

client.once('clientReady', () => {
  log('Connecte en tant que ' + client.user.tag + ' (' + client.user.id + ')');
  log('Prefix: ' + state.prefix + ' | Commandes chargees: ' + registry.total);
  updatePresence();
});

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

client.on('messageCreate', async (message) => {
  if (!message || !message.author || message.author.bot) return;
  const content = String(message.content || '').trim();
  if (!content.startsWith(state.prefix)) return;
  const raw = content.slice(state.prefix.length).trim();
  if (!raw) return;
  const args = raw.split(/\s+/);
  const name = args.shift().toLowerCase();
  const command = registry.commands.get(name) || registry.commands.get(registry.aliases.get(name));
  const ctx = ctxForMessage(message, command || null);
  ctx.args = args;
  ctx.argString = args.join(' ');
  if (!command) {
    log('[INCONNU] ' + state.prefix + name + ' par ' + message.author.username);
    try {
      await sendPayload(message, ui.unknownPayload(ctx, name, closestCommand(name)));
    } catch (err) {
      console.error('[REPLY] ' + (err && err.message ? err.message : err));
    }
    return;
  }
  state.usage.executed++;
  state.usage.byCommand.set(command.name, (state.usage.byCommand.get(command.name) || 0) + 1);
  log('[CMD] +' + command.name + ' par ' + message.author.username + (message.guild ? ' @ ' + message.guild.name : ' (DM)'));
  try {
    const result = await command.execute(ctx);
    const payload = ui.renderResult(ctx, command, result);
    if (payload) await sendPayload(message, payload);
  } catch (err) {
    state.usage.errors++;
    console.error('[ERREUR] +' + command.name + ':', err);
    try {
      await sendPayload(message, ui.errorPayload(ctx, command, err));
    } catch (replyErr) {
      console.error('[REPLY] ' + (replyErr && replyErr.message ? replyErr.message : replyErr));
    }
  }
});

client.on('interactionCreate', async (interaction) => {
  try {
    if (interaction.isStringSelectMenu() && interaction.customId === 'help:category') {
      const value = interaction.values[0];
      await interaction.update(ui.helpCategory(ctxForInteraction(interaction), value));
      return;
    }
    if (interaction.isButton()) {
      if (interaction.customId === 'help:home') {
        await interaction.update(ui.helpHome(ctxForInteraction(interaction)));
        return;
      }
      if (interaction.customId === 'help:random') {
        await interaction.update(ui.helpRandom(ctxForInteraction(interaction)));
        return;
      }
      if (interaction.customId.startsWith('poll:')) {
        const parts = interaction.customId.split(':');
        const poll = state.polls.get(parts[1]);
        if (!poll) {
          await interaction.reply({ content: 'Ce sondage est termine.', ephemeral: true }).catch(() => {});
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
      if (typeof interaction.isRepliable === 'function' && interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'Une erreur est survenue.', ephemeral: true });
      }
    } catch (replyErr) {
      /* ignore */
    }
  }
});

client.on('error', (err) => console.error('[CLIENT] ' + (err && err.message ? err.message : err)));
client.on('shardError', (err) => console.error('[SHARD] ' + (err && err.message ? err.message : err)));
client.on('warn', (msg) => console.warn('[WARN] ' + msg));

if (!config.token) {
  console.error('Token manquant: renseigne config.json (champ token) ou la variable d environnement DISCORD_TOKEN.');
  process.exit(1);
}

startServer();
startKeepalive();

client.login(config.token).then(() => {
  log('Connexion Discord etablie.');
}).catch((err) => {
  console.error('Connexion impossible: ' + (err && err.message ? err.message : err));
  if (err && /disallowed intents/i.test(err.message || '')) {
    console.error("Active l'intent 'Message Content' dans le Discord Developer Portal > Bot > Privileged Gateway Intents.");
  }
  process.exit(1);
});

async function shutdown(signal) {
  log('Arret (' + signal + ')...');
  try {
    if (serverListening) await new Promise((resolve) => server.close(() => resolve()));
  } catch (err) {
    /* ignore */
  }
  try {
    client.destroy();
  } catch (err) {
    /* ignore */
  }
  process.exit(0);
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err));
process.on('uncaughtException', (err) => console.error('[uncaughtException]', err));

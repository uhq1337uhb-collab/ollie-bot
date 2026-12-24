const { EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { emoji } = require('./_emojis');

const CATEGORY_META = {
  text: { label: 'Texte & Encodage', short: 'Texte', color: 0x7C5CFF, emoji: emoji.text, examples: ['upper', 'base64', 'morse'] },
  math: { label: 'Maths & Conversions', short: 'Maths', color: 0x06B6D4, emoji: emoji.math, examples: ['add', 'factorial', 'roman-encode'] },
  fun: { label: 'Fun & Jeux', short: 'Fun', color: 0xEC4899, emoji: emoji.fun, examples: ['8ball', 'roll', 'ship'] },
  utility: { label: 'Utilitaires', short: 'Utilitaires', color: 0x22C55E, emoji: emoji.utility, examples: ['help', 'userinfo', 'serverinfo'] },
  moderation: { label: 'Modération', short: 'Modération', color: 0xEF4444, emoji: emoji.moderation, examples: ['kick', 'ban', 'clear'] },
  roles: { label: 'Rôles & Salons', short: 'Rôles', color: 0xF59E0B, emoji: emoji.roles, examples: ['role-create', 'channel-create', 'overwrite-deny'] },
  economy: { label: 'Économie', short: 'Économie', color: 0xFBBF24, emoji: emoji.economy, examples: ['daily', 'work', 'balance'] },
};

function metaFor(category) {
  return CATEGORY_META[category] || { label: 'Général', short: 'Général', color: 0x7C5CFF, emoji: emoji.general, examples: [] };
}

function plural(n, singular, pluralForm) {
  return n === 1 ? singular : (pluralForm || singular + 's');
}

function avatarOf(ctx) {
  try { return ctx.client && ctx.client.user ? ctx.client.user.displayAvatarURL({ size: 128 }) : undefined; } catch { return undefined; }
}

function footerFor(ctx, extra) {
  const parts = ['Supermacy', 'Préfixe ' + ctx.prefix];
  if (extra) parts.push(extra);
  if (ctx.author && ctx.author.username) parts.push(ctx.author.username);
  return parts.join('  •  ');
}

function toEmbedBuilder(data) {
  const e = new EmbedBuilder();
  if (!data) return e;
  if (data.title) e.setTitle(String(data.title).slice(0, 256));
  if (data.description) e.setDescription(String(data.description).slice(0, 4096));
  if (data.url) e.setURL(data.url);
  if (data.color != null) e.setColor(data.color);
  if (Array.isArray(data.fields)) {
    e.addFields(data.fields.slice(0, 25).map(function (f) {
      return { name: String(f.name || '-').slice(0, 256), value: String(f.value || '-').slice(0, 1024), inline: !!f.inline };
    }));
  }
  if (data.footer) {
    if (typeof data.footer === 'string') e.setFooter({ text: data.footer.slice(0, 2048), iconURL: data.footerIcon || undefined });
    else e.setFooter({ text: String(data.footer.text || '').slice(0, 2048), iconURL: data.footer.iconURL || data.footerIcon || undefined });
  }
  if (data.timestamp) e.setTimestamp(data.timestamp === true ? new Date() : new Date(data.timestamp));
  if (data.thumbnail) e.setThumbnail(typeof data.thumbnail === 'string' ? data.thumbnail : data.thumbnail.url);
  if (data.image) e.setImage(typeof data.image === 'string' ? data.image : data.image.url);
  if (data.author) {
    if (typeof data.author === 'string') e.setAuthor({ name: data.author.slice(0, 256) });
    else e.setAuthor({ name: String(data.author.name || 'Supermacy').slice(0, 256), iconURL: data.author.iconURL || data.author.icon_url || undefined, url: data.author.url || undefined });
  }
  return e;
}

function brandEmbed(ctx, data, opts) {
  const options = opts || {};
  const meta = metaFor(options.category);
  const out = Object.assign({}, data);
  if (out.color == null) out.color = meta.color;
  if (!out.author) {
    out.author = {
      name: (meta.emoji ? meta.emoji + '  ' : '') + 'Supermacy  •  ' + (options.command ? options.command.name + '  •  ' + meta.label : meta.label),
      iconURL: avatarOf(ctx),
    };
  }
  if (!out.footer) out.footer = footerFor(ctx);
  if (!out.timestamp) out.timestamp = new Date().toISOString();
  return out;
}

function chunkText(text, max) {
  const limit = max || 3900;
  const str = String(text);
  if (str.length <= limit) return [str];
  const chunks = [];
  let rest = str;
  while (rest.length > limit) {
    let cut = rest.lastIndexOf('\n', limit);
    if (cut < limit * 0.5) cut = rest.lastIndexOf(' ', limit);
    if (cut < limit * 0.5) cut = limit;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n+/, '');
  }
  if (rest.length) chunks.push(rest);
  return chunks;
}

function classify(text) {
  if (/^Utilisation\s*:/.test(text)) {
    return {
      color: 0xF59E0B,
      title: "Mode d'emploi",
      description: '> **Utilisation correcte**\n\`\`\`\n' + text.replace(/^Utilisation\s*:\s*/, '') + '\n\`\`\`',
    };
  }
  if (/Permission .*requises?/i.test(text)) {
    return {
      color: 0xEF4444,
      title: 'Permission manquante',
      description: '> ' + text + '\n\nDemande à un administrateur ou vérifie tes permissions.',
    };
  }
  if (/serveur uniquement|doit etre utilisee dans un serveur/i.test(text)) {
    return { color: 0xF59E0B, title: 'Serveur requis', description: '> ' + text };
  }
  if (/introuvable/i.test(text)) {
    return { color: 0xF59E0B, title: 'Introuvable', description: '> ' + text };
  }
  if (/^Erreur/i.test(text)) {
    return { color: 0xEF4444, title: 'Erreur', description: '> ' + text };
  }
  return null;
}

function renderString(ctx, command, text, components) {
  const meta = metaFor(command ? command.category : 'utility');
  const raw = String(text);
  const info = classify(raw);
  const chunks = info ? [info.description] : chunkText(raw, 3900);
  const embeds = chunks.map(function (chunk, index) {
    const page = chunks.length > 1 ? 'Page ' + (index + 1) + '/' + chunks.length : null;
    if (info) {
      return toEmbedBuilder(brandEmbed(ctx, {
        color: info.color,
        author: { name: emoji.warning + '  Supermacy  •  ' + (command ? '+' + command.name : 'Erreur') + '  •  ' + meta.label, iconURL: avatarOf(ctx) },
        title: info.title,
        description: chunk,
      }, { category: command ? command.category : undefined }));
    }
    const footer = footerFor(ctx, page);
    return toEmbedBuilder(brandEmbed(ctx, {
      color: meta.color,
      author: { name: meta.emoji + '  Supermacy  •  ' + meta.label + '  •  +' + (command ? command.name : 'commande'), iconURL: avatarOf(ctx) },
      description: chunk,
      footer,
    }, { category: command ? command.category : undefined }));
  });
  return { embeds, components: components || [] };
}

function renderResult(ctx, command, raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') return renderString(ctx, command, raw);
  if (typeof raw === 'object') {
    if (Array.isArray(raw.embeds)) {
      return { embeds: raw.embeds.map(function (e) { return e instanceof EmbedBuilder ? e : toEmbedBuilder(e); }), components: raw.components || [], content: raw.content };
    }
    if (raw.embed) {
      const branded = brandEmbed(ctx, raw.embed, { category: command ? command.category : undefined, command });
      return { embeds: [toEmbedBuilder(branded)], components: raw.components || [], content: raw.content };
    }
    if (typeof raw.content === 'string') {
      const out = renderString(ctx, command, raw.content, raw.components);
      out.content = undefined;
      return out;
    }
  }
  return renderString(ctx, command, String(raw));
}

function errorPayload(ctx, command, err) {
  const message = String(err && err.message ? err.message : err).replace(/\`/g, "'").slice(0, 400);
  const data = brandEmbed(ctx, {
    color: 0xEF4444,
    author: { name: emoji.error + "  Supermacy  •  Erreur d'exécution", iconURL: avatarOf(ctx) },
    title: 'Oups, quelque chose a coincé',
    description: '> **Commande :** \`' + ctx.prefix + (command ? command.name : '?') + '\`\n> **Erreur :** \`' + message + '\`\n\nRéessaie ou vérifie l\'utilisation avec \`' + ctx.prefix + 'help ' + (command ? command.name : 'help') + '\`.',
  }, {});
  return { embeds: [toEmbedBuilder(data)], components: [] };
}

function unknownPayload(ctx, name, suggestion) {
  const desc = 'La commande \`' + ctx.prefix + String(name).slice(0, 60) + '\` n\'existe pas.' +
    (suggestion ? '\n\n' + emoji.info + ' Tu voulais peut-être dire \`' + ctx.prefix + suggestion + '\` ?' : '') +
    '\n\nTape \`' + ctx.prefix + 'help\` pour explorer les ' + ctx.commands.total + ' commandes.';
  const data = brandEmbed(ctx, {
    color: 0xF59E0B,
    author: { name: emoji.utility + '  Supermacy  •  Navigation', iconURL: avatarOf(ctx) },
    title: 'Commande inconnue',
    description: desc,
  }, {});
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('help:home').setLabel("Ouvrir l'aide").setEmoji(emoji.help).setStyle(ButtonStyle.Primary)
  );
  return { embeds: [toEmbedBuilder(data)], components: [row] };
}

function helpComponents(ctx, selected) {
  const reg = ctx.commands;
  const options = [];
  for (const key of Object.keys(CATEGORY_META)) {
    if (!reg.categories.has(key)) continue;
    const meta = CATEGORY_META[key];
    const count = reg.categories.get(key);
    const examples = meta.examples.map(function (e) { return ctx.prefix + e; }).join(', ');
    let opt = new StringSelectMenuOptionBuilder()
      .setLabel(meta.label + ' • ' + count)
      .setValue(key)
      .setDescription((count + ' commandes • ' + examples).slice(0, 100))
      .setEmoji(meta.emoji);
    if (selected === key) opt = opt.setDefault(true);
    options.push(opt);
  }
  const select = new StringSelectMenuBuilder()
    .setCustomId('help:category')
    .setPlaceholder('Explorer une catégorie...')
    .addOptions(options);
  const row1 = new ActionRowBuilder().addComponents(select);
  const buttons = [
    new ButtonBuilder().setCustomId('help:home').setLabel('Accueil').setEmoji(emoji.home).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('help:random').setLabel('Commande aléatoire').setEmoji(emoji.random).setStyle(ButtonStyle.Success),
  ];
  if (ctx.client && ctx.client.user) {
    buttons.push(new ButtonBuilder()
      .setLabel('Inviter Supermacy')
      .setEmoji(emoji.sparkles)
      .setStyle(ButtonStyle.Link)
      .setURL('https://discord.com/api/oauth2/authorize?client_id=' + ctx.client.user.id + '&permissions=8&scope=bot%20applications.commands'));
  }
  const row2 = new ActionRowBuilder().addComponents(buttons);
  return [row1, row2];
}

function helpHome(ctx) {
  const total = ctx.commands.total;
  const guilds = ctx.client.guilds ? ctx.client.guilds.cache.size : 0;
  const ping = Math.max(0, Math.round(ctx.client.ws ? ctx.client.ws.ping : 0));
  const members = ctx.client.guilds ? ctx.client.guilds.cache.reduce(function (s, g) { return s + (g.memberCount || 0); }, 0) : 0;
  const fields = [];
  for (const key of Object.keys(CATEGORY_META)) {
    if (!ctx.commands.categories.has(key)) continue;
    const meta = CATEGORY_META[key];
    const count = ctx.commands.categories.get(key);
    fields.push({
      name: meta.emoji + '  ' + meta.label + '  •  ' + count,
      value: meta.examples.map(function (e) { return '\`' + ctx.prefix + e + '\`'; }).join('  '),
      inline: true,
    });
  }
  fields.push({
    name: emoji.rocket + '  Démarrage rapide',
    value: '\`\`\`\n' + ctx.prefix + 'help <catégorie>\n' + ctx.prefix + 'help <commande>\n' + ctx.prefix + 'search-commands <mot-clé>\n\`\`\`',
    inline: false,
  });
  const data = {
    color: 0x7C5CFF,
    author: { name: emoji.sparkles + "  Supermacy  •  Centre d'aide", iconURL: avatarOf(ctx) },
    title: "Bienvenue dans l'univers Supermacy",
    description: '> **' + total + ' commandes. Un seul préfixe : \`' + ctx.prefix + '\`.**\n\nExplore les catégories ci-dessous ou tape \`' + ctx.prefix + 'help <commande>\` pour une fiche détaillée.\n\n' + emoji.online + ' **En ligne**  •  ' + emoji.ping + ' **' + ping + ' ms**  •  ' + emoji.server + ' **' + guilds + ' ' + plural(guilds, 'serveur') + '**  •  ' + emoji.members + ' **' + members + ' ' + plural(members, 'membre') + '**',
    thumbnail: avatarOf(ctx),
    fields,
    footer: 'Supermacy  •  Préfixe ' + ctx.prefix + '  •  ' + total + ' commandes  •  Demandé par ' + (ctx.author && ctx.author.username ? ctx.author.username : 'toi'),
    timestamp: new Date().toISOString(),
  };
  return { embeds: [toEmbedBuilder(data)], components: helpComponents(ctx, null) };
}

function helpCategory(ctx, key) {
  if (!ctx.commands.categories.has(key)) return helpHome(ctx);
  const meta = metaFor(key);
  const cmds = ctx.commands.list().filter(function (c) { return c.category === key; });
  const names = cmds.map(function (c) { return '\`' + ctx.prefix + c.name + '\`'; }).join('  ');
  const data = {
    color: meta.color,
    author: { name: meta.emoji + '  Supermacy  •  ' + meta.label, iconURL: avatarOf(ctx) },
    title: meta.emoji + '  ' + meta.label + '  •  ' + cmds.length + ' commandes',
    description: '> **' + cmds.length + ' commandes** dans cette catégorie.\n\n' + names,
    fields: [
      { name: emoji.info + '  Astuce', value: 'Tape \`' + ctx.prefix + 'help <commande>\` pour afficher la fiche détaillée et les alias.', inline: false },
      { name: emoji.sparkles + '  Exemples', value: meta.examples.map(function (e) { return '\`' + ctx.prefix + e + '\`'; }).join('  '), inline: false },
    ],
    footer: 'Supermacy  •  Préfixe ' + ctx.prefix + '  •  ' + cmds.length + ' commandes  •  ' + (ctx.author && ctx.author.username ? ctx.author.username : 'toi'),
    timestamp: new Date().toISOString(),
  };
  return { embeds: [toEmbedBuilder(data)], components: helpComponents(ctx, key) };
}

function helpCommand(ctx, cmd) {
  const meta = metaFor(cmd.category);
  const usage = ctx.prefix + cmd.name + (cmd.usage ? ' ' + cmd.usage : '');
  const fields = [
    { name: emoji.folder + '  Catégorie', value: meta.emoji + '  ' + meta.label + '  (\`' + ctx.prefix + 'help ' + cmd.category + '\`)', inline: false },
    { name: emoji.clipboard + '  Utilisation', value: '\`\`\`\n' + usage + '\n\`\`\`', inline: false },
    { name: emoji.link + '  Alias', value: cmd.aliases && cmd.aliases.length ? cmd.aliases.map(function (a) { return '\`' + ctx.prefix + a + '\`'; }).join('  ') : 'Aucun', inline: false },
  ];
  const data = {
    color: meta.color,
    author: { name: meta.emoji + '  Supermacy  •  ' + meta.label + '  •  Guide de commande', iconURL: avatarOf(ctx) },
    title: meta.emoji + '  ' + ctx.prefix + cmd.name,
    description: '> ' + cmd.description,
    thumbnail: avatarOf(ctx),
    fields,
    footer: 'Supermacy  •  Préfixe ' + ctx.prefix + '  •  ' + cmd.category + '  •  ' + (ctx.author && ctx.author.username ? ctx.author.username : 'toi'),
    timestamp: new Date().toISOString(),
  };
  return { embeds: [toEmbedBuilder(data)], components: helpComponents(ctx, cmd.category) };
}

function helpRandom(ctx) {
  const all = ctx.commands.list();
  const cmd = all[Math.floor(Math.random() * all.length)];
  return helpCommand(ctx, cmd);
}

function prunePolls(polls) {
  if (!polls) return;
  const cutoff = Date.now() - 24 * 3600 * 1000;
  for (const entry of polls) {
    if (entry[1].createdAt < cutoff) polls.delete(entry[0]);
  }
  while (polls.size > 400) {
    const firstKey = polls.keys().next().value;
    if (firstKey === undefined) break;
    polls.delete(firstKey);
  }
}

function buildPollPayload(poll) {
  let yes = 0, no = 0;
  for (const v of poll.votes.values()) { if (v === 'yes') yes++; else no++; }
  const total = yes + no;
  const yesPct = total ? Math.round(yes / total * 100) : 0;
  const noPct = total ? 100 - yesPct : 0;
  const barLen = 18;
  const yesBars = total ? Math.round(barLen * yes / total) : 0;
  const bar = emoji.online.repeat(yesBars) + emoji.offline.repeat(barLen - yesBars);
  const data = {
    color: poll.kind === 'quick' ? 0x22D3EE : 0xEC4899,
    author: { name: emoji.stats + '  Supermacy  •  Sondage en direct', iconURL: poll.avatar },
    title: poll.kind === 'quick' ? emoji.ping + '  Vrai ou faux ?' : emoji.stats + '  Sondage',
    description: '> **' + poll.question + '**\n\n' + bar + '\n\n' + emoji.check + ' **' + poll.yesLabel + '**  •  ' + yes + ' ' + plural(yes, 'vote') + '  (' + yesPct + '%)\n' + emoji.cross + ' **' + poll.noLabel + '**  •  ' + no + ' ' + plural(no, 'vote') + '  (' + noPct + '%)',
    footer: emoji.vote + '  Clique sur un bouton pour voter  •  ' + total + ' ' + plural(total, 'vote') + '  •  Proposé par ' + poll.authorName,
    timestamp: new Date().toISOString(),
  };
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('poll:' + poll.id + ':yes').setLabel(poll.yesLabel + ' • ' + yes).setEmoji(emoji.check).setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('poll:' + poll.id + ':no').setLabel(poll.noLabel + ' • ' + no).setEmoji(emoji.cross).setStyle(ButtonStyle.Danger)
  );
  return { embeds: [toEmbedBuilder(data)], components: [row] };
}

function createPoll(ctx, question, kind) {
  if (ctx.state && ctx.state.polls) prunePolls(ctx.state.polls);
  const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const poll = {
    id,
    question,
    kind: kind || 'poll',
    authorId: ctx.author.id,
    authorName: ctx.author.username,
    avatar: avatarOf(ctx),
    yesLabel: kind === 'quick' ? 'Vrai' : 'Oui',
    noLabel: kind === 'quick' ? 'Faux' : 'Non',
    votes: new Map(),
    createdAt: Date.now(),
  };
  if (ctx.state && ctx.state.polls) ctx.state.polls.set(id, poll);
  return buildPollPayload(poll);
}

module.exports = {
  CATEGORY_META,
  metaFor,
  plural,
  toEmbedBuilder,
  brandEmbed,
  renderString,
  renderResult,
  errorPayload,
  unknownPayload,
  helpComponents,
  helpHome,
  helpCategory,
  helpCommand,
  helpRandom,
  createPoll,
  buildPollPayload,
};

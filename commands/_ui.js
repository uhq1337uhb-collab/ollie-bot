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
  owner: { label: 'Propriétaire', short: 'Owner', color: 0xF43F5E, emoji: emoji.rules, examples: ['addbuyer', 'buyers', 'owner-stats'], access: 'owner' },
  buyer: { label: 'Acheteurs', short: 'Buyer', color: 0xA855F7, emoji: emoji.random, examples: ['mybot', 'mybot-restart', 'mybot-invite'], access: 'buyer' },
};

const BRAND_FALLBACK = 'Supermacy';

function metaFor(category) {
  return CATEGORY_META[category] || { label: 'Général', short: 'Général', color: 0x7C5CFF, emoji: emoji.general, examples: [] };
}

function plural(n, singular, pluralForm) {
  return n === 1 ? singular : (pluralForm || singular + 's');
}

function brandOf(ctx) {
  try {
    const name = ctx && ctx.client && ctx.client.user && ctx.client.user.username;
    return name ? String(name) : BRAND_FALLBACK;
  } catch (err) {
    return BRAND_FALLBACK;
  }
}

function avatarOf(ctx) {
  try {
    if (ctx.client && ctx.client.user) return ctx.client.user.displayAvatarURL({ size: 128 });
  } catch (err) { /* pas d'avatar */ }
  return undefined;
}

function isHostedClient(ctx) {
  return !!(ctx && ctx.client && ctx.client.__hostedFor);
}

function isOwner(ctx) {
  if (!ctx || !ctx.author || !ctx.state) return false;
  if (isHostedClient(ctx)) return false;
  return String(ctx.author.id) === String(ctx.state.ownerId || '');
}

function isBuyer(ctx) {
  if (!ctx || !ctx.author || !ctx.state) return false;
  const buyers = ctx.state.buyers;
  if (!buyers || typeof buyers.has !== 'function') return false;
  return buyers.has(String(ctx.author.id));
}

function canSeeCategory(ctx, key) {
  const meta = CATEGORY_META[key];
  if (!meta || !meta.access) return true;
  if (meta.access === 'owner') return isOwner(ctx);
  if (meta.access === 'buyer') return isOwner(ctx) || isBuyer(ctx);
  return true;
}

function footerFor(ctx, extra) {
  const parts = [brandOf(ctx)];
  if (ctx.prefix) parts.push('préfixe ' + ctx.prefix);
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
    else e.setAuthor({ name: String(data.author.name || BRAND_FALLBACK).slice(0, 256), iconURL: data.author.iconURL || data.author.icon_url || undefined, url: data.author.url || undefined });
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
      name: meta.emoji + '  ' + brandOf(ctx) + '  •  ' + meta.label,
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
      description: '> **Utilisation correcte**\n```\n' + text.replace(/^Utilisation\s*:\s*/, '') + '\n```',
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
  const category = command ? command.category : 'utility';
  const meta = metaFor(category);
  const raw = String(text);
  const info = classify(raw);
  const chunks = info ? [info.description] : chunkText(raw, 3900);
  const embeds = chunks.map(function (chunk, index) {
    const page = chunks.length > 1 ? 'Page ' + (index + 1) + '/' + chunks.length : null;
    if (info) {
      return toEmbedBuilder(brandEmbed(ctx, {
        color: info.color,
        author: { name: emoji.warning + '  ' + brandOf(ctx) + '  •  ' + (command ? '+' + command.name : 'Erreur') + '  •  ' + meta.label, iconURL: avatarOf(ctx) },
        title: info.title,
        description: chunk,
        footer: footerFor(ctx, page),
      }, { category: category }));
    }
    return toEmbedBuilder(brandEmbed(ctx, {
      color: meta.color,
      author: { name: meta.emoji + '  ' + brandOf(ctx) + '  •  ' + meta.label + '  •  +' + (command ? command.name : 'commande'), iconURL: avatarOf(ctx) },
      description: chunk,
      footer: footerFor(ctx, page),
    }, { category: category }));
  });
  return { embeds: embeds, components: components || [] };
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
  const message = String(err && err.message ? err.message : err).replace(/`/g, "'").slice(0, 400);
  const data = brandEmbed(ctx, {
    color: 0xEF4444,
    author: { name: emoji.error + '  ' + brandOf(ctx) + '  •  Erreur d\'exécution', iconURL: avatarOf(ctx) },
    title: 'Quelque chose a coincé',
    description: '> **Commande :** `' + ctx.prefix + (command ? command.name : '?') + '`\n> **Erreur :** `' + message + '`\n\nRéessaie ou vérifie l\'utilisation avec `' + ctx.prefix + 'help ' + (command ? command.name : 'help') + '`.',
  }, {});
  return { embeds: [toEmbedBuilder(data)], components: [] };
}

function unknownPayload(ctx, name, suggestion) {
  const desc = 'La commande `' + ctx.prefix + String(name).slice(0, 60) + '` n\'existe pas.' +
    (suggestion ? '\n\n' + emoji.info + ' Tu voulais peut-être dire `' + ctx.prefix + suggestion + '` ?' : '') +
    '\n\nTape `' + ctx.prefix + 'help` pour explorer les ' + ctx.commands.total + ' commandes.';
  const data = brandEmbed(ctx, {
    color: 0xF59E0B,
    author: { name: emoji.utility + '  ' + brandOf(ctx) + '  •  Navigation', iconURL: avatarOf(ctx) },
    title: 'Commande inconnue',
    description: desc,
  }, {});
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('help:home').setLabel("Ouvrir l'aide").setEmoji(emoji.help).setStyle(ButtonStyle.Primary)
  );
  return { embeds: [toEmbedBuilder(data)], components: [row] };
}

function deniedPayload(ctx, kind) {
  const owner = kind === 'owner';
  const meta = metaFor(owner ? 'owner' : 'buyer');
  const data = brandEmbed(ctx, {
    color: meta.color,
    author: { name: meta.emoji + '  ' + brandOf(ctx) + '  •  Accès refusé', iconURL: avatarOf(ctx) },
    title: owner ? 'Zone propriétaire' : 'Accès acheteurs',
    description: owner
      ? '> ' + emoji.rules + ' **Cette commande est réservée au propriétaire du bot.**\n\n' + emoji.info + ' Ton identifiant : `' + (ctx.author ? ctx.author.id : '?') + '`'
      : '> ' + emoji.random + ' **Cette commande est réservée aux acheteurs d\'un bot hébergé.**\n\n' + emoji.info + ' Ton identifiant : `' + (ctx.author ? ctx.author.id : '?') + '`\nContacte le propriétaire pour obtenir ton bot.',
  }, { category: owner ? 'owner' : 'buyer' });
  return { embeds: [toEmbedBuilder(data)], components: [] };
}

function inviteUrl(ctx) {
  const id = ctx.client && ctx.client.user ? ctx.client.user.id : '';
  return id ? 'https://discord.com/api/oauth2/authorize?client_id=' + id + '&permissions=8&scope=bot%20applications.commands' : null;
}

function helpComponents(ctx, selected) {
  const reg = ctx.commands;
  const options = [];
  for (const key of Object.keys(CATEGORY_META)) {
    if (!reg.categories.has(key)) continue;
    if (!canSeeCategory(ctx, key)) continue;
    const meta = CATEGORY_META[key];
    const count = reg.categories.get(key);
    const examples = meta.examples.map(function (e) { return ctx.prefix + e; }).join(' · ');
    let opt = new StringSelectMenuOptionBuilder()
      .setLabel(meta.label + '  •  ' + count)
      .setValue(key)
      .setDescription((count + ' commandes  •  ' + examples).slice(0, 100))
      .setEmoji(meta.emoji);
    if (selected === key) opt = opt.setDefault(true);
    options.push(opt);
  }
  const rows = [];
  if (options.length) {
    const select = new StringSelectMenuBuilder()
      .setCustomId('help:category')
      .setPlaceholder('Explorer les catégories...')
      .addOptions(options);
    rows.push(new ActionRowBuilder().addComponents(select));
  }
  const buttons = [
    new ButtonBuilder().setCustomId('help:home').setLabel('Accueil').setEmoji(emoji.home).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('help:random').setLabel('Aléatoire').setEmoji(emoji.random).setStyle(ButtonStyle.Success),
  ];
  const url = inviteUrl(ctx);
  if (url) {
    buttons.push(new ButtonBuilder().setLabel('Inviter ' + brandOf(ctx)).setEmoji(emoji.rocket).setStyle(ButtonStyle.Link).setURL(url));
  }
  rows.push(new ActionRowBuilder().addComponents(buttons));
  return rows;
}

function wrapCodeList(items, width) {
  const max = width || 64;
  const lines = [];
  let line = '';
  for (const item of items) {
    if (!line) { line = item; continue; }
    if ((line + '  ' + item).length > max) { lines.push(line); line = item; }
    else line += '  ' + item;
  }
  if (line) lines.push(line);
  return lines;
}

function statsLine(ctx) {
  const ping = ctx.client && ctx.client.ws && typeof ctx.client.ws.ping === 'number' ? Math.max(0, Math.round(ctx.client.ws.ping)) : 0;
  let guilds = 0;
  let members = 0;
  try {
    if (ctx.client && ctx.client.guilds && ctx.client.guilds.cache) {
      guilds = ctx.client.guilds.cache.size;
      for (const g of ctx.client.guilds.cache.values()) members += g.memberCount || 0;
    }
  } catch (err) { /* stats indisponibles */ }
  return emoji.online + ' **En ligne**  •  ' + emoji.ping + ' **' + ping + ' ms**  •  ' + emoji.server + ' **' + guilds + ' ' + plural(guilds, 'serveur') + '**  •  ' + emoji.members + ' **' + members + ' ' + plural(members, 'membre') + '**';
}

function helpHome(ctx) {
  const reg = ctx.commands;
  const total = reg.total;
  const brand = brandOf(ctx);
  const fields = [];
  for (const key of Object.keys(CATEGORY_META)) {
    if (!reg.categories.has(key) || !canSeeCategory(ctx, key)) continue;
    const meta = CATEGORY_META[key];
    const count = reg.categories.get(key);
    const ex = meta.examples.slice(0, 2).map(function (e) { return '`' + ctx.prefix + e + '`'; }).join(' ');
    fields.push({ name: meta.emoji + '  ' + meta.label, value: '**' + count + '** commandes\n' + ex, inline: true });
  }
  fields.push({
    name: emoji.info + '  Démarrage rapide',
    value: '`' + ctx.prefix + 'help <commande>` pour une fiche détaillée  •  `' + ctx.prefix + 'search-commands <mot>` pour chercher  •  le menu ci-dessous explore chaque catégorie.',
    inline: false,
  });
  const data = {
    color: 0x7C5CFF,
    author: { name: emoji.sparkles + '  ' + brand + '  •  Centre d\'aide', iconURL: avatarOf(ctx) },
    title: 'Tout ton serveur, en ' + total + ' commandes.',
    description: '### ' + emoji.sparkles + '  Bienvenue dans l\'univers **' + brand + '**\n> **' + total + ' commandes** pour tout faire — un seul préfixe : `' + ctx.prefix + '`\n\n' + statsLine(ctx),
    thumbnail: avatarOf(ctx),
    fields: fields,
    footer: footerFor(ctx),
    timestamp: new Date().toISOString(),
  };
  return { embeds: [toEmbedBuilder(brandEmbed(ctx, data, {}))], components: helpComponents(ctx, null) };
}

function helpCategory(ctx, key) {
  if (!ctx.commands.categories.has(key)) return helpHome(ctx);
  const meta = CATEGORY_META[key] || metaFor(key);
  if (!canSeeCategory(ctx, key)) return deniedPayload(ctx, meta.access);
  const cmds = ctx.commands.list().filter(function (c) { return c.category === key; });
  const items = cmds.map(function (c) { return '`' + ctx.prefix + c.name + '`'; });
  const lines = wrapCodeList(items, 66);
  let description = '### ' + meta.emoji + '  ' + meta.label + '\n> **' + cmds.length + ' ' + plural(cmds.length, 'commande') + '** dans cette catégorie  •  préfixe `' + ctx.prefix + '`\n\n```\n' + lines.join('\n') + '\n```';
  let listTruncated = false;
  while (description.length > 3900 && lines.length > 1) {
    lines.pop();
    listTruncated = true;
    description = '### ' + meta.emoji + '  ' + meta.label + '\n> **' + cmds.length + ' ' + plural(cmds.length, 'commande') + '** dans cette catégorie  •  préfixe `' + ctx.prefix + '`\n\n```\n' + lines.join('\n') + '\n```';
  }
  description += '\n' + (listTruncated ? emoji.warning + ' Liste tronquée — tape `' + ctx.prefix + 'help <commande>` pour une commande précise.' : emoji.info + ' Tape `' + ctx.prefix + 'help <commande>` pour les détails et exemples.');
  const exField = meta.examples.length && ctx.commands.list().some(function (c) { return c.name === meta.examples[0]; })
    ? [{ name: emoji.sparkles + '  Exemples', value: meta.examples.map(function (e) { return '`' + ctx.prefix + e + (ctx.commands.commands && ctx.commands.commands.has(e) ? '' : '') + '`'; }).join('  '), inline: false }]
    : [];
  const data = {
    color: meta.color,
    author: { name: meta.emoji + '  ' + brandOf(ctx) + '  •  ' + meta.label, iconURL: avatarOf(ctx) },
    description: description,
    fields: exField,
    thumbnail: avatarOf(ctx),
    footer: footerFor(ctx),
    timestamp: new Date().toISOString(),
  };
  return { embeds: [toEmbedBuilder(brandEmbed(ctx, data, { category: key }))], components: helpComponents(ctx, key) };
}

function helpCommand(ctx, cmd) {
  const meta = metaFor(cmd.category);
  const usage = ctx.prefix + cmd.name + (cmd.usage ? ' ' + cmd.usage : '');
  const fields = [
    { name: emoji.folder + '  Catégorie', value: meta.emoji + '  ' + meta.label + '  (`' + ctx.prefix + 'help ' + cmd.category + '`)', inline: true },
    { name: emoji.rules + '  Accès', value: meta.access === 'owner' ? 'Réservée au propriétaire' : meta.access === 'buyer' ? 'Réservée aux acheteurs' : 'Tout le monde', inline: true },
  ];
  const aliases = cmd.aliases && cmd.aliases.length ? cmd.aliases.map(function (a) { return '`' + ctx.prefix + a + '`'; }).join('  ') : 'Aucun';
  fields.push({ name: emoji.clipboard + '  Utilisation', value: '```\n' + usage + '\n```', inline: false });
  fields.push({ name: emoji.link + '  Alias', value: aliases, inline: false });
  const data = {
    color: meta.color,
    author: { name: meta.emoji + '  ' + brandOf(ctx) + '  •  ' + meta.label + '  •  Guide de commande', iconURL: avatarOf(ctx) },
    title: ctx.prefix + cmd.name,
    description: '> ' + (cmd.description || 'Aucune description.'),
    fields: fields,
    thumbnail: avatarOf(ctx),
    footer: footerFor(ctx),
    timestamp: new Date().toISOString(),
  };
  return { embeds: [toEmbedBuilder(brandEmbed(ctx, data, { category: cmd.category, command: cmd }))], components: helpComponents(ctx, cmd.category) };
}

function helpRandom(ctx) {
  const pool = ctx.commands.list().filter(function (c) { return canSeeCategory(ctx, c.category); });
  const cmd = pool[Math.floor(Math.random() * pool.length)];
  if (!cmd) return helpHome(ctx);
  return helpCommand(ctx, cmd);
}

function prunePolls(map) {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const [id, poll] of map) {
    if (!poll || poll.createdAt < cutoff) map.delete(id);
  }
}

function buildPollPayload(poll) {
  let yes = 0;
  let no = 0;
  for (const v of poll.votes.values()) { if (v === 'yes') yes++; else no++; }
  const total = yes + no;
  const yesPct = total ? Math.round(yes / total * 100) : 0;
  const noPct = total ? 100 - yesPct : 0;
  const barLen = 16;
  const yesBars = total ? Math.round(barLen * yes / total) : 0;
  const bar = emoji.online.repeat(yesBars) + emoji.offline.repeat(Math.max(0, barLen - yesBars));
  const brand = poll.brand || BRAND_FALLBACK;
  const data = {
    color: poll.kind === 'quick' ? 0x22D3EE : 0xEC4899,
    author: { name: emoji.stats + '  ' + brand + '  •  Sondage en direct', iconURL: poll.avatar },
    title: poll.kind === 'quick' ? emoji.ping + '  Vrai ou faux ?' : emoji.vote + '  Sondage',
    description: '### ' + emoji.speech + '  ' + poll.question + '\n\n' + bar + '\n\n' + emoji.check + ' **' + poll.yesLabel + '**  •  **' + yesPct + '%**  •  ' + yes + ' ' + plural(yes, 'vote') + '\n' + emoji.cross + ' **' + poll.noLabel + '**  •  **' + noPct + '%**  •  ' + no + ' ' + plural(no, 'vote'),
    footer: { text: emoji.vote + '  Clique sur un bouton pour voter  •  ' + total + ' ' + plural(total, 'vote') + '  •  Proposé par ' + poll.authorName, iconURL: poll.avatar },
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
    brand: brandOf(ctx),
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
  brandOf,
  isOwner,
  isBuyer,
  canSeeCategory,
  toEmbedBuilder,
  brandEmbed,
  renderString,
  renderResult,
  errorPayload,
  unknownPayload,
  deniedPayload,
  helpComponents,
  helpHome,
  helpCategory,
  helpCommand,
  helpRandom,
  createPoll,
  buildPollPayload,
  prunePolls,
};

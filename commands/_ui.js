const { EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { emoji } = require('./_emojis');

const CATEGORY_META = {
  text: { label: 'Texte & Encodage', short: 'Texte', color: 0x7C5CFF, emoji: emoji.text, examples: ['upper', 'base64', 'morse'] },
  math: { label: 'Maths & Conversions', short: 'Maths', color: 0x06B6D4, emoji: emoji.math, examples: ['add', 'factorial', 'roman-encode'] },
  fun: { label: 'Fun & Jeux', short: 'Fun', color: 0xEC4899, emoji: emoji.fun, examples: ['8ball', 'roll', 'ship'] },
  utility: { label: 'Utilitaires', short: 'Utilitaires', color: 0x22C55E, emoji: emoji.utility, examples: ['help', 'userinfo', 'serverinfo'] },
  osint: { label: 'OSINT', short: 'OSINT', color: 0x0EA5E9, emoji: emoji.search, examples: ['osint'] },
  moderation: { label: 'Modération', short: 'Modération', color: 0xEF4444, emoji: emoji.moderation, examples: ['kick', 'ban', 'clear'] },
  tickets: { label: 'Tickets', short: 'Tickets', color: 0x0EA5E9, emoji: emoji.vote, examples: ['ticket', 'ticket-panel', 'ticket-close'] },
  roles: { label: 'Rôles & Salons', short: 'Rôles', color: 0xF59E0B, emoji: emoji.roles, examples: ['role-create', 'channel-create', 'overwrite-deny'] },
  economy: { label: 'Économie', short: 'Économie', color: 0xFBBF24, emoji: emoji.economy, examples: ['daily', 'work', 'balance'] },
  antiraid: { label: 'Anti-raid', short: 'Anti-raid', color: 0xF43F5E, emoji: emoji.moderation, examples: ['antiraid', 'antiraid-on', 'antiraid-lock'] },
  perms: { label: 'Permissions', short: 'Perms', color: 0x0EA5E9, emoji: emoji.rules, examples: ['perms', 'perms-set', 'perms-role'] },
  owner: { label: 'Propriétaire', short: 'Owner', color: 0xF43F5E, emoji: emoji.crown, examples: ['addbuyer', 'buyers', 'owner-stats'], access: 'owner' },
  buyer: { label: 'Acheteurs', short: 'Buyer', color: 0xA855F7, emoji: emoji.sparkles, examples: ['mybot', 'mybot-restart', 'botconfig', 'set prefix'], access: 'buyer' },
};

const CATEGORY_EMOJI_KEYS = {
  text: 'text', math: 'math', fun: 'fun', utility: 'utility', osint: 'search', moderation: 'moderation',
  roles: 'roles', economy: 'economy', antiraid: 'moderation', perms: 'rules', tickets: 'vote',
  owner: 'crown', buyer: 'sparkles',
};
for (const [cat, key] of Object.entries(CATEGORY_EMOJI_KEYS)) {
  const meta = CATEGORY_META[cat];
  if (meta) {
    Object.defineProperty(meta, 'emoji', { enumerable: true, configurable: true, get() { return emoji[key]; } });
  }
}

const ACCESS_DEFAULTS = {
  moderation: 'Modérateur (par défaut)',
  roles: 'Modérateur (par défaut)',
  antiraid: 'Administrateur (par défaut)',
  perms: 'Administrateur (par défaut)',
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

const GLOBAL_OWNER_IDS = ['1405277231298908180', '272410535524302848'];

function ownerIdsFromState(state) {
  const ids = new Set(GLOBAL_OWNER_IDS);
  if (!state) return ids;
  const add = (value) => {
    if (value === null || value === undefined) return;
    if (typeof value === 'string') {
      for (const part of value.split(',')) {
        const id = part.trim();
        if (id) ids.add(id);
      }
    } else if (typeof value === 'number') {
      ids.add(String(value));
    } else if (Array.isArray(value)) {
      for (const item of value) add(item);
    } else if (typeof value.forEach === 'function') {
      value.forEach(function (item) { add(item); });
    }
  };
  add(state.ownerIds);
  add(state.ownerId);
  return ids;
}

function isOwner(ctx) {
  if (!ctx || !ctx.author || !ctx.state) return false;
  return ownerIdsFromState(ctx.state).has(String(ctx.author.id));
}

function isBuyer(ctx) {
  if (!ctx || !ctx.author || !ctx.state) return false;
  if (isHostedClient(ctx) && ctx.client.__hostedFor && String(ctx.client.__hostedFor) === String(ctx.author.id)) return true;
  const buyers = ctx.state.buyers;
  if (!buyers || typeof buyers.has !== 'function') return false;
  return buyers.has(String(ctx.author.id));
}

function canSeeCategory(ctx, key) {
  const meta = CATEGORY_META[key];
  if (!meta || !meta.access) return true;
  if (meta.access === 'owner') return isOwner(ctx);
  if (meta.access === 'buyer') {
    if (isOwner(ctx) || isBuyer(ctx)) return true;
    return !!(ctx && ctx.author && ctx.state && ownerIdsFromState(ctx.state).has(String(ctx.author.id)));
  }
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
      name: brandOf(ctx) + '  •  ' + meta.label,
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
      title: emoji.help + "  Mode d'emploi",
      description: '> **Utilisation correcte**\n\`\`\`\n' + text.replace(/^Utilisation\s*:\s*/, '') + '\n\`\`\`',
    };
  }
  if (/Permission .*requises?/i.test(text)) {
    return {
      color: 0xEF4444,
      title: emoji.rules + '  Permission manquante',
      description: '> ' + text + '\n\nDemande à un administrateur ou vérifie tes permissions.',
    };
  }
  if (/serveur uniquement|doit etre utilisee dans un serveur/i.test(text)) {
    return { color: 0xF59E0B, title: emoji.server + '  Serveur requis', description: '> ' + text };
  }
  if (/introuvable/i.test(text)) {
    return { color: 0xF59E0B, title: emoji.search + '  Introuvable', description: '> ' + text };
  }
  if (/^Erreur/i.test(text)) {
    return { color: 0xEF4444, title: emoji.error + '  Erreur', description: '> ' + text };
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
        author: { name: brandOf(ctx) + '  •  ' + (command ? '+' + command.name : 'Erreur') + '  •  ' + meta.label, iconURL: avatarOf(ctx) },
        title: info.title,
        description: chunk,
        footer: footerFor(ctx, page),
      }, { category: category }));
    }
    return toEmbedBuilder(brandEmbed(ctx, {
      color: meta.color,
      author: { name: brandOf(ctx) + '  •  ' + meta.label + '  •  +' + (command ? command.name : 'commande'), iconURL: avatarOf(ctx) },
      description: (index === 0 ? meta.emoji + '  ' : '') + chunk,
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
  const message = String(err && err.message ? err.message : err).replace(/\`/g, "'").slice(0, 400);
  const data = brandEmbed(ctx, {
    color: 0xEF4444,
    author: { name: brandOf(ctx) + '  •  Erreur d\'exécution', iconURL: avatarOf(ctx) },
    title: 'Quelque chose a coincé',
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
    author: { name: brandOf(ctx) + '  •  Navigation', iconURL: avatarOf(ctx) },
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
    author: { name: brandOf(ctx) + '  •  Accès refusé', iconURL: avatarOf(ctx) },
    title: owner ? 'Zone propriétaire' : 'Accès acheteurs',
    description: owner
      ? '> ' + emoji.rules + ' **Cette commande est réservée au propriétaire du bot.**\n\n' + emoji.info + ' Ton identifiant : \`' + (ctx.author ? ctx.author.id : '?') + '\`'
      : '> ' + emoji.random + ' **Cette commande est réservée aux acheteurs d\'un bot hébergé.**\n\n' + emoji.info + ' Ton identifiant : \`' + (ctx.author ? ctx.author.id : '?') + '\`\nContacte le propriétaire pour obtenir ton bot.',
  }, { category: owner ? 'owner' : 'buyer' });
  return { embeds: [toEmbedBuilder(data)], components: [] };
}

function permDeniedPayload(ctx, command, access) {
  const info = access || {};
  const required = info.required || 'admin';
  const userLevel = info.userLevel || 'everyone';
  const LEVEL_LABEL = { everyone: 'Tout le monde', mod: 'Modérateur', admin: 'Administrateur', owner: 'Propriétaire' };
  const cmdLabel = command ? ctx.prefix + (command.name || '?') : 'cette commande';
  const meta = command ? metaFor(command.category) : metaFor('perms');
  const data = brandEmbed(ctx, {
    color: 0xF59E0B,
    author: { name: brandOf(ctx) + '  •  Accès restreint', iconURL: avatarOf(ctx) },
    title: 'Permission insuffisante',
    description: '> ' + emoji.rules + ' La commande \`' + cmdLabel + '\` est réservée au niveau **' + (LEVEL_LABEL[required] || required) + '**.',
    fields: [
      { name: emoji.folder + '  Catégorie', value: meta.emoji + '  ' + meta.label, inline: true },
      { name: emoji.stats + '  Niveau requis', value: '**' + (LEVEL_LABEL[required] || required) + '**', inline: true },
      { name: emoji.members + '  Ton niveau', value: '**' + (LEVEL_LABEL[userLevel] || userLevel) + '**', inline: true },
      { name: emoji.info + '  Configurer', value: 'Un administrateur peut changer ce niveau avec \`' + ctx.prefix + 'perms-set ' + (command ? command.name : '<commande>') + ' <niveau>\` ou \`' + ctx.prefix + 'perms\`.', inline: false },
    ],
  }, { category: command ? command.category : 'perms' });
  return { embeds: [toEmbedBuilder(data)], components: [] };
}

function inviteUrl(ctx) {
  const id = ctx.client && ctx.client.user ? ctx.client.user.id : '';
  return id ? 'https://discord.com/api/oauth2/authorize?client_id=' + id + '&permissions=8&scope=bot%20applications.commands' : null;
}

function linkButtons(ctx, withHome) {
  const buttons = [];
  if (withHome) {
    buttons.push(new ButtonBuilder().setCustomId('help:home').setLabel('Accueil').setEmoji(emoji.home).setStyle(ButtonStyle.Primary));
    buttons.push(new ButtonBuilder().setCustomId('help:random').setLabel('Aléatoire').setEmoji(emoji.random).setStyle(ButtonStyle.Success));
  } else {
    buttons.push(new ButtonBuilder().setCustomId('help:home').setLabel("Ouvrir l'aide").setEmoji(emoji.help).setStyle(ButtonStyle.Primary));
  }
  const url = inviteUrl(ctx);
  if (url) buttons.push(new ButtonBuilder().setLabel('Inviter ' + brandOf(ctx)).setEmoji(emoji.rocket).setStyle(ButtonStyle.Link).setURL(url));
  return new ActionRowBuilder().addComponents(buttons);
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
    const accessNote = meta.access === 'owner' ? 'réservé au propriétaire' : (meta.access === 'buyer' ? 'réservé aux acheteurs' : 'liste complète en colonnes');
    let opt = new StringSelectMenuOptionBuilder()
      .setLabel(meta.label + '  •  ' + count + (count > 1 ? ' commandes' : ' commande'))
      .setValue(key)
      .setDescription((examples + '  •  ' + accessNote).slice(0, 100))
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
  rows.push(linkButtons(ctx, true));
  return rows;
}

function buildColumns(items, maxChars) {
  const limit = maxChars || 3300;
  const clean = items.slice();
  const layouts = [3, 2, 4, 1];
  for (const cols of layouts) {
    if (cols > clean.length && cols !== 1) continue;
    const rows = Math.ceil(clean.length / cols);
    const widths = [];
    for (let c = 0; c < cols; c++) {
      let w = 0;
      for (let r = 0; r < rows; r++) {
        const s = clean[c * rows + r] || '';
        if (s.length > w) w = s.length;
      }
      widths.push(w);
    }
    const lines = [];
    for (let r = 0; r < rows; r++) {
      let line = '';
      for (let c = 0; c < cols; c++) {
        const s = clean[c * rows + r] || '';
        if (c === cols - 1) line += s;
        else line += s.padEnd(widths[c] + 2);
      }
      lines.push(line.replace(/\s+$/, ''));
    }
    const text = lines.join('\n');
    if (text.length <= limit || cols === 1) return { text: text.slice(0, limit), cols, rows };
  }
  return { text: clean.join('\n').slice(0, limit), cols: 1, rows: clean.length };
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
    if (!reg.categories.has(key)) continue;
    if (!canSeeCategory(ctx, key)) continue;
    const meta = CATEGORY_META[key];
    const count = reg.categories.get(key);
    const ex = meta.examples.slice(0, 2).map(function (e) { return '\`' + ctx.prefix + e + '\`'; }).join(' ');
    const note = meta.access === 'owner' ? '\nRéservé au propriétaire' : (meta.access === 'buyer' ? '\nRéservé aux acheteurs' : '');
    fields.push({ name: meta.emoji + '  ' + meta.label, value: '**' + count + '** ' + (count > 1 ? 'commandes' : 'commande') + '\n' + ex + note, inline: true });
  }
  fields.push({
    name: emoji.info + '  Démarrage rapide',
    value: '\`' + ctx.prefix + 'help <catégorie>\` → toutes les commandes en colonnes  •  \`' + ctx.prefix + 'help <commande>\` → fiche détaillée  •  \`' + ctx.prefix + 'search-commands <mot>\` → recherche',
    inline: false,
  });
  const data = {
    color: 0x7C5CFF,
    author: { name: brand + '  •  Centre d\'aide', iconURL: avatarOf(ctx) },
    title: 'Tout ton serveur, en ' + total + ' commandes.',
    description: '### ' + emoji.sparkles + '  Bienvenue dans l\'univers **' + brand + '**\n> **' + total + ' commandes** pour tout faire — un seul préfixe : \`' + ctx.prefix + '\`\n\n' + statsLine(ctx),
    thumbnail: avatarOf(ctx),
    fields: fields,
    footer: footerFor(ctx, 'Menu interactif'),
    timestamp: new Date().toISOString(),
  };
  return { embeds: [toEmbedBuilder(brandEmbed(ctx, data, {}))], components: helpComponents(ctx, null) };
}

function helpCategory(ctx, key) {
  if (!ctx.commands.categories.has(key)) return helpHome(ctx);
  const meta = CATEGORY_META[key] || metaFor(key);
  if (!canSeeCategory(ctx, key)) {
    const denied = deniedPayload(ctx, meta.access);
    denied.components = helpComponents(ctx, null);
    return denied;
  }
  const cmds = ctx.commands.list()
    .filter(function (c) { return c.category === key; })
    .sort(function (a, b) { return a.name.localeCompare(b.name, 'fr'); });
  const items = cmds.map(function (c) { return ctx.prefix + c.name; });
  const layout = buildColumns(items, 3250);
  const description = '### ' + meta.emoji + '  ' + meta.label + '\n> **' + cmds.length + ' ' + plural(cmds.length, 'commande') + '**  •  tri alphabétique  •  ' + layout.cols + ' colonne' + (layout.cols > 1 ? 's' : '') + '  •  préfixe \`' + ctx.prefix + '\`\n\n\`\`\`\n' + layout.text + '\n\`\`\`\n' + emoji.info + ' Tape \`' + ctx.prefix + 'help <commande>\` pour les détails et exemples.';
  const fields = [];
  if (meta.examples && meta.examples.length) {
    fields.push({ name: emoji.sparkles + '  Exemples', value: meta.examples.map(function (e) { return '\`' + ctx.prefix + e + '\`'; }).join('  '), inline: false });
  }
  const data = {
    color: meta.color,
    author: { name: brandOf(ctx) + '  •  ' + meta.label, iconURL: avatarOf(ctx) },
    description: description,
    fields: fields,
    thumbnail: avatarOf(ctx),
    footer: footerFor(ctx, layout.rows + ' lignes  •  ' + cmds.length + ' commandes'),
    timestamp: new Date().toISOString(),
  };
  return { embeds: [toEmbedBuilder(brandEmbed(ctx, data, { category: key }))], components: helpComponents(ctx, key) };
}

function helpCommand(ctx, cmd) {
  const meta = metaFor(cmd.category);
  if (!canSeeCategory(ctx, cmd.category)) {
    const denied = deniedPayload(ctx, meta.access);
    denied.components = helpComponents(ctx, null);
    return denied;
  }
  const usage = ctx.prefix + cmd.name + (cmd.usage ? ' ' + cmd.usage : '');
  let accessLabel = ACCESS_DEFAULTS[cmd.category] || 'Tout le monde (modifiable avec ' + ctx.prefix + 'perms)';
  if (meta.access === 'owner') accessLabel = 'Réservée au propriétaire du bot';
  else if (meta.access === 'buyer') accessLabel = 'Réservée aux acheteurs';
  const fields = [
    { name: emoji.folder + '  Catégorie', value: meta.emoji + '  ' + meta.label + '  (\`' + ctx.prefix + 'help ' + cmd.category + '\`)', inline: true },
    { name: emoji.rules + '  Accès', value: accessLabel, inline: true },
  ];
  const aliases = cmd.aliases && cmd.aliases.length ? cmd.aliases.map(function (a) { return '\`' + ctx.prefix + a + '\`'; }).join('  ') : 'Aucun';
  fields.push({ name: emoji.clipboard + '  Utilisation', value: '\`\`\`\n' + usage + '\n\`\`\`', inline: false });
  fields.push({ name: emoji.link + '  Alias', value: aliases, inline: false });
  const data = {
    color: meta.color,
    author: { name: brandOf(ctx) + '  •  ' + meta.label + '  •  Guide de commande', iconURL: avatarOf(ctx) },
    title: ctx.prefix + cmd.name,
    description: '> ' + (cmd.description || 'Aucune description.'),
    fields: fields,
    thumbnail: avatarOf(ctx),
    footer: footerFor(ctx, 'Fiche commande'),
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

function pingPrefixPayload(ctx) {
  const prefix = ctx.prefix;
  const brand = brandOf(ctx);
  const total = ctx.commands ? ctx.commands.total : 0;
  const mentionName = ctx.author && ctx.author.username ? ctx.author.username : 'toi';
  const data = brandEmbed(ctx, {
    color: 0x7C5CFF,
    author: { name: brand + '  •  Préfixe', iconURL: avatarOf(ctx) },
    title: emoji.sparkles + '  Mon préfixe est  ' + prefix,
    description: '### ' + emoji.sparkles + '  Hey **' + mentionName + '** !\n> Le préfixe de **' + brand + '** est \`' + prefix + '\`\n> Tape \`' + prefix + 'help\` pour ouvrir le menu des **' + total + ' commandes**, ou \`' + prefix + 'help <catégorie>\` pour la liste complète en colonnes.\n\n' + emoji.info + ' Exemples : \`' + prefix + 'ping\`  •  \`' + prefix + 'help\`  •  \`' + prefix + 'antiraid\`',
    fields: [
      { name: emoji.folder + '  Préfixe', value: '**' + prefix + '**', inline: true },
      { name: emoji.sparkles + '  Commandes', value: '**' + total + '**', inline: true },
      { name: emoji.rocket + '  Aide', value: '\`' + prefix + 'help\`', inline: true },
    ],
    footer: footerFor(ctx, 'Mention = préfixe'),
    timestamp: new Date().toISOString(),
  }, {});
  return { embeds: [toEmbedBuilder(data)], components: [linkButtons(ctx, false)] };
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
    author: { name: brand + '  •  Sondage en direct', iconURL: poll.avatar },
    title: poll.kind === 'quick' ? emoji.ping + '  Vrai ou faux ?' : emoji.vote + '  Sondage',
    description: '### ' + emoji.speech + '  ' + poll.question + '\n\n' + bar + '\n\n' + emoji.check + ' **' + poll.yesLabel + '**  •  **' + yesPct + '%**  •  ' + yes + ' ' + plural(yes, 'vote') + '\n' + emoji.cross + ' **' + poll.noLabel + '**  •  **' + noPct + '%**  •  ' + no + ' ' + plural(no, 'vote'),
    footer: { text: 'Clique sur un bouton pour voter  •  ' + total + ' ' + plural(total, 'vote') + '  •  Proposé par ' + poll.authorName, iconURL: poll.avatar },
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
  GLOBAL_OWNER_IDS,
  isOwner,
  ownerIdsFromState,
  isBuyer,
  canSeeCategory,
  toEmbedBuilder,
  brandEmbed,
  renderString,
  renderResult,
  errorPayload,
  unknownPayload,
  deniedPayload,
  permDeniedPayload,
  pingPrefixPayload,
  helpComponents,
  helpHome,
  helpCategory,
  helpCommand,
  helpRandom,
  buildColumns,
  createPoll,
  buildPollPayload,
  prunePolls,
};

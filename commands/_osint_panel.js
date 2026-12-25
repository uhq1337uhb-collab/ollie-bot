const {
  ActionRowBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const crypto = require('crypto');
const { emoji } = require('./_emojis');
const ui = require('./_ui');
const osintActions = require('../lib/osint-actions');

const TICK = String.fromCharCode(96);
const SEARCH_TTL_MS = 15 * 60 * 1000;
const SEARCH_CACHE_MAX = 400;
const searchCache = new Map();

function rememberSearch(key, values) {
  const now = Date.now();
  for (const [tok, entry] of searchCache) {
    if (now - entry.ts > SEARCH_TTL_MS) searchCache.delete(tok);
  }
  while (searchCache.size >= SEARCH_CACHE_MAX) {
    const oldest = searchCache.keys().next().value;
    if (oldest === undefined) break;
    searchCache.delete(oldest);
  }
  const token = crypto.randomBytes(4).toString('hex');
  searchCache.set(token, { key, values: Object.assign({}, values), ts: now });
  return token;
}

function recallSearch(token) {
  const entry = searchCache.get(token);
  if (!entry) return null;
  if (Date.now() - entry.ts > SEARCH_TTL_MS) {
    searchCache.delete(token);
    return null;
  }
  entry.ts = Date.now();
  return entry;
}

const OSINT_MODULES = {
  person: {
    label: 'Recherche personne',
    emojiKey: 'search',
    description: 'Recherche par prénom, nom, date de naissance, ville, téléphone, email, adresse, NIR, IBAN...',
    fieldsLine: 'Prénom  •  Nom  •  Date de naissance / année  •  Ville  •  Autres critères',
    criteria: 'Prénom, nom, date de naissance, ville, ville de naissance, code postal, adresse, téléphone, email, pseudo, NIR, IBAN, BIC, VIN, genre',
    extrasHint: 'telephone=0612345678 email=jean@example.com cp=75001 nir=... iban=...',
  },
  social: {
    label: 'Profils sociaux',
    emojiKey: 'members',
    description: 'Profils publics et réseaux sociaux.',
    fieldsLine: 'Prénom  •  Nom  •  Année / date de naissance  •  Ville  •  Autres critères',
    criteria: 'Prénom, nom, année ou date de naissance, ville, profession, nom de naissance',
    extrasHint: 'profession=... nomnaissance=...',
  },
  family: {
    label: 'Entourage familial',
    emojiKey: 'home',
    description: 'Famille, foyer et entourage d\'une personne.',
    fieldsLine: 'Prénom  •  Nom  •  Date de naissance  •  Ville  •  Autres critères',
    criteria: 'Prénom, nom, date de naissance, ville, ville de naissance, code postal, profondeur, maximum de membres',
    extrasHint: 'ville_naissance=... cp=... profondeur=2 max=60',
  },
};

function moduleEmoji(key) {
  const mod = OSINT_MODULES[key] || {};
  return emoji[mod.emojiKey] || emoji.search;
}

function getModule(key) {
  return OSINT_MODULES[key] || null;
}

function encodeValue(value) {
  return encodeURIComponent(String(value == null ? '' : value).trim());
}

function buildQueryFromFields(key, values) {
  const mod = getModule(key);
  if (!mod) return '';
  const tokens = [];
  const prenom = String(values.prenom || '').trim();
  const nom = String(values.nom || '').trim();
  const naissance = String(values.naissance || '').trim();
  const ville = String(values.ville || '').trim();
  const extras = String(values.extras || '').trim();
  if (prenom) tokens.push('prenom=' + encodeValue(prenom));
  if (nom) tokens.push('nom=' + encodeValue(nom));
  if (naissance) {
    if (key === 'social') {
      const dateKey = /^\d{4}$/.test(naissance) ? 'annee' : 'date';
      tokens.push(dateKey + '=' + encodeValue(naissance));
    } else {
      tokens.push('date_naissance=' + encodeValue(naissance));
    }
  }
  if (ville) tokens.push('ville=' + encodeValue(ville));
  if (extras) tokens.push(extras);
  return tokens.join(' ').trim();
}

function buildFormModal(key) {
  const mod = getModule(key);
  if (!mod) return null;
  const modal = new ModalBuilder()
    .setCustomId('osint:modal:' + key)
    .setTitle(('OSINT — ' + mod.label).slice(0, 45));
  const fields = [
    { id: 'prenom', label: 'Prénom', placeholder: 'JEAN', style: TextInputStyle.Short, max: 100 },
    { id: 'nom', label: 'Nom', placeholder: 'DUPONT', style: TextInputStyle.Short, max: 100 },
    { id: 'naissance', label: 'Date de naissance ou année', placeholder: '1985-05-12 ou 1985', style: TextInputStyle.Short, max: 100 },
    { id: 'ville', label: 'Ville', placeholder: 'Paris', style: TextInputStyle.Short, max: 100 },
    { id: 'extras', label: 'Autres critères (clé=valeur)', placeholder: String(mod.extrasHint || '').slice(0, 100), style: TextInputStyle.Paragraph, max: 250 },
  ];
  for (const f of fields) {
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(f.id)
        .setLabel(f.label.slice(0, 45))
        .setPlaceholder(f.placeholder.slice(0, 100))
        .setStyle(f.style)
        .setRequired(false)
        .setMaxLength(f.max)
    ));
  }
  return modal;
}

function panelData(ctx, selectedKey, note) {
  const selected = getModule(selectedKey);
  const fields = [];
  if (selected) {
    fields.push(
      { name: emoji.folder + '  Champs du formulaire', value: selected.fieldsLine, inline: false },
      { name: emoji.clipboard + '  Critères disponibles', value: selected.criteria, inline: false }
    );
  } else {
    for (const key of Object.keys(OSINT_MODULES)) {
      const mod = OSINT_MODULES[key];
      fields.push({ name: moduleEmoji(key) + '  ' + mod.label, value: mod.description + '\n' + mod.fieldsLine, inline: true });
    }
  }
  if (note) fields.push({ name: note.title || (emoji.info + '  Info'), value: String(note.text || '').slice(0, 1000), inline: false });
  const description = selected
    ? '### ' + moduleEmoji(selectedKey) + '  ' + selected.label + '\n> ' + selected.description + '\n> Choisis ce module dans le menu pour ouvrir le formulaire (prénom, nom, date de naissance, ville, autres critères).'
    : '### ' + emoji.search + '  Centre OSINT\n> Choisis un type de recherche dans le menu ci-dessous : le formulaire s\'ouvre directement pour saisir prénom, nom, date de naissance, ville et autres critères.';
  const embed = {
    color: 0x0EA5E9,
    author: {
      name: (ctx.client && ctx.client.user ? ctx.client.user.username : 'Supermacy') + '  •  OSINT',
      iconURL: ctx.client && ctx.client.user && typeof ctx.client.user.displayAvatarURL === 'function' ? ctx.client.user.displayAvatarURL() : undefined,
    },
    title: selected ? moduleEmoji(selectedKey) + '  ' + selected.label : emoji.search + '  Panneau OSINT',
    description,
    fields,
    footer: { text: 'Sélecteur OSINT  •  préfixe ' + ctx.prefix + '  •  ' + Object.keys(OSINT_MODULES).length + ' modules' },
  };
  const options = Object.keys(OSINT_MODULES).map((key) => {
    const mod = OSINT_MODULES[key];
    let opt = new StringSelectMenuOptionBuilder()
      .setLabel(mod.label)
      .setValue(key)
      .setDescription(String(mod.description || '').slice(0, 100))
      .setEmoji(moduleEmoji(key));
    if (selectedKey === key) opt = opt.setDefault(true);
    return opt;
  });
  const select = new StringSelectMenuBuilder()
    .setCustomId('osint:select')
    .setPlaceholder('Choisir une recherche OSINT...')
    .addOptions(options);
  const actionKey = selected ? selectedKey : 'person';
  const actionBtn = new ButtonBuilder()
    .setCustomId('osint:run:' + actionKey)
    .setLabel('Formulaire ' + (getModule(actionKey) ? getModule(actionKey).label.toLowerCase() : 'personne'))
    .setEmoji(moduleEmoji(actionKey))
    .setStyle(ButtonStyle.Primary);
  const homeBtn = new ButtonBuilder()
    .setCustomId('osint:home')
    .setLabel('Accueil')
    .setEmoji(emoji.home)
    .setStyle(ButtonStyle.Secondary);
  const rows = [
    new ActionRowBuilder().addComponents(select),
    new ActionRowBuilder().addComponents(actionBtn, homeBtn),
  ];
  return { embed, components: rows };
}

function backRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('osint:home')
      .setLabel('Retour au panneau OSINT')
      .setEmoji(emoji.search)
      .setStyle(ButtonStyle.Secondary)
  );
}

function buildPaginationRow(pagination) {
  if (!pagination || !pagination.token) return null;
  const pages = Math.max(1, Number(pagination.pages) || 1);
  const cur = Math.min(pages, Math.max(1, Number(pagination.page) || 1));
  const token = pagination.token;
  const row = new ActionRowBuilder();
  row.addComponents(
    new ButtonBuilder()
      .setCustomId('osint:page:' + token + ':' + Math.max(1, cur - 1))
      .setLabel('Précédent')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(cur <= 1)
  );
  let start = Math.max(1, cur - 1);
  const end = Math.min(pages, start + 2);
  start = Math.max(1, Math.min(start, end - 2));
  for (let n = start; n <= end; n++) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId('osint:page:' + token + ':' + n)
        .setLabel(String(n))
        .setStyle(n === cur ? ButtonStyle.Primary : ButtonStyle.Secondary)
    );
  }
  row.addComponents(
    new ButtonBuilder()
      .setCustomId('osint:page:' + token + ':' + Math.min(pages, cur + 1))
      .setLabel('Suivant')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(cur >= pages)
  );
  return row;
}

function resultPayload(ctx, raw) {
  const payload = ui.renderResult(ctx, { name: 'osint', category: 'osint' }, raw) || {};
  const components = [];
  if (raw && raw.pagination) {
    const navRow = buildPaginationRow(raw.pagination);
    if (navRow) components.push(navRow);
  }
  components.push(backRow());
  return { embeds: payload.embeds || [], components };
}

async function runSearch(key, values, ctx, options) {
  const opts = options || {};
  let raw;
  if (key === 'person') raw = await osintActions.searchPerson(values, ctx, opts);
  else if (key === 'social') raw = await osintActions.searchSocial(values, ctx, opts);
  else if (key === 'family') raw = await osintActions.searchFamily(values, ctx, opts);
  else raw = { embed: { color: 0xEF4444, title: emoji.error + '  Module inconnu', description: '> Choisis une recherche dans le menu.' } };
  if (raw && raw.pagination && opts.token) raw.pagination.token = opts.token;
  return raw;
}

async function safeUpdate(interaction, payload) {
  try {
    await interaction.update(payload);
    return;
  } catch (err) {
    if (!interaction.replied && !interaction.deferred) {
      try { await interaction.reply(Object.assign({}, payload, { ephemeral: true })); return; } catch (replyErr) { /* deja repondu */ }
    }
    try { await interaction.editReply(payload); } catch (editErr) { /* interaction expiree */ }
  }
}

async function deferUpdate(interaction) {
  try {
    if (interaction.deferred) return true;
    if (typeof interaction.isModalSubmit === 'function' && interaction.isModalSubmit()) return false;
    if (typeof interaction.deferUpdate === 'function') {
      await interaction.deferUpdate();
      return true;
    }
  } catch (err) { /* pas de defer update possible */ }
  return false;
}

async function deferReply(interaction) {
  try {
    if (interaction.deferred || interaction.replied) return true;
    if (typeof interaction.deferReply === 'function') {
      await interaction.deferReply();
      return true;
    }
  } catch (err) { /* pas de defer reply possible */ }
  return false;
}

async function finishPayload(interaction, payload, deferred) {
  if (deferred) {
    try { await interaction.editReply(payload); return; } catch (err) { /* fallback */ }
  }
  await safeUpdate(interaction, payload);
}

async function handleInteraction(client, interaction, state) {
  const customId = String(interaction && interaction.customId ? interaction.customId : '');
  if (!customId.startsWith('osint:')) return false;
  const parts = customId.split(':');
  const action = parts[1];
  const key = parts[2];
  const hostedEntry = client && client.__hostedEntry ? client.__hostedEntry : null;
  const prefix = (hostedEntry && hostedEntry.prefix) || (state && state.prefix) || '+';
  const ctx = {
    client,
    state,
    prefix,
    author: interaction.user,
    guild: interaction.guild || null,
    channel: interaction.channel || null,
  };
  const panelPayload = (selectedKey, note) => ui.renderResult(ctx, { name: 'osint', category: 'osint' }, panelData(ctx, selectedKey, note));
  let deferred = false;
  try {
    if (action === 'select' && typeof interaction.isStringSelectMenu === 'function' && interaction.isStringSelectMenu()) {
      const selectedKey = Array.isArray(interaction.values) ? interaction.values[0] : null;
      const mod = getModule(selectedKey);
      if (!mod) {
        await safeUpdate(interaction, panelPayload(null, { title: emoji.warning + '  Module inconnu', text: 'Choisis une recherche dans le menu.' }));
        return true;
      }
      const modal = buildFormModal(selectedKey);
      if (!modal) return true;
      await interaction.showModal(modal);
      return true;
    }
    if (action === 'home') {
      await safeUpdate(interaction, panelPayload(null, null));
      return true;
    }
    if (action === 'page' && typeof interaction.isButton === 'function' && interaction.isButton()) {
      deferred = await deferUpdate(interaction);
      const token = parts[2];
      const wantedPage = parseInt(parts[3], 10) || 1;
      const cached = recallSearch(token);
      if (!cached) {
        await finishPayload(interaction, resultPayload(ctx, { embed: { color: 0xEF4444, title: emoji.error + '  Recherche expirée', description: '> Relance la recherche OSINT pour obtenir de nouvelles pages.' } }), deferred);
        return true;
      }
      const raw = await runSearch(cached.key, cached.values, ctx, { page: wantedPage, token });
      await finishPayload(interaction, resultPayload(ctx, raw), deferred);
      return true;
    }
    if (action === 'run') {
      const mod = getModule(key);
      if (!mod) {
        await safeUpdate(interaction, panelPayload(null, { title: emoji.warning + '  Module inconnu', text: 'Choisis une recherche dans le menu.' }));
        return true;
      }
      const modal = buildFormModal(key);
      if (!modal) return true;
      await interaction.showModal(modal);
      return true;
    }
    if (action === 'modal' && typeof interaction.isModalSubmit === 'function' && interaction.isModalSubmit()) {
      const mod = getModule(key);
      if (!mod) return true;
      const getter = interaction.fields && typeof interaction.fields.getTextInputValue === 'function'
        ? (id) => { try { return interaction.fields.getTextInputValue(id) || ''; } catch (e) { return ''; } }
        : () => '';
      const values = {
        prenom: getter('prenom'),
        nom: getter('nom'),
        naissance: getter('naissance'),
        ville: getter('ville'),
        extras: getter('extras'),
      };
      const query = buildQueryFromFields(key, values);
      if (!query) {
        await safeUpdate(interaction, panelPayload(key, { title: emoji.warning + '  Formulaire vide', text: 'Renseigne au moins un critère (prénom, nom, date de naissance, ville ou autres).' }));
        return true;
      }
      deferred = await deferReply(interaction);
      const token = rememberSearch(key, values);
      const raw = await runSearch(key, values, ctx, { page: 1, token });
      await finishPayload(interaction, resultPayload(ctx, raw), deferred);
      return true;
    }
    return true;
  } catch (err) {
    console.error('[OSINT] interaction ' + customId + ': ' + (err && err.stack ? err.stack : err));
    try {
      if (state && Array.isArray(state.interactionLog)) {
        state.interactionLog.unshift({ at: new Date().toISOString(), id: customId, error: String(err && err.message ? err.message : err).slice(0, 300) });
        if (state.interactionLog.length > 20) state.interactionLog.length = 20;
      }
    } catch (logErr) { /* journal best-effort */ }
    const payload = resultPayload(ctx, { embed: { color: 0xEF4444, title: emoji.error + '  Erreur OSINT', description: '> Recherche momentanément indisponible. Réessaie dans quelques instants.' } });
    await finishPayload(interaction, payload, deferred);
    return true;
  }
}

module.exports = { OSINT_MODULES, panelData, buildFormModal, buildQueryFromFields, handleInteraction };

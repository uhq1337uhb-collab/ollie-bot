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
const { emoji } = require('./_emojis');
const ui = require('./_ui');

const TICK = String.fromCharCode(96);

const OSINT_MODULES = {
  person: {
    label: 'Recherche personne',
    emojiKey: 'search',
    command: 'osint-person',
    source: 'multisearch.st',
    description: 'Recherche par prénom, nom, date de naissance, ville, téléphone, email, adresse, NIR, IBAN...',
    fieldsLine: 'Prénom  •  Nom  •  Date de naissance / année  •  Ville  •  Autres critères',
    example: 'nom=DUPONT prenom=JEAN date_naissance=1985-05-12 ville=Paris',
    dateKey: 'date_naissance',
    extrasHint: 'telephone=0612345678 email=jean@example.com cp=75001 nir=... iban=...',
  },
  social: {
    label: 'Profils sociaux',
    emojiKey: 'members',
    command: 'osint-social',
    source: 'multisearch.st',
    description: 'Profils publics et réseaux sociaux (Copains d\'avant, etc.).',
    fieldsLine: 'Prénom  •  Nom  •  Année / date de naissance  •  Ville  •  Autres critères',
    example: 'prenom=JEAN nom=DUPONT ville=Paris',
    dateKey: 'date',
    extrasHint: 'profession=... nomnaissance=...',
  },
  family: {
    label: 'Entourage familial',
    emojiKey: 'home',
    command: 'osint-family',
    source: 'multisearch.st',
    description: 'Famille, foyer et entourage d\'une personne.',
    fieldsLine: 'Prénom  •  Nom  •  Date de naissance  •  Ville  •  Autres critères',
    example: 'prenom=JEAN nom=DUPONT ville=Paris',
    dateKey: 'date',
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

function buildFormValues(key) {
  return {
    prenom: '',
    nom: '',
    naissance: '',
    ville: '',
    extras: '',
  };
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
      tokens.push(mod.dateKey + '=' + encodeValue(naissance));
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
      { name: moduleEmoji(selectedKey) + '  Commande', value: TICK + ctx.prefix + selected.command + TICK, inline: true },
      { name: emoji.server + '  Source', value: selected.source, inline: true },
      { name: emoji.folder + '  Champs du formulaire', value: selected.fieldsLine, inline: false },
      { name: emoji.clipboard + '  Exemple de critères', value: TICK + ctx.prefix + selected.command + ' ' + selected.example + TICK, inline: false }
    );
  } else {
    for (const key of Object.keys(OSINT_MODULES)) {
      const mod = OSINT_MODULES[key];
      fields.push({ name: moduleEmoji(key) + '  ' + mod.label, value: TICK + ctx.prefix + mod.command + TICK + '\n' + mod.description, inline: true });
    }
  }
  if (note) fields.push({ name: note.title || (emoji.info + '  Info'), value: String(note.text || '').slice(0, 1000), inline: false });
  const description = selected
    ? '### ' + moduleEmoji(selectedKey) + '  ' + selected.label + '\n> ' + selected.description + '\n> Clique sur **Remplir le formulaire** pour renseigner prénom, nom, date de naissance, ville et autres critères.'
    : '### ' + emoji.search + '  Centre OSINT\n> Choisis un type de recherche dans le menu ci-dessous, puis clique sur **Remplir le formulaire** pour saisir prénom, nom, date de naissance, ville...\n> Source : **multisearch.st**.';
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
    .setLabel('Remplir le formulaire')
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

function resultPayload(ctx, raw) {
  const payload = ui.renderResult(ctx, { name: 'osint', category: 'osint' }, raw) || {};
  const components = Array.isArray(payload.components) ? payload.components.slice(0, 4) : [];
  components.push(backRow());
  return { embeds: payload.embeds || [], components };
}

async function runCommand(registry, commandName, argString, baseCtx) {
  const command = registry.commands.get(commandName) || registry.commands.get(registry.aliases.get(commandName));
  if (!command) {
    return { embed: { color: 0xEF4444, title: emoji.error + '  Commande indisponible', description: '> La commande ' + TICK + '+' + commandName + TICK + ' est introuvable.' } };
  }
  const clean = argString ? String(argString).trim() : '';
  const ctx = Object.assign({}, baseCtx, {
    command,
    args: clean ? clean.split(/\s+/) : [],
    argString: clean,
  });
  const raw = await command.execute(ctx);
  return raw || { embed: { color: 0xF59E0B, title: emoji.info + '  Aucun résultat', description: '> La recherche n\'a rien retourné.' } };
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

async function handleInteraction(client, interaction, state) {
  const customId = String(interaction && interaction.customId ? interaction.customId : '');
  if (!customId.startsWith('osint:')) return false;
  const parts = customId.split(':');
  const action = parts[1];
  const key = parts[2];
  const registry = require('./index');
  const prefix = (state && state.prefix) || '+';
  const ctx = {
    client,
    state,
    commands: registry,
    prefix,
    author: interaction.user,
    guild: interaction.guild || null,
    channel: interaction.channel || null,
    args: [],
    argString: '',
  };
  const panelPayload = (selectedKey, note) => ui.renderResult(ctx, { name: 'osint', category: 'osint' }, panelData(ctx, selectedKey, note));
  try {
    if (action === 'select' && typeof interaction.isStringSelectMenu === 'function' && interaction.isStringSelectMenu()) {
      await interaction.update(panelPayload(interaction.values[0], null));
      return true;
    }
    if (action === 'home') {
      await safeUpdate(interaction, panelPayload(null, null));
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
      const values = buildFormValues(key);
      const getter = interaction.fields && typeof interaction.fields.getTextInputValue === 'function'
        ? (id) => { try { return interaction.fields.getTextInputValue(id) || ''; } catch (e) { return ''; } }
        : () => '';
      values.prenom = getter('prenom');
      values.nom = getter('nom');
      values.naissance = getter('naissance');
      values.ville = getter('ville');
      values.extras = getter('extras');
      const query = buildQueryFromFields(key, values);
      if (!query) {
        await safeUpdate(interaction, panelPayload(key, { title: emoji.warning + '  Formulaire vide', text: 'Renseigne au moins un critère (prénom, nom, date de naissance, ville ou autres).' }));
        return true;
      }
      const raw = await runCommand(registry, mod.command, query, ctx);
      await safeUpdate(interaction, resultPayload(ctx, raw));
      return true;
    }
    return true;
  } catch (err) {
    const payload = resultPayload(ctx, { embed: { color: 0xEF4444, title: emoji.error + '  Erreur OSINT', description: '> ' + String(err && err.message ? err.message : err) } });
    await safeUpdate(interaction, payload);
    return true;
  }
}

module.exports = { OSINT_MODULES, panelData, buildFormModal, buildQueryFromFields, handleInteraction };

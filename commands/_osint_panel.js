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
    description: 'Nom, prénom, naissance, ville, adresse, téléphone, email, NIR, IBAN, BIC, VIN...',
    usage: 'osint-person nom=DUPONT prenom=JEAN annee=1985 ville=Paris',
    criteria: 'nom, prenom, date_naissance, ville, ville_naissance, code_postal, adresse, telephone, email, pseudo, nir, iban, bic, vin, genre, limite, page',
    example: 'nom=DUPONT prenom=JEAN annee=1985',
    placeholder: 'nom=DUPONT prenom=JEAN annee=1985 ville=Paris',
    askInput: true,
  },
  social: {
    label: 'Profils sociaux',
    emojiKey: 'members',
    command: 'osint-social',
    source: 'multisearch.st',
    description: 'Profils publics et réseaux sociaux (Copains d\'avant, etc.).',
    usage: 'osint-social prenom=JEAN nom=DUPONT ville=Paris',
    criteria: 'prenom, nom, annee, ville, profession, date_naissance, nomnaissance',
    example: 'prenom=JEAN nom=DUPONT ville=Paris',
    placeholder: 'prenom=JEAN nom=DUPONT ville=Paris',
    askInput: true,
  },
  family: {
    label: 'Entourage familial',
    emojiKey: 'home',
    command: 'osint-family',
    source: 'multisearch.st',
    description: 'Famille, foyer et entourage d\'une personne.',
    usage: 'osint-family prenom=JEAN nom=DUPONT ville=Paris',
    criteria: 'nom, prenom, date, ville_naissance, ville, cp, profondeur, max',
    example: 'prenom=JEAN nom=DUPONT ville=Paris',
    placeholder: 'prenom=JEAN nom=DUPONT ville=Paris',
    askInput: true,
  },
  cat: {
    label: 'Recherche multifiltre',
    emojiKey: 'clipboard',
    command: 'osint-cat',
    source: 'multisearch.st',
    description: 'Recherche croisée avec de nombreux critères (identité, coordonnées, documents).',
    usage: 'osint-cat nom=DUPONT prenom=JEAN date_naissance=1985-05-12',
    criteria: 'nom, prenom, date_naissance, adresse, ville, cp, telephone, email, pseudo, nir, iban, bic, vin, plaque, limite, page',
    example: 'nom=DUPONT prenom=JEAN date_naissance=1985-05-12',
    placeholder: 'nom=DUPONT prenom=JEAN date_naissance=1985-05-12',
    askInput: true,
  },
  status: {
    label: 'État catsearcher',
    emojiKey: 'server',
    command: 'osint-cat-status',
    source: 'catsearcher.st',
    description: 'Santé publique de l\'API catsearcher.st (en ligne, cache, moteur).',
    usage: 'osint-cat-status',
    criteria: 'Aucun critère requis',
    example: '',
    placeholder: '',
    askInput: false,
  },
};

function moduleEmoji(key) {
  const mod = OSINT_MODULES[key] || {};
  return emoji[mod.emojiKey] || emoji.search;
}

function getModule(key) {
  return OSINT_MODULES[key] || null;
}

function panelData(ctx, selectedKey, note) {
  const selected = getModule(selectedKey);
  const fields = [];
  if (selected) {
    fields.push(
      { name: moduleEmoji(selectedKey) + '  Commande', value: TICK + ctx.prefix + selected.command + TICK, inline: true },
      { name: emoji.server + '  Source', value: selected.source, inline: true },
      { name: emoji.info + '  Utilisation', value: TICK + ctx.prefix + selected.usage + TICK, inline: false },
      { name: emoji.folder + '  Critères', value: selected.criteria, inline: false }
    );
    if (selected.askInput) {
      fields.push({ name: emoji.ping + '  Exemple', value: TICK + ctx.prefix + selected.command + ' ' + selected.example + TICK, inline: false });
    }
  } else {
    for (const key of Object.keys(OSINT_MODULES)) {
      const mod = OSINT_MODULES[key];
      fields.push({ name: moduleEmoji(key) + '  ' + mod.label, value: TICK + ctx.prefix + mod.command + TICK + '\n' + mod.description, inline: true });
    }
  }
  if (note) fields.push({ name: note.title || (emoji.info + '  Info'), value: String(note.text || '').slice(0, 1000), inline: false });
  const description = selected
    ? '### ' + moduleEmoji(selectedKey) + '  ' + selected.label + '\n> ' + selected.description + '\n> Sélectionne **Lancer la recherche** pour saisir tes critères.'
    : '### ' + emoji.search + '  Centre OSINT\n> Choisis un type de recherche dans le menu ci-dessous, puis lance-le depuis le bouton.\n> Sources : **multisearch.st** (recherche en direct) et **catsearcher.st** (état public).';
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
  const actionMod = OSINT_MODULES[actionKey];
  const actionBtn = new ButtonBuilder()
    .setCustomId('osint:run:' + actionKey)
    .setLabel(actionMod.askInput ? 'Lancer la recherche' : "Actualiser l'etat")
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
      if (mod.askInput) {
        const modal = new ModalBuilder()
          .setCustomId('osint:modal:' + key)
          .setTitle(('OSINT — ' + mod.label).slice(0, 45));
        const input = new TextInputBuilder()
          .setCustomId('query')
          .setLabel('Critères de recherche')
          .setStyle(TextInputStyle.Paragraph)
          .setPlaceholder(String(mod.placeholder || '').slice(0, 100))
          .setRequired(true)
          .setMaxLength(300);
        modal.addComponents(new ActionRowBuilder().addComponents(input));
        await interaction.showModal(modal);
        return true;
      }
      const raw = await runCommand(registry, mod.command, '', ctx);
      await safeUpdate(interaction, resultPayload(ctx, raw));
      return true;
    }
    if (action === 'modal' && typeof interaction.isModalSubmit === 'function' && interaction.isModalSubmit()) {
      const mod = getModule(key);
      if (!mod) return true;
      const query = interaction.fields && typeof interaction.fields.getTextInputValue === 'function'
        ? interaction.fields.getTextInputValue('query')
        : '';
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

module.exports = { OSINT_MODULES, panelData, handleInteraction };

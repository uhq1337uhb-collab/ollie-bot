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
const botConfig = require('./bot-config');
const ui = require('../commands/_ui');
const { emoji } = require('../commands/_emojis');

const PREFIX = 'botconfig:';

function hostedFor(client) {
  return client && client.__hostedFor ? String(client.__hostedFor) : null;
}

function entryFor(client, state) {
  const hf = hostedFor(client);
  if (!hf) return null;
  const hosted = state && state.hosted;
  return hosted && typeof hosted.get === 'function' ? hosted.get(hf) : null;
}

function isOperator(client, state, userId) {
  const uid = String(userId || '');
  const owners = ui.ownerIdsFromState(state);
  const hf = hostedFor(client);
  if (hf) return uid === hf || owners.has(uid);
  return owners.has(uid);
}

function readConfig(client, state) {
  const entry = entryFor(client, state);
  if (entry) return botConfig.normalizeBotConfig(entry.botConfig);
  const store = state && state.store;
  return botConfig.normalizeBotConfig(store && store.data ? store.data.bot : null);
}

function defaultActivityFor(client, state) {
  const invite = (state && state.invite) || '';
  const code = String(invite).trim().replace(/\/+$/, '').split('/').pop();
  const total = state && state.commands && typeof state.commands.total === 'number' ? state.commands.total : 0;
  if (code) return { name: 'discord.gg/' + code, type: 0 };
  return { name: total + ' commandes', type: 0 };
}

function applyPresence(client, state, cfg) {
  if (client && typeof client.__applyPresence === 'function') {
    try { client.__applyPresence(cfg); return; } catch (err) { /* fallback */ }
  }
  try {
    const resolved = botConfig.resolvePresence(cfg, { defaultActivity: defaultActivityFor(client, state) });
    if (client && client.user && typeof client.user.setPresence === 'function') {
      client.user.setPresence({ status: resolved.status, activities: resolved.activities });
    }
  } catch (err) { /* presence best-effort */ }
}

async function writeConfig(client, state, cfg) {
  const normalized = botConfig.normalizeBotConfig(cfg);
  const entry = entryFor(client, state);
  if (hostedFor(client)) {
    if (!entry) return { ok: false, error: 'Bot hébergé introuvable.' };
    entry.botConfig = normalized;
    if (client) {
      client.__botConfig = normalized;
      client.__hostedEntry = entry;
    }
    const hosted = state && state.hosted;
    if (hosted && typeof hosted.persist === 'function') {
      try { await hosted.persist(); } catch (err) { /* sauvegarde locale deja faite */ }
    }
  } else {
    const store = state && state.store;
    if (!store) return { ok: false, error: 'Configuration indisponible.' };
    store.data.bot = normalized;
    await store.save();
  }
  applyPresence(client, state, normalized);
  return { ok: true, cfg: normalized };
}

function formatDiscordError(err) {
  const raw = String(err && err.message ? err.message : err || 'Erreur Discord').replace(/\x60/g, "'");
  if (err && (err.status === 429 || /rate limit/i.test(raw) || /too many requests/i.test(raw))) {
    return 'Limite Discord atteinte : réessaie plus tard (2 changements de pseudo par heure maximum).';
  }
  if (err && (err.code === 50035 || /Invalid Form Body/i.test(raw))) return 'Discord a refusé la valeur demandée (format ou contenu invalide).';
  if (err && err.code === 50013) return 'Permissions insuffisantes pour effectuer cette modification.';
  return raw.slice(0, 220);
}

async function setNicknameEverywhere(client, nickname) {
  const guilds = client && client.guilds && client.guilds.cache ? [...client.guilds.cache.values()] : [];
  let applied = 0;
  let failed = 0;
  for (const guild of guilds) {
    try {
      const me = guild && guild.members && (guild.members.me || (typeof guild.members.fetchMe === 'function' ? await guild.members.fetchMe().catch(() => null) : null));
      if (!me || typeof me.setNickname !== 'function') { failed++; continue; }
      await me.setNickname(nickname, 'Surnom configure via +configbot');
      applied++;
    } catch (err) { failed++; }
  }
  return { applied, failed };
}

function expiryText(expiresAt) {
  if (!expiresAt) return 'Permanent';
  const ms = Date.parse(expiresAt);
  if (!Number.isFinite(ms)) return 'Inconnue';
  const sec = Math.floor(ms / 1000);
  return '<t:' + sec + ':F>  •  <t:' + sec + ':R>';
}

function buildPanel(client, state, author, opts) {
  const options = opts || {};
  const cfg = readConfig(client, state);
  const user = (client && client.user) || {};
  const avatar = typeof user.displayAvatarURL === 'function' ? user.displayAvatarURL({ size: 256, extension: 'png' }) : null;
  let banner = null;
  try { banner = typeof user.bannerURL === 'function' ? user.bannerURL({ size: 512 }) : null; } catch (err) { banner = null; }
  const entry = entryFor(client, state);
  let nickname = null;
  if (entry) nickname = cfg.nickname || null;
  if (!entry && options.guild && state && state.store && typeof state.store.guild === 'function') {
    nickname = state.store.guild(options.guild.id).botNickname || null;
  }
  const activity = cfg.activity;
  const activityType = activity ? (botConfig.ACTIVITY_TYPE_LABELS[activity.type] || activity.type) : 'Par défaut';
  const activityText = activity ? activity.name : defaultActivityFor(client, state).name;
  const scope = entry ? 'Bot hébergé de <@' + entry.userId + '>' : 'Bot principal';
  const fields = [
    { name: emoji.server + '  Compte', value: '**' + (user.tag || user.username || '—') + '**\n\x60' + (user.id || '—') + '\x60', inline: true },
    { name: emoji.online + '  Statut', value: '**' + botConfig.describeStatus(cfg.status) + '**', inline: true },
    { name: emoji.members + '  Surnom', value: nickname ? '**' + nickname + '**' : 'Aucun', inline: true },
    { name: emoji.sparkles + '  Activité', value: '**' + activityType + '**\n' + String(activityText).slice(0, 200) + (activity && activity.url ? '\n' + activity.url : ''), inline: false },
    { name: emoji.info + '  Profil', value: 'Avatar : ' + (avatar ? 'défini' : 'par défaut') + '  •  Bannière : ' + (banner ? 'définie' : 'aucune'), inline: true },
    { name: emoji.rules + '  Portée', value: scope + (entry ? '\nAbonnement : ' + expiryText(entry.expiresAt) : ''), inline: true },
  ];
  if (options.note) {
    fields.push({ name: options.note.title || (emoji.info + '  Info'), value: String(options.note.text || '').slice(0, 500), inline: false });
  }
  const embed = {
    color: options.color || 0x7C5CFF,
    author: {
      name: (user.username || 'Bot') + '  •  Configuration',
      iconURL: avatar || undefined,
    },
    title: emoji.sparkles + '  Centre de configuration du bot',
    description: '### ' + emoji.sparkles + '  Tout se règle ici\n> Choisis une option dans le menu ci-dessous pour modifier le profil, la présence ou l\'activité du bot.\n> Les changements sont appliqués immédiatement et sauvegardés.',
    thumbnail: avatar || undefined,
    fields,
    footer: { text: (user.username || 'Bot') + '  •  Panneau interactif  •  préfixe ' + ((entry && entry.prefix) || (state && state.prefix) || '+') },
    timestamp: new Date().toISOString(),
  };

  const menuOptions = [
    new StringSelectMenuOptionBuilder().setLabel('Pseudo global').setValue('pseudo').setDescription('Modifier le nom du bot sur Discord').setEmoji(emoji.members),
    new StringSelectMenuOptionBuilder().setLabel('Avatar').setValue('avatar').setDescription('Changer l\'avatar avec une URL d\'image').setEmoji(emoji.sparkles),
    new StringSelectMenuOptionBuilder().setLabel('Bannière').setValue('banner').setDescription('Changer la bannière avec une URL d\'image').setEmoji(emoji.folder),
    new StringSelectMenuOptionBuilder().setLabel('Surnom sur le serveur').setValue('nickname').setDescription('Définir ou retirer le surnom').setEmoji(emoji.clipboard),
    new StringSelectMenuOptionBuilder().setLabel('Statut de présence').setValue('status').setDescription('En ligne, inactif, ne pas déranger, invisible').setEmoji(emoji.online),
    new StringSelectMenuOptionBuilder().setLabel('Type d\'activité').setValue('activity_type').setDescription('Joue, regarde, écoute, participe ou stream').setEmoji(emoji.rocket),
    new StringSelectMenuOptionBuilder().setLabel('Texte de l\'activité').setValue('activity_text').setDescription('Modifier le texte affiché').setEmoji(emoji.speech),
    new StringSelectMenuOptionBuilder().setLabel('URL de stream').setValue('activity_url').setDescription('Lien Twitch ou YouTube pour le mode stream').setEmoji(emoji.link),
  ];
  const menu = new StringSelectMenuBuilder()
    .setCustomId(PREFIX + 'menu')
    .setPlaceholder('Choisir un réglage à modifier...')
    .addOptions(menuOptions);
  const resetBtn = new ButtonBuilder().setCustomId(PREFIX + 'reset').setLabel('Réinitialiser').setEmoji(emoji.warning).setStyle(ButtonStyle.Danger);
  const refreshBtn = new ButtonBuilder().setCustomId(PREFIX + 'refresh').setLabel('Rafraîchir').setEmoji(emoji.ping).setStyle(ButtonStyle.Secondary);
  const closeBtn = new ButtonBuilder().setCustomId(PREFIX + 'close').setLabel('Fermer').setEmoji(emoji.cross).setStyle(ButtonStyle.Secondary);
  const rows = [
    new ActionRowBuilder().addComponents(menu),
    new ActionRowBuilder().addComponents(refreshBtn, resetBtn, closeBtn),
  ];
  return { embed, components: rows, cfg };
}

function commandResult(ctx) {
  const info = buildPanel(ctx.client, ctx.state, ctx.author, { guild: ctx.guild });
  return { embed: info.embed, components: info.components };
}

function payload(info) {
  return { embeds: [ui.toEmbedBuilder(info.embed)], components: info.components };
}

function statusSelectRow(cfg) {
  const opts = ['online', 'idle', 'dnd', 'invisible'].map((key) => {
    const opt = new StringSelectMenuOptionBuilder()
      .setLabel(botConfig.describeStatus(key))
      .setValue(key)
      .setEmoji(key === 'online' ? emoji.online : key === 'idle' ? emoji.help : key === 'dnd' ? emoji.warning : emoji.offline);
    if (cfg.status === key) opt.setDefault(true);
    return opt;
  });
  return [new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(PREFIX + 'status').setPlaceholder('Choisir un statut...').addOptions(opts)
  ), new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(PREFIX + 'refresh').setLabel('Retour').setEmoji(emoji.home).setStyle(ButtonStyle.Secondary)
  )];
}

function activityTypeRow(cfg) {
  const labels = {
    playing: 'Joue à',
    watching: 'Regarde',
    listening: 'Écoute',
    competing: 'Participe à',
    streaming: 'En direct (stream)',
  };
  const opts = ['playing', 'watching', 'listening', 'competing', 'streaming'].map((key) => {
    const opt = new StringSelectMenuOptionBuilder()
      .setLabel(labels[key])
      .setValue(key)
      .setDescription(key === 'streaming' ? 'Nécessite une URL Twitch ou YouTube' : 'Activité ' + labels[key].toLowerCase());
    if (cfg.activity && cfg.activity.type === key) opt.setDefault(true);
    return opt;
  });
  return [new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(PREFIX + 'acttype').setPlaceholder('Choisir un type d\'activité...').addOptions(opts)
  ), new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(PREFIX + 'refresh').setLabel('Retour').setEmoji(emoji.home).setStyle(ButtonStyle.Secondary)
  )];
}

function textModal(customId, title, label, value, opts) {
  const options = opts || {};
  const input = new TextInputBuilder()
    .setCustomId('value')
    .setLabel(String(label).slice(0, 45))
    .setStyle(options.paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setRequired(options.required !== false)
    .setMaxLength(options.max || 200);
  if (value !== undefined && value !== null && String(value) !== '') input.setValue(String(value).slice(0, options.max || 200));
  return new ModalBuilder().setCustomId(customId).setTitle(String(title).slice(0, 45)).addComponents(new ActionRowBuilder().addComponents(input));
}

function streamModal(name) {
  const nameInput = new TextInputBuilder().setCustomId('name').setLabel('Texte du stream').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(128);
  if (name) nameInput.setValue(String(name).slice(0, 128));
  const urlInput = new TextInputBuilder().setCustomId('url').setLabel('URL Twitch ou YouTube').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(300).setPlaceholder('https://twitch.tv/...');
  return new ModalBuilder().setCustomId(PREFIX + 'modal:stream').setTitle('Activité stream').addComponents(
    new ActionRowBuilder().addComponents(nameInput),
    new ActionRowBuilder().addComponents(urlInput)
  );
}

async function updatePanel(interaction, info) {
  const data = payload(info);
  try {
    if (typeof interaction.isModalSubmit === 'function' && interaction.isModalSubmit()) {
      if (!interaction.replied && !interaction.deferred) {
        try { await interaction.deferUpdate(); }
        catch (err) {
          try { await interaction.reply(data); return; } catch (replyErr) { return; }
        }
      }
      return await interaction.editReply(data);
    }
    if (!interaction.replied && !interaction.deferred) {
      try { return await interaction.update(data); }
      catch (err) {
        try { return await interaction.reply(data); } catch (replyErr) { return; }
      }
    }
    return await interaction.editReply(data);
  } catch (err) { /* interaction expirée */ }
}

async function handleInteraction(client, interaction, state) {
  const customId = interaction && interaction.customId ? String(interaction.customId) : '';
  if (!customId.startsWith(PREFIX)) return false;
  const parts = customId.split(':');
  const action = parts[1];
  const sub = parts[2];
  const author = interaction.user;
  if (!isOperator(client, state, author.id)) {
    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: "Seul le propriétaire du bot peut utiliser ce panneau.", ephemeral: true }).catch(() => {});
    }
    return true;
  }
  const guild = interaction.guild || null;

  async function panel(note, color) {
    const info = buildPanel(client, state, author, { guild, note, color });
    await updatePanel(interaction, info);
  }

  try {
    if (action === 'menu' && interaction.isStringSelectMenu && interaction.isStringSelectMenu()) {
      const value = interaction.values[0];
      const cfg = readConfig(client, state);
      if (value === 'pseudo') {
        await interaction.showModal(textModal(PREFIX + 'modal:pseudo', 'Pseudo global', 'Nouveau pseudo (2-32 caractères)', client.user ? client.user.username : '', { required: true, max: 32 }));
        return true;
      }
      if (value === 'avatar') {
        await interaction.showModal(textModal(PREFIX + 'modal:avatar', 'Avatar', 'URL de l\'image (PNG, JPG, GIF, WEBP)', '', { required: true, max: 400 }));
        return true;
      }
      if (value === 'banner') {
        await interaction.showModal(textModal(PREFIX + 'modal:banner', 'Bannière', 'URL de l\'image (PNG, JPG, GIF, WEBP)', '', { required: true, max: 400 }));
        return true;
      }
      if (value === 'nickname') {
        await interaction.showModal(textModal(PREFIX + 'modal:nickname', 'Surnom sur le serveur', 'Surnom (vide pour retirer)', cfg.nickname || '', { required: false, max: 32 }));
        return true;
      }
      if (value === 'status') {
        const info = buildPanel(client, state, author, { guild, note: { title: emoji.online + '  Statut', text: 'Sélectionne le statut de présence voulu ci-dessous.' } });
        info.components = statusSelectRow(cfg);
        await updatePanel(interaction, info);
        return true;
      }
      if (value === 'activity_type') {
        const info = buildPanel(client, state, author, { guild, note: { title: emoji.rocket + '  Type d\'activité', text: 'Sélectionne le type d\'activité. Le mode stream demande une URL Twitch ou YouTube.' } });
        info.components = activityTypeRow(cfg);
        await updatePanel(interaction, info);
        return true;
      }
      if (value === 'activity_text') {
        const current = cfg.activity ? cfg.activity.name : '';
        await interaction.showModal(textModal(PREFIX + 'modal:acttext', 'Texte de l\'activité', 'Texte affiché (128 caractères max)', current, { required: true, max: 128 }));
        return true;
      }
      if (value === 'activity_url') {
        const current = cfg.activity && cfg.activity.url ? cfg.activity.url : '';
        await interaction.showModal(textModal(PREFIX + 'modal:acturl', 'URL de stream', 'Lien Twitch ou YouTube', current, { required: true, max: 300 }));
        return true;
      }
      await panel();
      return true;
    }

    if (action === 'status' && interaction.isStringSelectMenu && interaction.isStringSelectMenu()) {
      const cfg = readConfig(client, state);
      cfg.status = interaction.values[0];
      const res = await writeConfig(client, state, cfg);
      await panel(res.ok ? { title: emoji.check + '  Statut mis à jour', text: 'Statut actuel : **' + botConfig.describeStatus(cfg.status) + '**.' } : { title: emoji.error + '  Erreur', text: res.error }, res.ok ? 0x22C55E : 0xEF4444);
      return true;
    }

    if (action === 'acttype' && interaction.isStringSelectMenu && interaction.isStringSelectMenu()) {
      const type = interaction.values[0];
      const cfg = readConfig(client, state);
      const name = (cfg.activity && cfg.activity.name) || (client.user ? client.user.username : 'Supermacy');
      if (type === 'streaming' && !(cfg.activity && cfg.activity.url)) {
        await interaction.showModal(streamModal(name));
        return true;
      }
      cfg.activity = botConfig.normalizeActivity({ type, name, url: type === 'streaming' ? cfg.activity && cfg.activity.url : null });
      if (!cfg.activity) {
        await panel({ title: emoji.error + '  Activité invalide', text: 'Impossible d\'appliquer ce type d\'activité.' }, 0xEF4444);
        return true;
      }
      const res = await writeConfig(client, state, cfg);
      await panel(res.ok ? { title: emoji.check + '  Activité mise à jour', text: botConfig.describeActivity(cfg.activity) } : { title: emoji.error + '  Erreur', text: res.error }, res.ok ? 0x22C55E : 0xEF4444);
      return true;
    }

    if (action === 'reset') {
      const cfg = readConfig(client, state);
      cfg.status = 'online';
      cfg.activity = null;
      const entry = entryFor(client, state);
      if (entry) {
        cfg.nickname = null;
        const res = await writeConfig(client, state, cfg);
        await setNicknameEverywhere(client, null).catch(() => ({ applied: 0, failed: 0 }));
        await panel(res.ok ? { title: emoji.check + '  Configuration réinitialisée', text: 'Statut remis sur En ligne, activité par défaut et surnom retiré.' } : { title: emoji.error + '  Erreur', text: res.error }, res.ok ? 0x22C55E : 0xEF4444);
        return true;
      }
      const res = await writeConfig(client, state, cfg);
      if (guild && state && state.store && typeof state.store.guild === 'function') {
        state.store.guild(guild.id).botNickname = null;
        await state.store.save().catch(() => {});
        const me = guild.members && (guild.members.me || (typeof guild.members.fetchMe === 'function' ? await guild.members.fetchMe().catch(() => null) : null));
        if (me && typeof me.setNickname === 'function') await me.setNickname(null, 'Reset configbot').catch(() => null);
      }
      await panel(res.ok ? { title: emoji.check + '  Configuration réinitialisée', text: 'Statut remis sur En ligne, activité par défaut et surnom retiré sur ce serveur.' } : { title: emoji.error + '  Erreur', text: res.error }, res.ok ? 0x22C55E : 0xEF4444);
      return true;
    }

    if (action === 'refresh') {
      await panel();
      return true;
    }

    if (action === 'close') {
      const info = buildPanel(client, state, author, { guild });
      info.components = [];
      await updatePanel(interaction, info);
      return true;
    }

    if (action === 'modal' && sub) {
      const isModal = typeof interaction.isModalSubmit === 'function' && interaction.isModalSubmit();
      if (!isModal) return true;
      if (!interaction.replied && !interaction.deferred) {
        try { await interaction.deferUpdate(); }
        catch (ackErr) {
          try { await interaction.deferReply(); } catch (replyAckErr) { /* fallback dans updatePanel */ }
        }
      }
      const value = interaction.fields && typeof interaction.fields.getTextInputValue === 'function'
        ? interaction.fields.getTextInputValue('value')
        : '';
      const cfg = readConfig(client, state);

      if (sub === 'pseudo') {
        const checked = botConfig.validateUsername(value);
        if (!checked.ok) {
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.warning + '  Pseudo invalide', text: checked.error }, color: 0xEF4444 });
          await updatePanel(interaction, info);
          return true;
        }
        if (client.user && String(client.user.username).toLowerCase() === checked.value.toLowerCase()) {
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.info + '  Aucun changement', text: 'Le pseudo est déjà **' + client.user.username + '**.' } });
          await updatePanel(interaction, info);
          return true;
        }
        try {
          await client.user.setUsername(checked.value);
          const entry = entryFor(client, state);
          if (entry) {
            entry.botName = client.user.username;
            entry.botTag = client.user.tag || entry.botName;
            const hosted = state && state.hosted;
            if (hosted && typeof hosted.persist === 'function') await hosted.persist().catch(() => {});
          }
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.check + '  Pseudo modifié', text: 'Le pseudo global est maintenant **' + client.user.username + '**.\nDiscord limite les changements à 2 par heure.' }, color: 0x22C55E });
          await updatePanel(interaction, info);
        } catch (err) {
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.error + '  Modification impossible', text: formatDiscordError(err) }, color: 0xEF4444 });
          await updatePanel(interaction, info);
        }
        return true;
      }

      if (sub === 'avatar' || sub === 'banner') {
        const isBanner = sub === 'banner';
        const asset = await botConfig.fetchImageAsset(value);
        if (!asset.ok) {
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.warning + '  Image invalide', text: asset.error }, color: 0xEF4444 });
          await updatePanel(interaction, info);
          return true;
        }
        try {
          if (isBanner) {
            if (typeof client.user.setBanner !== 'function') throw new Error('La bannière n\'est pas prise en charge par cette version de discord.js.');
            await client.user.setBanner(asset.dataUri);
          } else {
            await client.user.setAvatar(asset.dataUri);
          }
          const kb = Math.max(1, Math.round(asset.bytes / 1024));
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.check + '  ' + (isBanner ? 'Bannière' : 'Avatar') + ' mis à jour', text: 'Image appliquée (' + asset.mime + ', ' + kb + ' Ko).' }, color: 0x22C55E });
          await updatePanel(interaction, info);
        } catch (err) {
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.error + '  Modification impossible', text: formatDiscordError(err) }, color: 0xEF4444 });
          await updatePanel(interaction, info);
        }
        return true;
      }

      if (sub === 'nickname') {
        const raw = String(value || '').trim();
        const entry = entryFor(client, state);
        if (entry) {
          let nick = null;
          if (raw) {
            const checked = botConfig.validateNickname(raw);
            if (!checked.ok) {
              const info = buildPanel(client, state, author, { guild, note: { title: emoji.warning + '  Surnom invalide', text: checked.error }, color: 0xEF4444 });
              await updatePanel(interaction, info);
              return true;
            }
            nick = checked.value;
          }
          cfg.nickname = nick;
          const res = await writeConfig(client, state, cfg);
          if (!res.ok) {
            const info = buildPanel(client, state, author, { guild, note: { title: emoji.error + '  Erreur', text: res.error }, color: 0xEF4444 });
            await updatePanel(interaction, info);
            return true;
          }
          const applied = await setNicknameEverywhere(client, nick).catch(() => ({ applied: 0, failed: 0 }));
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.check + '  Surnom mis à jour', text: nick ? 'Surnom **' + nick + '** appliqué sur **' + applied.applied + '** serveur(s).' : 'Surnom retiré sur mes serveurs.' }, color: 0x22C55E });
          await updatePanel(interaction, info);
          return true;
        }
        if (!guild) {
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.warning + '  Serveur requis', text: 'Utilise ce panneau dans un serveur pour définir un surnom.' }, color: 0xEF4444 });
          await updatePanel(interaction, info);
          return true;
        }
        let nick = null;
        if (raw) {
          const checked = botConfig.validateNickname(raw);
          if (!checked.ok) {
            const info = buildPanel(client, state, author, { guild, note: { title: emoji.warning + '  Surnom invalide', text: checked.error }, color: 0xEF4444 });
            await updatePanel(interaction, info);
            return true;
          }
          nick = checked.value;
        }
        try {
          const me = guild.members && (guild.members.me || (typeof guild.members.fetchMe === 'function' ? await guild.members.fetchMe().catch(() => null) : null));
          if (!me || typeof me.setNickname !== 'function') throw new Error('Impossible de modifier mon surnom sur ce serveur.');
          await me.setNickname(nick, 'Surnom configure via +configbot');
          if (state && state.store && typeof state.store.guild === 'function') {
            state.store.guild(guild.id).botNickname = nick;
            await state.store.save();
          }
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.check + '  Surnom mis à jour', text: nick ? 'Surnom **' + nick + '** appliqué sur ce serveur.' : 'Surnom retiré sur ce serveur.' }, color: 0x22C55E });
          await updatePanel(interaction, info);
        } catch (err) {
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.error + '  Modification impossible', text: formatDiscordError(err) }, color: 0xEF4444 });
          await updatePanel(interaction, info);
        }
        return true;
      }

      if (sub === 'acttext') {
        const type = cfg.activity ? cfg.activity.type : 'playing';
        const url = cfg.activity && cfg.activity.type === 'streaming' ? cfg.activity.url : null;
        if (type === 'streaming' && !url) {
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.warning + '  URL requise', text: 'Choisis d\'abord une URL de stream dans le menu.' }, color: 0xEF4444 });
          await updatePanel(interaction, info);
          return true;
        }
        const normalized = botConfig.normalizeActivity({ type, name: value, url });
        if (!normalized) {
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.warning + '  Texte invalide', text: 'Le texte d\'activité doit contenir entre 1 et 128 caractères.' }, color: 0xEF4444 });
          await updatePanel(interaction, info);
          return true;
        }
        cfg.activity = normalized;
        const res = await writeConfig(client, state, cfg);
        const info = buildPanel(client, state, author, { guild, note: res.ok ? { title: emoji.check + '  Activité mise à jour', text: botConfig.describeActivity(normalized) } : { title: emoji.error + '  Erreur', text: res.error }, color: res.ok ? 0x22C55E : 0xEF4444 });
        await updatePanel(interaction, info);
        return true;
      }

      if (sub === 'acturl') {
        const name = (cfg.activity && cfg.activity.name) || (client.user ? client.user.username : 'Supermacy');
        const normalized = botConfig.normalizeActivity({ type: 'streaming', name, url: value });
        if (!normalized) {
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.warning + '  URL invalide', text: 'Lien Twitch ou YouTube requis (https://twitch.tv/... ou https://youtube.com/...).' }, color: 0xEF4444 });
          await updatePanel(interaction, info);
          return true;
        }
        cfg.activity = normalized;
        const res = await writeConfig(client, state, cfg);
        const info = buildPanel(client, state, author, { guild, note: res.ok ? { title: emoji.check + '  Stream configuré', text: botConfig.describeActivity(normalized) } : { title: emoji.error + '  Erreur', text: res.error }, color: res.ok ? 0x22C55E : 0xEF4444 });
        await updatePanel(interaction, info);
        return true;
      }

      if (sub === 'stream') {
        const name = interaction.fields.getTextInputValue('name');
        const url = interaction.fields.getTextInputValue('url');
        const normalized = botConfig.normalizeActivity({ type: 'streaming', name, url });
        if (!normalized) {
          const info = buildPanel(client, state, author, { guild, note: { title: emoji.warning + '  Stream invalide', text: 'Vérifie le texte et l\'URL (Twitch ou YouTube requis).' }, color: 0xEF4444 });
          await updatePanel(interaction, info);
          return true;
        }
        cfg.activity = normalized;
        const res = await writeConfig(client, state, cfg);
        const info = buildPanel(client, state, author, { guild, note: res.ok ? { title: emoji.check + '  Stream configuré', text: botConfig.describeActivity(normalized) } : { title: emoji.error + '  Erreur', text: res.error }, color: res.ok ? 0x22C55E : 0xEF4444 });
        await updatePanel(interaction, info);
        return true;
      }
    }
  } catch (err) {
    try {
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'Erreur du panneau de configuration : ' + formatDiscordError(err), ephemeral: true });
      } else if (typeof interaction.followUp === 'function') {
        await interaction.followUp({ content: 'Erreur du panneau de configuration : ' + formatDiscordError(err), ephemeral: true });
      }
    } catch (replyErr) { /* ignore */ }
  }
  return true;
}

module.exports = { commandResult, buildPanel, handleInteraction, readConfig, writeConfig, isOperator };

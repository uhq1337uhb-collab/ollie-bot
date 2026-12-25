const { emoji } = require('./_emojis');
const { isOwnerId } = require('../lib/permissions');

function ts(dateLike) {
  const ms = typeof dateLike === 'number' ? dateLike : Date.parse(dateLike || '');
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

function statusLabel(status) {
  if (status === 'online') return emoji.online + ' En ligne';
  if (status === 'starting') return emoji.rocket + ' Démarrage...';
  if (status === 'reconnecting') return emoji.ping + ' Reconnexion...';
  if (status === 'error') return emoji.error + ' Erreur';
  if (status === 'expired') return emoji.cross + ' Expiré';
  return emoji.offline + ' Hors ligne';
}

function expiryText(expiresAt) {
  if (!expiresAt) return 'Permanent';
  const ms = Date.parse(expiresAt);
  if (!Number.isFinite(ms)) return 'Inconnue';
  const sec = Math.floor(ms / 1000);
  return '<t:' + sec + ':F>  •  <t:' + sec + ':R>';
}

function emojiSyncText(sync) {
  if (!sync) return 'Synchronisation en cours';
  if (sync.ok) return emoji.check + ' ' + sync.total + ' emojis synchronisés';
  return emoji.warning + ' ' + (sync.failed || 0) + ' échec(s)';
}

function inviteFor(botId) {
  return 'https://discord.com/api/oauth2/authorize?client_id=' + botId + '&permissions=8&scope=bot%20applications.commands';
}

function myEntry(ctx) {
  const hosted = ctx.state && ctx.state.hosted;
  if (!hosted) return null;
  const arg = ctx.args[0];
  const target = (arg && ctx.author && isOwnerId(ctx.state, ctx.author.id)) ? arg.replace(/^<@!?(\d+)>$/, '$1') : String(ctx.author.id);
  return { hosted, entry: hosted.get(target), target };
}

function noBotEmbed(ctx) {
  return {
    embed: {
      color: 0xF59E0B,
      title: 'Aucun bot hébergé',
      description: '> ' + emoji.info + ' Aucun bot hébergé n\'est associé à ton identifiant `' + ctx.author.id + '`.\n\nContacte le propriétaire pour obtenir ton bot, ou tape `' + ctx.prefix + 'buyer-guide` pour comprendre le fonctionnement.',
    },
  };
}

const ui = require('./_ui');
const botConfig = require('../lib/bot-config');

function hostedOwnerId(ctx) {
  return ctx && ctx.client && ctx.client.__hostedFor ? String(ctx.client.__hostedFor) : null;
}

function isBotOperator(ctx) {
  const state = (ctx && ctx.state) || {};
  const uid = String((ctx && ctx.author && ctx.author.id) || '');
  const ownerIds = ui.ownerIdsFromState(state);
  const hostedFor = hostedOwnerId(ctx);
  if (hostedFor) return uid === hostedFor || ownerIds.has(uid);
  return ownerIds.has(uid);
}

function botEntryFor(ctx) {
  const hostedFor = hostedOwnerId(ctx);
  if (!hostedFor) return null;
  const hosted = ctx.state && ctx.state.hosted;
  return hosted ? hosted.get(hostedFor) : null;
}

function readBotConfig(ctx) {
  const entry = botEntryFor(ctx);
  if (entry) return botConfig.normalizeBotConfig(entry.botConfig);
  const store = ctx.state && ctx.state.store;
  return botConfig.normalizeBotConfig(store && store.data ? store.data.bot : null);
}

function defaultPresenceActivity(ctx) {
  const invite = (ctx.state && ctx.state.invite) || '';
  const code = String(invite).trim().replace(/\/+$/, '').split('/').pop();
  const prefix = ctx.prefix || '+';
  const total = ctx.commands && typeof ctx.commands.total === 'number' ? ctx.commands.total : 0;
  return code
    ? { name: 'discord.gg/' + code + '  •  ' + prefix + 'help', type: 0 }
    : { name: prefix + 'help  •  ' + total + ' commandes', type: 0 };
}

function applyClientPresence(ctx, cfg) {
  if (ctx.client && typeof ctx.client.__applyPresence === 'function') {
    ctx.client.__applyPresence(cfg);
    return;
  }
  try {
    const resolved = botConfig.resolvePresence(cfg, { defaultActivity: defaultPresenceActivity(ctx) });
    if (ctx.client && ctx.client.user && typeof ctx.client.user.setPresence === 'function') {
      ctx.client.user.setPresence({ status: resolved.status, activities: resolved.activities });
    }
  } catch (err) { /* presence best-effort */ }
}

async function saveBotConfig(ctx, cfg) {
  const normalized = botConfig.normalizeBotConfig(cfg);
  const entry = botEntryFor(ctx);
  if (entry) {
    entry.botConfig = normalized;
    if (ctx.client) {
      ctx.client.__botConfig = normalized;
      ctx.client.__hostedEntry = entry;
    }
    const hosted = ctx.state && ctx.state.hosted;
    if (hosted && typeof hosted.persist === 'function') {
      try { await hosted.persist(); } catch (err) { /* sauvegarde locale deja faite */ }
    }
  } else {
    const store = ctx.state && ctx.state.store;
    if (!store) return { ok: false, error: 'Configuration indisponible.' };
    store.data.bot = normalized;
    await store.save();
  }
  applyClientPresence(ctx, normalized);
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

function attachmentUrl(ctx) {
  try {
    const msg = ctx.message;
    if (msg && msg.attachments && typeof msg.attachments.first === 'function') {
      const att = msg.attachments.first();
      if (att && att.url) return att.url;
    }
    if (msg && msg.attachments && Array.isArray(msg.attachments) && msg.attachments[0] && msg.attachments[0].url) return msg.attachments[0].url;
  } catch (err) { /* pas de piece jointe */ }
  return null;
}

async function setNicknameEverywhere(client, nickname) {
  let applied = 0;
  let failed = 0;
  const guilds = client && client.guilds && client.guilds.cache ? [...client.guilds.cache.values()] : [];
  for (const guild of guilds) {
    try {
      const me = guild && guild.members && (guild.members.me || (typeof guild.members.fetchMe === 'function' ? await guild.members.fetchMe().catch(() => null) : null));
      if (!me || typeof me.setNickname !== 'function') { failed++; continue; }
      await me.setNickname(nickname, 'Surnom configure via +configbot nickname');
      applied++;
    } catch (err) { failed++; }
  }
  return { applied, failed };
}

function configbotOverview(ctx, cfg) {
  const user = (ctx.client && ctx.client.user) || {};
  const avatar = typeof user.displayAvatarURL === 'function' ? user.displayAvatarURL({ size: 256, extension: 'png' }) : null;
  let banner = null;
  try { banner = typeof user.bannerURL === 'function' ? user.bannerURL({ size: 512 }) : null; } catch (err) { banner = null; }
  const entry = botEntryFor(ctx);
  let nickname = null;
  if (entry) nickname = cfg.nickname || null;
  else if (ctx.guild) {
    const store = ctx.state && ctx.state.store;
    nickname = store && typeof store.guild === 'function' ? (store.guild(ctx.guild.id).botNickname || null) : null;
  }
  const scope = entry ? 'bot hébergé de <@' + entry.userId + '>' : 'bot principal';
  return {
    embed: {
      color: 0x7C5CFF,
      title: emoji.sparkles + '  Configuration de ' + (user.username || 'ce bot'),
      description: '> Profil du **' + scope + '** — préfixe `' + ctx.prefix + '`.\n> Les modifications de pseudo, d\'avatar et de bannière sont appliquées immédiatement sur Discord.',
      thumbnail: avatar || undefined,
      fields: [
        { name: emoji.server + '  Compte', value: '**' + (user.tag || user.username || '—') + '**\n`' + (user.id || '—') + '`', inline: true },
        { name: emoji.rocket + '  Statut configuré', value: botConfig.describeStatus(cfg.status), inline: true },
        { name: emoji.online + '  Activité', value: botConfig.describeActivity(cfg.activity), inline: true },
        { name: emoji.sparkles + '  Avatar', value: avatar ? 'Défini' : 'Par défaut', inline: true },
        { name: emoji.info + '  Bannière', value: banner ? 'Définie' : 'Aucune', inline: true },
        { name: emoji.members + '  Surnom ' + (entry ? '(tous serveurs)' : '(ce serveur)'), value: nickname ? '**' + nickname + '**' : 'Aucun', inline: true },
        { name: emoji.help + '  Commandes', value: '`' + ctx.prefix + 'configbot pseudo <nom>` — pseudo global Discord (2 à 32 caractères)\n`' + ctx.prefix + 'configbot avatar <url|image>` — change l\'avatar\n`' + ctx.prefix + 'configbot banner <url|image>` — change la bannière\n`' + ctx.prefix + 'configbot nickname <texte|off>` — surnom du bot sur le serveur\n`' + ctx.prefix + 'configbot status <online|idle|dnd|invisible>` — statut de présence\n`' + ctx.prefix + 'configbot activity <playing|watching|listening|competing|streaming> <texte> [url]` — activité\n`' + ctx.prefix + 'configbot activity off` — activité par défaut\n`' + ctx.prefix + 'configbot reset` — remet statut, activité et surnom par défaut', inline: false },
      ],
      footer: { text: 'Image en pièce jointe ou lien PNG, JPEG, GIF ou WEBP (8 Mo max).' },
    },
  };
}

module.exports = (api) => {
  const B = (name, desc, fn, opts) => api.add(name, 'buyer', desc, fn, opts || {});

  B('mybot', 'Affiche l\'état de ton bot hébergé', async (ctx) => {
    const res = myEntry(ctx);
    if (!res) return 'Gestionnaire des bots hébergés indisponible.';
    if (!res.entry) return noBotEmbed(ctx);
    const pub = res.hosted.publicEntry(res.entry);
    const added = ts(pub.addedAt);
    const started = pub.startedAt ? ts(pub.startedAt) : null;
    let wsPing = null;
    try { if (res.entry.client && res.entry.client.ws) wsPing = Math.round(res.entry.client.ws.ping); } catch (err) { wsPing = null; }
    const owner = isOwnerId(ctx.state, ctx.author.id) && res.target !== String(ctx.author.id);
    const desc = pub.expired
      ? '### ' + emoji.cross + '  ' + (pub.botTag || pub.botName || 'Ton bot') + '\n> **Abonnement expiré** : ton bot est arrêté. Contacte le propriétaire pour le renouveler avec la durée de ton choix.'
      : '### ' + emoji.server + '  ' + (pub.botTag || pub.botName || 'Ton bot') + '\n> Ton bot est hébergé **24h/24** par ' + ctx.client.user.username + (owner ? '  •  fiche de <@' + pub.userId + '>' : '') + '.';
    return {
      embed: {
        color: pub.expired ? 0xEF4444 : 0xA855F7,
        title: emoji.server + '  Ton bot hébergé',
        description: desc,
        thumbnail: pub.avatar || undefined,
        fields: [
          { name: emoji.rocket + '  Statut', value: statusLabel(pub.status), inline: true },
          { name: emoji.ping + '  Latence', value: wsPing != null && Number.isFinite(wsPing) ? wsPing + ' ms' : '—', inline: true },
          { name: emoji.sparkles + '  Commandes', value: '**' + ctx.commands.total + '**  •  préfixe `' + ctx.prefix + '`', inline: true },
          { name: emoji.members + '  Acheteur', value: '<@' + pub.userId + '>\n`' + pub.userId + '`', inline: true },
          { name: emoji.random + '  Ajouté', value: added ? '<t:' + added + ':R>' : '—', inline: true },
          { name: emoji.stats + '  Expiration', value: expiryText(pub.expiresAt), inline: true },
          { name: emoji.online + '  En ligne depuis', value: started ? '<t:' + started + ':R>' : '—', inline: true },
          { name: emoji.sparkles + '  Emojis', value: emojiSyncText(pub.emojiSync), inline: true },
          { name: emoji.link + '  Invitation', value: pub.botId ? '`' + inviteFor(pub.botId) + '`' : '—', inline: false },
        ],
        footer: { text: pub.lastError ? 'Dernière erreur : ' + String(pub.lastError).slice(0, 120) : 'Gère ton bot avec ' + ctx.prefix + 'mybot, ' + ctx.prefix + 'mybot-restart, ' + ctx.prefix + 'mybot-invite et ' + ctx.prefix + 'configbot' },
      },
    };
  });

  B('configbot', 'Configure le profil du bot (pseudo, avatar, bannière, statut, activité, surnom)', async (ctx) => {
    if (!isBotOperator(ctx)) {
      return {
        embed: {
          color: 0xEF4444,
          title: emoji.cross + '  Accès refusé',
          description: hostedOwnerId(ctx)
            ? '> Seul le propriétaire de ce bot hébergé (ou le propriétaire du service) peut utiliser `' + ctx.prefix + 'configbot`.'
            : '> Seul le propriétaire du bot peut utiliser `' + ctx.prefix + 'configbot` sur le bot principal.',
        },
      };
    }
    const cfg = readBotConfig(ctx);
    const sub = String(ctx.args[0] || 'show').toLowerCase();
    const usage = () => ({
      embed: {
        color: 0x7C5CFF,
        title: emoji.help + '  +configbot',
        description: "> Configure le pseudo, l'avatar, la bannière, le statut et l'activité du bot.\n\n`" + ctx.prefix + "configbot` — aperçu de la configuration\n`" + ctx.prefix + "configbot pseudo <nom>` — pseudo global Discord\n`" + ctx.prefix + "configbot avatar <url|image>` — avatar\n`" + ctx.prefix + "configbot banner <url|image>` — bannière\n`" + ctx.prefix + "configbot nickname <texte|off>` — surnom sur le serveur\n`" + ctx.prefix + "configbot status <online|idle|dnd|invisible>` — statut\n`" + ctx.prefix + "configbot activity <type> <texte> [url]` — activité\n`" + ctx.prefix + "configbot activity off` — activité par défaut\n`" + ctx.prefix + "configbot reset` — réinitialise statut, activité et surnom",
      },
    });

    if (sub === 'show' || sub === 'voir' || sub === 'info' || sub === 'apercu' || sub === 'aperçu' || (sub === 'status' && !ctx.args[1])) {
      return configbotOverview(ctx, cfg);
    }
    if (sub === 'help' || sub === 'aide') return usage();

    if (sub === 'username' || sub === 'pseudo' || sub === 'name' || sub === 'nom') {
      const raw = ctx.args.slice(1).join(' ').trim();
      const checked = botConfig.validateUsername(raw);
      if (!checked.ok) return 'Utilisation: ' + ctx.prefix + 'configbot pseudo <nom> — ' + checked.error;
      const user = ctx.client && ctx.client.user;
      if (user && String(user.username).toLowerCase() === checked.value) return emoji.info + '  Le pseudo du bot est déjà **' + user.username + '**.';
      try {
        await ctx.client.user.setUsername(checked.value);
      } catch (err) {
        return emoji.error + '  Modification du pseudo impossible : ' + formatDiscordError(err);
      }
      const entry = botEntryFor(ctx);
      if (entry) {
        entry.botName = ctx.client.user.username;
        entry.botTag = ctx.client.user.tag || entry.botName;
        if (ctx.state && ctx.state.hosted && typeof ctx.state.hosted.persist === 'function') {
          try { await ctx.state.hosted.persist(); } catch (err) { /* sauvegarde locale deja faite */ }
        }
      }
      return { embed: { color: 0x22C55E, title: emoji.check + '  Pseudo modifié', description: '> Le pseudo global du bot est maintenant **' + ctx.client.user.username + '**.\n> ' + emoji.info + ' Discord limite les changements de pseudo à 2 par heure.' } };
    }

    if (sub === 'avatar' || sub === 'banniere' || sub === 'bannière' || sub === 'banner') {
      const isBanner = sub !== 'avatar';
      const source = ctx.args[1] || attachmentUrl(ctx);
      if (!source) return 'Utilisation: ' + ctx.prefix + 'configbot ' + (isBanner ? 'banner' : 'avatar') + ' <url ou image en pièce jointe>';
      const asset = await botConfig.fetchImageAsset(source);
      if (!asset.ok) return emoji.error + '  ' + asset.error;
      try {
        if (isBanner) {
          if (typeof ctx.client.user.setBanner !== 'function') return emoji.error + "  La bannière n'est pas prise en charge par cette version de discord.js.";
          await ctx.client.user.setBanner(asset.dataUri);
        } else {
          await ctx.client.user.setAvatar(asset.dataUri);
        }
      } catch (err) {
        return emoji.error + '  Modification ' + (isBanner ? 'de la bannière' : "de l'avatar") + ' impossible : ' + formatDiscordError(err);
      }
      const kb = Math.max(1, Math.round(asset.bytes / 1024));
      const imageUrl = isBanner && typeof ctx.client.user.bannerURL === 'function' ? ctx.client.user.bannerURL({ size: 1024 }) : undefined;
      const avatarUrl = !isBanner && typeof ctx.client.user.displayAvatarURL === 'function' ? ctx.client.user.displayAvatarURL({ size: 256 }) : undefined;
      return { embed: { color: 0x22C55E, title: emoji.check + '  ' + (isBanner ? 'Bannière' : 'Avatar') + ' mis à jour', description: '> ' + (isBanner ? 'La bannière' : "L'avatar") + ' de **' + (ctx.client.user.username || 'ce bot') + '** a été modifié' + (isBanner ? 'e' : '') + ' (' + asset.mime + ', ' + kb + ' Ko).', thumbnail: avatarUrl, image: imageUrl } };
    }

    if (sub === 'nickname' || sub === 'surnom') {
      if (!ctx.guild) return 'Cette commande doit etre utilisee dans un serveur.';
      const rest = ctx.args.slice(1).join(' ').trim();
      if (!rest) return 'Utilisation: ' + ctx.prefix + 'configbot nickname <texte|off>';
      const clear = /^(off|none|non|reset|clear|remove|defaut|défaut)$/i.test(rest);
      let value = null;
      if (!clear) {
        const checked = botConfig.validateNickname(rest);
        if (!checked.ok) return 'Utilisation: ' + ctx.prefix + 'configbot nickname <texte|off> — ' + checked.error;
        value = checked.value;
      }
      const me = ctx.guild.members && (ctx.guild.members.me || (typeof ctx.guild.members.fetchMe === 'function' ? await ctx.guild.members.fetchMe().catch(() => null) : null));
      if (!me || typeof me.setNickname !== 'function') return emoji.error + '  Impossible de modifier mon surnom sur ce serveur.';
      try {
        await me.setNickname(value, 'Surnom configure via +configbot nickname');
      } catch (err) {
        return emoji.error + '  Modification du surnom impossible : ' + formatDiscordError(err);
      }
      const entry = botEntryFor(ctx);
      if (entry) {
        cfg.nickname = value;
        const saved = await saveBotConfig(ctx, cfg);
        if (!saved.ok) return emoji.error + '  ' + saved.error;
        let appliedNote = '';
        if (value) {
          const res = await setNicknameEverywhere(ctx.client, value).catch(() => ({ applied: 1, failed: 0 }));
          appliedNote = ' sur **' + res.applied + '** serveur(s)' + (res.failed ? ' (' + res.failed + ' échec(s))' : '');
        }
        return value
          ? emoji.check + '  Surnom **' + value + '** enregistré et appliqué' + appliedNote + '.'
          : "Surnom retiré sur mes serveurs : j'utilise de nouveau mon pseudo global.";
      }
      const store = ctx.state && ctx.state.store;
      if (!store) return emoji.error + '  Configuration indisponible.';
      store.guild(ctx.guild.id).botNickname = value;
      await store.save();
      return value
        ? { embed: { color: 0x22C55E, title: emoji.check + '  Surnom enregistré', description: "> Sur ce serveur, je m'appelle maintenant **" + value + "**. Le réglage est conservé même après un redémarrage." } }
        : { embed: { color: 0x22C55E, title: emoji.check + '  Surnom retiré', description: "> Sur ce serveur, j'utilise de nouveau mon pseudo global **" + (ctx.client.user.username || 'Supermacy') + '**.' } };
    }

    if (sub === 'status' || sub === 'statut' || sub === 'presence') {
      const which = ctx.args[1];
      if (!which) return 'Utilisation: ' + ctx.prefix + 'configbot status <online|idle|dnd|invisible>';
      const status = botConfig.parseStatus(which);
      if (!status) return 'Statut inconnu. Choisis : `online`, `idle`, `dnd` ou `invisible` (apparaît hors ligne).';
      cfg.status = status;
      const saved = await saveBotConfig(ctx, cfg);
      if (!saved.ok) return emoji.error + '  ' + saved.error;
      const notes = { online: 'Le bot apparaît en ligne.', idle: 'Le bot apparaît inactif (lune jaune).', dnd: 'Le bot apparaît en Ne pas déranger (pastille rouge).', invisible: 'Le bot reste connecté et répond aux commandes, mais apparaît hors ligne.' };
      return { embed: { color: 0x22C55E, title: emoji.check + '  Statut mis à jour', description: '> Statut actuel : **' + botConfig.describeStatus(status) + '**.\n> ' + emoji.info + ' ' + notes[status] } };
    }

    if (sub === 'activity' || sub === 'activite' || sub === 'activité' || sub === 'jeu') {
      const parsed = botConfig.parseActivityArgs(ctx.args.slice(1));
      if (!parsed.ok) return 'Utilisation: ' + ctx.prefix + 'configbot activity <playing|watching|listening|competing|streaming> <texte> [url] — ' + parsed.error;
      cfg.activity = parsed.activity;
      const saved = await saveBotConfig(ctx, cfg);
      if (!saved.ok) return emoji.error + '  ' + saved.error;
      return { embed: { color: 0x22C55E, title: emoji.check + '  Activité mise à jour', description: '> Activité actuelle : ' + botConfig.describeActivity(parsed.activity) + '\n> ' + emoji.info + ' Utilise `' + ctx.prefix + 'configbot activity off` pour revenir à l\'activité par défaut.' } };
    }

    if (sub === 'reset' || sub === 'reinitialiser' || sub === 'réinitialiser' || sub === 'reinit') {
      cfg.status = 'online';
      cfg.activity = null;
      const entry = botEntryFor(ctx);
      if (entry) {
        cfg.nickname = null;
        const saved = await saveBotConfig(ctx, cfg);
        if (!saved.ok) return emoji.error + '  ' + saved.error;
        await setNicknameEverywhere(ctx.client, null).catch(() => null);
        return { embed: { color: 0x22C55E, title: emoji.check + '  Configuration réinitialisée', description: '> Statut remis sur **En ligne**, activité par défaut (`' + ctx.prefix + 'help`), surnom retiré sur mes serveurs.\n> Le pseudo global, l\'avatar et la bannière sont conservés.' } };
      }
      const saved = await saveBotConfig(ctx, cfg);
      if (!saved.ok) return emoji.error + '  ' + saved.error;
      const store = ctx.state && ctx.state.store;
      if (ctx.guild && store) {
        store.guild(ctx.guild.id).botNickname = null;
        await store.save();
        const me = ctx.guild.members && (ctx.guild.members.me || (typeof ctx.guild.members.fetchMe === 'function' ? await ctx.guild.members.fetchMe().catch(() => null) : null));
        if (me && typeof me.setNickname === 'function') await me.setNickname(null, 'Reset configbot').catch(() => null);
      }
      return { embed: { color: 0x22C55E, title: emoji.check + '  Configuration réinitialisée', description: '> Statut remis sur **En ligne**, activité par défaut (`' + ctx.prefix + 'help`) et surnom retiré sur ce serveur.\n> Le pseudo global, l\'avatar et la bannière sont conservés.' } };
    }

    return usage();
  }, { aliases: ['botprofile', 'profilbot'], usage: '[show|pseudo|avatar|banner|nickname|status|activity|reset]' });

  B('mybot-restart', 'Redémarre ton bot hébergé', async (ctx) => {
    const hosted = ctx.state && ctx.state.hosted;
    if (!hosted) return 'Gestionnaire des bots hébergés indisponible.';
    if (!hosted.get(ctx.author.id)) return noBotEmbed(ctx);
    const res = await hosted.restartBuyer(ctx.author.id);
    if (!res.ok) return { embed: { color: 0xEF4444, title: 'Redémarrage impossible', description: '> ' + res.error } };
    return { embed: { color: 0x22C55E, title: 'Ton bot redémarre', description: '> ' + emoji.check + ' **' + (res.entry.botTag || 'Ton bot') + '** est de nouveau connecté et prêt à répondre.' } };
  });

  B('mybot-invite', 'Donne le lien pour inviter ton bot hébergé sur ton serveur', async (ctx) => {
    const res = myEntry(ctx);
    if (!res) return 'Gestionnaire des bots hébergés indisponible.';
    if (!res.entry) return noBotEmbed(ctx);
    const pub = res.hosted.publicEntry(res.entry);
    return {
      embed: {
        color: pub.expired ? 0xEF4444 : 0xA855F7,
        title: emoji.link + '  Inviter ' + (pub.botTag || 'ton bot'),
        description: '> Clique sur le lien ci-dessous ou copie-le pour ajouter **' + (pub.botTag || 'ton bot') + '** à ton serveur :\n\n`' + inviteFor(pub.botId) + '`\n\n' + (pub.expired ? emoji.warning + ' **Abonnement expiré** : le bot est arrêté tant que le propriétaire ne l\'a pas renouvelé.' : emoji.info + ' Le bot est déjà en ligne et hébergé par ' + ctx.client.user.username + '.'),
        fields: [
          { name: emoji.server + '  Bot', value: '**' + (pub.botTag || '—') + '**\n`' + (pub.botId || '?') + '`', inline: true },
          { name: emoji.rocket + '  Statut', value: statusLabel(pub.status), inline: true },
        ],
      },
    };
  });

  B('buyer-guide', 'Explique comment fonctionne un bot acheté et hébergé', async (ctx) => {
    const guide = (ctx.state && ctx.state.invite) || null;
    return {
      embed: {
        color: 0xA855F7,
        title: emoji.random + '  Guide acheteur',
        description: '### ' + emoji.random + '  Ton bot, hébergé 24h/24\n> Tu as acheté un bot ? Le propriétaire l\'héberge pour toi : il reste connecté en permanence, même quand ton PC est éteint.\n\n' + emoji.info + ' **Comment ça marche ?**\n> **1.** Le propriétaire ajoute ton bot avec `+addbuyer <ton id> <token> <durée>` (ex. `1 mois`, `2 mois`, `1 an`, `permanent`)\n> **2.** Ton bot se connecte automatiquement avec les **' + ctx.commands.total + ' mêmes commandes**, les emojis synchronisés et le préfixe `' + ctx.prefix + '`\n> **3.** Invite-le sur ton serveur et profite jusqu\'à la fin de l\'abonnement.',
        fields: [
          { name: emoji.help + '  Commandes acheteur', value: '`' + ctx.prefix + 'mybot`  — état et infos de ton bot\n`' + ctx.prefix + 'mybot-restart`  — redémarrer ton bot\n`' + ctx.prefix + 'mybot-invite`  — lien d\'invitation de ton bot\n`' + ctx.prefix + 'configbot`  — profil du bot : pseudo, avatar, bannière, statut, activité, surnom', inline: false },
          { name: emoji.rules + '  Accès', value: 'Les commandes acheteur sont réservées aux personnes qui possèdent un bot hébergé. Les commandes propriétaire restent privées.', inline: false },
        ],
        footer: { text: guide ? 'Serveur d\'aide : ' + guide : 'Supermacy' },
      },
    };
  });
};

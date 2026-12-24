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
        footer: { text: pub.lastError ? 'Dernière erreur : ' + String(pub.lastError).slice(0, 120) : 'Gère ton bot avec ' + ctx.prefix + 'mybot, ' + ctx.prefix + 'mybot-restart et ' + ctx.prefix + 'mybot-invite' },
      },
    };
  });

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
          { name: emoji.help + '  Commandes acheteur', value: '`' + ctx.prefix + 'mybot`  — état et infos de ton bot\n`' + ctx.prefix + 'mybot-restart`  — redémarrer ton bot\n`' + ctx.prefix + 'mybot-invite`  — lien d\'invitation de ton bot', inline: false },
          { name: emoji.rules + '  Accès', value: 'Les commandes acheteur sont réservées aux personnes qui possèdent un bot hébergé. Les commandes propriétaire restent privées.', inline: false },
        ],
        footer: { text: guide ? 'Serveur d\'aide : ' + guide : 'Supermacy' },
      },
    };
  });
};

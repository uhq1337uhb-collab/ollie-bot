const { emoji } = require('./_emojis');

function ts(dateLike) {
  const ms = typeof dateLike === 'number' ? dateLike : Date.parse(dateLike || '');
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

function statusLabel(status) {
  if (status === 'online') return emoji.online + ' En ligne';
  if (status === 'starting') return emoji.rocket + ' Démarrage...';
  if (status === 'reconnecting') return emoji.ping + ' Reconnexion...';
  if (status === 'error') return emoji.error + ' Erreur';
  return emoji.offline + ' Hors ligne';
}

function inviteFor(botId) {
  return 'https://discord.com/api/oauth2/authorize?client_id=' + botId + '&permissions=8&scope=bot%20applications.commands';
}

module.exports = (api) => {
  const O = (name, desc, fn, opts) => api.add(name, 'owner', desc, fn, opts || {});

  O('addbuyer', 'Ajoute un bot hébergé pour un acheteur (ID + token)', async (ctx) => {
    const hosted = ctx.state && ctx.state.hosted;
    if (!hosted) {
      return { embed: { title: 'Indisponible', description: 'Le gestionnaire de bots hébergés n\'est pas actif.', color: 0xEF4444 } };
    }
    if (!ctx.args[0] || !ctx.args[1]) {
      return { embed: { color: 0xF59E0B, title: 'Ajout d\'un bot hébergé', description: '> **Utilisation :** `' + ctx.prefix + 'addbuyer <id utilisateur> <token du bot>`\n\n' + emoji.info + ' Le bot de l\'acheteur tournera 24h/24 ici, avec les mêmes commandes. Ton message contenant le token est supprimé automatiquement.' } };
    }
    try { if (ctx.message && typeof ctx.message.delete === 'function') await ctx.message.delete(); } catch (err) { /* token deja supprime */ }
    const res = await hosted.addBuyer(ctx.args[0], ctx.args[1], ctx.author.id);
    if (!res.ok) {
      return { embed: { color: 0xEF4444, title: 'Ajout impossible', description: '> ' + res.error + '\n\n' + emoji.info + ' Vérifie l\'ID utilisateur et le token du bot, puis réessaie.' } };
    }
    const e = res.entry;
    const added = ts(e.addedAt);
    return {
      embed: {
        color: 0x22C55E,
        title: 'Bot hébergé ajouté',
        description: '> ' + emoji.check + ' Le bot de <@' + e.userId + '> est maintenant **hébergé 24h/24** par ' + ctx.client.user.username + '.',
        thumbnail: e.avatar || undefined,
        fields: [
          { name: emoji.members + '  Acheteur', value: '<@' + e.userId + '>\n`' + e.userId + '`', inline: true },
          { name: emoji.rocket + '  Statut', value: statusLabel(e.status), inline: true },
          { name: emoji.server + '  Bot', value: '**' + (e.botTag || e.botName || 'Bot') + '**\n`' + (e.botId || '?') + '`', inline: true },
          { name: emoji.random + '  Ajouté', value: added ? '<t:' + added + ':R>' : '—', inline: true },
          { name: emoji.rules + '  Invitation', value: '`' + inviteFor(e.botId) + '`', inline: false },
        ],
        footer: { text: 'Bot hébergé par ' + ctx.client.user.username },
      },
    };
  }, { usage: '<id utilisateur> <token du bot>' });

  O('removebuyer', 'Retire et arrête le bot hébergé d\'un acheteur', async (ctx) => {
    const hosted = ctx.state && ctx.state.hosted;
    if (!hosted) return 'Gestionnaire des bots hébergés indisponible.';
    if (!ctx.args[0]) return 'Utilisation: ' + ctx.prefix + 'removebuyer <id utilisateur>';
    const res = await hosted.removeBuyer(ctx.args[0]);
    if (!res.ok) {
      return { embed: { color: 0xF59E0B, title: 'Aucun bot à retirer', description: '> ' + res.error } };
    }
    return {
      embed: {
        color: 0xEF4444,
        title: 'Bot hébergé retiré',
        description: '> ' + emoji.cross + ' Le bot de <@' + res.entry.userId + '> a été arrêté et retiré de l\'hébergement.',
        fields: [
          { name: emoji.server + '  Bot', value: '**' + (res.entry.botTag || '—') + '**\n`' + (res.entry.botId || '?') + '`', inline: true },
          { name: emoji.members + '  Acheteur', value: '<@' + res.entry.userId + '>', inline: true },
        ],
      },
    };
  }, { usage: '<id utilisateur>' });

  O('buyers', 'Liste tous les bots hébergés pour les acheteurs', async (ctx) => {
    const hosted = ctx.state && ctx.state.hosted;
    if (!hosted) return 'Gestionnaire des bots hébergés indisponible.';
    const list = hosted.listPublic();
    if (!list.length) {
      return { embed: { color: 0x7C5CFF, title: 'Aucun bot hébergé', description: '> ' + emoji.info + ' Aucun acheteur pour le moment.\n\nUtilise `' + ctx.prefix + 'addbuyer <id> <token>` pour héberger le premier bot.' } };
    }
    const online = list.filter((e) => e.status === 'online').length;
    const fields = list.slice(0, 24).map((e) => {
      const added = ts(e.addedAt);
      return {
        name: statusLabel(e.status) + '  •  ' + (e.botTag || e.botName || 'Bot'),
        value: '> **Acheteur :** <@' + e.userId + '> `' + e.userId + '`\n> **Bot :** `' + (e.botId || '?') + '`  •  ajouté ' + (added ? '<t:' + added + ':R>' : '—') + (e.lastError ? '\n> **Erreur :** `' + String(e.lastError).slice(0, 120) + '`' : ''),
        inline: false,
      };
    });
    if (list.length > 24) fields.push({ name: '…', value: '+' + (list.length - 24) + ' autres acheteurs', inline: false });
    return {
      embed: {
        color: 0x7C5CFF,
        title: 'Bots hébergés — ' + list.length,
        description: emoji.online + ' **' + online + '** en ligne  •  ' + emoji.offline + ' **' + (list.length - online) + '** hors ligne / erreur',
        fields: fields,
      },
    };
  });

  O('buyer-info', 'Affiche les détails d\'un bot hébergé', async (ctx) => {
    const hosted = ctx.state && ctx.state.hosted;
    if (!hosted) return 'Gestionnaire des bots hébergés indisponible.';
    if (!ctx.args[0]) return 'Utilisation: ' + ctx.prefix + 'buyer-info <id utilisateur>';
    const entry = hosted.get(require('../lib/hosted').normalizeId(ctx.args[0]));
    if (!entry) return { embed: { color: 0xF59E0B, title: 'Acheteur introuvable', description: '> Aucun bot hébergé pour `' + ctx.args[0] + '`.' } };
    const pub = hosted.publicEntry(entry);
    const added = ts(pub.addedAt);
    const started = pub.startedAt ? ts(pub.startedAt) : null;
    let wsPing = null;
    try { if (entry.client && entry.client.ws) wsPing = Math.round(entry.client.ws.ping); } catch (err) { wsPing = null; }
    return {
      embed: {
        color: 0x7C5CFF,
        title: (pub.botTag || 'Bot hébergé'),
        description: '> ' + emoji.info + ' Fiche complète du bot hébergé pour <@' + pub.userId + '>.',
        thumbnail: pub.avatar || undefined,
        fields: [
          { name: emoji.members + '  Acheteur', value: '<@' + pub.userId + '>\n`' + pub.userId + '`', inline: true },
          { name: emoji.rocket + '  Statut', value: statusLabel(pub.status), inline: true },
          { name: emoji.ping + '  Latence', value: wsPing != null && Number.isFinite(wsPing) ? wsPing + ' ms' : '—', inline: true },
          { name: emoji.server + '  Bot', value: '**' + (pub.botTag || '—') + '**\n`' + (pub.botId || '?') + '`', inline: true },
          { name: emoji.random + '  Ajouté', value: added ? '<t:' + added + ':F>' : '—', inline: true },
          { name: emoji.online + '  Connecté depuis', value: started ? '<t:' + started + ':R>' : '—', inline: true },
          { name: emoji.link + '  Invitation', value: pub.botId ? '`' + inviteFor(pub.botId) + '`' : '—', inline: false },
        ],
        footer: { text: pub.lastError ? 'Dernière erreur : ' + String(pub.lastError).slice(0, 120) : 'Bot hébergé par ' + ctx.client.user.username },
      },
    };
  }, { usage: '<id utilisateur>' });

  O('buyer-restart', 'Redémarre le bot hébergé d\'un acheteur', async (ctx) => {
    const hosted = ctx.state && ctx.state.hosted;
    if (!hosted) return 'Gestionnaire des bots hébergés indisponible.';
    if (!ctx.args[0]) return 'Utilisation: ' + ctx.prefix + 'buyer-restart <id utilisateur>';
    const res = await hosted.restartBuyer(ctx.args[0]);
    if (!res.ok) return { embed: { color: 0xEF4444, title: 'Redémarrage impossible', description: '> ' + res.error } };
    return { embed: { color: 0x22C55E, title: 'Bot redémarré', description: '> ' + emoji.check + ' Le bot de <@' + res.entry.userId + '> est de nouveau connecté : **' + (res.entry.botTag || res.entry.botName || 'Bot') + '**.' } };
  }, { usage: '<id utilisateur>' });

  O('owner-stats', 'Statistiques complètes du bot principal et des bots hébergés', async (ctx) => {
    const hosted = ctx.state && ctx.state.hosted;
    const st = hosted ? hosted.stats() : { total: 0, online: 0, error: 0 };
    const mem = process.memoryUsage();
    const fmt = (n) => (n / 1024 / 1024).toFixed(0) + ' MB';
    const up = ctx.state && ctx.state.startedAt ? Math.floor((Date.now() - ctx.state.startedAt) / 1000) : 0;
    let wsPing = 0;
    try { wsPing = Math.round(ctx.client.ws.ping); } catch (err) { wsPing = 0; }
    return {
      embed: {
        color: 0xF43F5E,
        title: emoji.rules + '  Supermacy — Console propriétaire',
        description: '> ' + emoji.info + ' Vue d\'ensemble de l\'hébergement et de l\'activité.',
        fields: [
          { name: emoji.online + '  Principal', value: '**' + ctx.client.user.tag + '**\n' + (wsPing >= 0 ? wsPing + ' ms' : '—'), inline: true },
          { name: emoji.server + '  Serveurs', value: String(ctx.client.guilds.cache.size), inline: true },
          { name: emoji.ping + '  Uptime', value: up ? Math.floor(up / 3600) + 'h ' + Math.floor((up % 3600) / 60) + 'm' : '—', inline: true },
          { name: emoji.random + '  Bots hébergés', value: '**' + st.total + '** total\n' + emoji.online + ' ' + st.online + ' en ligne  •  ' + emoji.error + ' ' + st.error + ' en erreur', inline: true },
          { name: emoji.stats + '  Mémoire', value: 'RSS ' + fmt(mem.rss) + '\nHeap ' + fmt(mem.heapUsed), inline: true },
          { name: emoji.sparkles + '  Commandes', value: '**' + ctx.commands.total + '** chargées\n' + (ctx.state && ctx.state.usage ? ctx.state.usage.executed + ' exécutées' : '—'), inline: true },
        ],
        footer: { text: 'Owner ID ' + (ctx.state && ctx.state.ownerId ? ctx.state.ownerId : '—') },
      },
    };
  });
};

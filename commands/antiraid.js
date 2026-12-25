const { emoji } = require('./_emojis');
const ui = require('./_ui');
const { resolveChannel, resolveMember, parseTime, formatDuration } = require('./_util');
const permissions = require('../lib/permissions');
const wl = require('../lib/whitelist');

function getStore(ctx) { return ctx.state && ctx.state.store; }
function getHost(ctx) { return ctx.state && ctx.state.antiraid; }

function guard(ctx) {
  if (!ctx.guild) return 'Commande serveur uniquement.';
  const store = getStore(ctx);
  const hosted = getHost(ctx);
  if (!store || !hosted) return 'Service anti-raid indisponible.';
  const cfg = store.guild(ctx.guild.id);
  if (!permissions.canManage(ctx, cfg, 'admin')) {
    return ui.permDeniedPayload(ctx, { name: 'antiraid', category: 'antiraid' }, {
      required: 'admin',
      userLevel: permissions.effectiveLevel(ctx, cfg),
    });
  }
  return null;
}

function actionLabel(action) {
  if (action === 'kick') return 'Expulsion des nouveaux comptes';
  if (action === 'lock') return 'Verrouillage des salons';
  return 'Verrouillage + expulsion';
}

function statusEmbed(ctx, cfg) {
  const now = Date.now();
  const active = !!(cfg.raidUntil && cfg.raidUntil > now);
  const until = active ? Math.floor(cfg.raidUntil / 1000) : null;
  const fields = [
    { name: emoji.check + '  État', value: cfg.enabled ? emoji.online + ' **Activé**' : emoji.offline + ' **Désactivé**', inline: true },
    { name: emoji.ping + '  Seuil', value: '**' + cfg.threshold + ' joins** en **' + cfg.windowSeconds + ' s**', inline: true },
    { name: emoji.members + '  Âge minimum', value: cfg.minAccountAgeDays > 0 ? '**' + cfg.minAccountAgeDays + ' jour(s)**' : 'Filtre désactivé', inline: true },
    { name: emoji.moderation + '  Action', value: actionLabel(cfg.action), inline: true },
    { name: emoji.rocket + '  Durée du lock', value: formatDuration((cfg.lockSeconds || 600) * 1000), inline: true },
    { name: emoji.folder + '  Salon de logs', value: cfg.logChannelId ? '<#' + cfg.logChannelId + '>' : 'Salon système', inline: true },
    { name: emoji.rules + '  Whitelist', value: cfg.whitelist.length + ' membre(s) • ' + ((cfg.whitelistRoles && cfg.whitelistRoles.length) || 0) + ' rôle(s)', inline: true },
    { name: emoji.warning + '  Raid en cours', value: active ? 'Oui — fin <t:' + until + ':R>' : 'Non', inline: true },
    { name: emoji.server + '  Salons verrouillés', value: String(cfg.lockedChannels.length), inline: true },
  ];
  return {
    embed: {
      color: active ? 0xEF4444 : (cfg.enabled ? 0x22C55E : 0x64748B),
      title: emoji.moderation + '  Anti-raid — ' + (active ? 'verrouillage actif' : (cfg.enabled ? 'protection active' : 'protection inactive')),
      description: '> Protège le serveur contre les vagues de joins, les comptes trop récents et les raids coordonnés.\n> Toutes les commandes de configuration sont réservées aux administrateurs.',
      fields,
      footer: 'Configure avec +antiraid-on, +antiraid-threshold, +antiraid-age, +antiraid-action ou +antiraid-lock.',
    },
  };
}

function okEmbed(title, description, color) {
  return { embed: { color: color || 0x22C55E, title, description: '> ' + description } };
}

module.exports = (api) => {
  const A = (name, desc, fn, opts) => api.add(name, 'antiraid', desc, fn, opts || {});
  const miss = (u) => 'Utilisation: +' + u;

  A('antiraid', 'Affiche la configuration et l\'état de l\'anti-raid', ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const cfg = getStore(ctx).guild(ctx.guild.id).antiraid;
    return statusEmbed(ctx, cfg);
  });

  A('antiraid-on', 'Active l\'anti-raid sur le serveur', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id).antiraid;
    cfg.enabled = true;
    cfg.enabledAt = new Date().toISOString();
    cfg.enabledBy = ctx.author.id;
    getHost(ctx).joinTimes.delete(ctx.guild.id);
    await store.save();
    return {
      embed: {
        color: 0x22C55E,
        title: emoji.check + '  Anti-raid activé',
        description: '> ' + emoji.online + ' **' + ctx.guild.name + '** est maintenant protégé.\n\nLes nouveaux membres avec un compte de moins de **' + cfg.minAccountAgeDays + ' jour(s)** seront expulsés, et **' + cfg.threshold + ' joins en ' + cfg.windowSeconds + ' s** déclencheront le mode raid.',
        fields: [
          { name: emoji.moderation + '  Action', value: actionLabel(cfg.action), inline: false },
          { name: emoji.rules + '  Exceptions', value: 'Propriétaire du serveur, owner du bot et **' + cfg.whitelist.length + '** membre(s) en whitelist.', inline: false },
        ],
        footer: 'Personnalise avec +antiraid-threshold, +antiraid-age et +antiraid-action.',
      },
    };
  });

  A('antiraid-off', 'Désactive l\'anti-raid et lève le verrouillage', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id).antiraid;
    cfg.enabled = false;
    cfg.enabledAt = null;
    cfg.enabledBy = null;
    getHost(ctx).joinTimes.delete(ctx.guild.id);
    const unlocked = await getHost(ctx).stopGuild(ctx.guild, { reason: 'Anti-raid désactivé par un administrateur', alert: false, force: true });
    return {
      embed: {
        color: 0x64748B,
        title: emoji.offline + '  Anti-raid désactivé',
        description: '> La protection join/raid est coupée sur **' + ctx.guild.name + '**.' + (unlocked ? '\n> **' + unlocked + '** salon(s) ont été déverrouillés.' : ''),
      },
    };
  }, { admin: true });

  A('antiraid-threshold', 'Définit le nombre de joins et la fenêtre de détection', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const n = Number(ctx.args[0]);
    const sec = Number(ctx.args[1]);
    if (!Number.isInteger(n) || n < 2 || n > 50 || !Number.isInteger(sec) || sec < 3 || sec > 120) return miss('antiraid-threshold <joins 2-50> <secondes 3-120>');
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id).antiraid;
    cfg.threshold = n;
    cfg.windowSeconds = sec;
    await store.save();
    return okEmbed(emoji.ping + '  Seuil anti-raid mis à jour', 'Déclenchement à partir de **' + n + ' joins en ' + sec + ' s**.');
  }, { usage: '<joins 2-50> <secondes 3-120>', admin: true });

  A('antiraid-age', 'Définit l\'âge minimum du compte à l\'arrivée (0 = désactivé)', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const days = Number(ctx.args[0]);
    if (!Number.isInteger(days) || days < 0 || days > 365) return miss('antiraid-age <jours 0-365>');
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id).antiraid;
    cfg.minAccountAgeDays = days;
    await store.save();
    return okEmbed(emoji.members + '  Filtre d\'âge mis à jour', days === 0 ? 'Les nouveaux comptes ne sont plus filtrés par âge.' : 'Les comptes créés depuis moins de **' + days + ' jour(s)** seront expulsés à l\'arrivée.');
  }, { usage: '<jours 0-365>', admin: true });

  A('antiraid-action', 'Définit l\'action en cas de raid (kick, lock ou both)', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const action = String(ctx.args[0] || '').toLowerCase();
    if (!['kick', 'lock', 'both'].includes(action)) return miss('antiraid-action <kick|lock|both>');
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id).antiraid;
    cfg.action = action;
    await store.save();
    return okEmbed(emoji.moderation + '  Action anti-raid mise à jour', '**' + actionLabel(action) + '**' + (action === 'kick' ? ' pendant la durée du raid.' : ' et blocage des messages des @everyone sur les salons texte.'));
  }, { usage: '<kick|lock|both>', admin: true });

  A('antiraid-duration', 'Définit la durée du verrouillage automatique', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const ms = parseTime(ctx.args[0]);
    if (ms === null || ms < 30000 || ms > 86400000) return miss('antiraid-duration <durée ex: 10m, 1h, 600s>');
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id).antiraid;
    cfg.lockSeconds = Math.round(ms / 1000);
    await store.save();
    return okEmbed(emoji.rocket + '  Durée du verrouillage mise à jour', 'Le verrouillage automatique durera **' + formatDuration(ms) + '** avant de se lever tout seul.');
  }, { usage: '<durée>', admin: true });

  A('antiraid-lock', 'Verrouille immédiatement les salons et active le mode raid', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const host = getHost(ctx);
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id).antiraid;
    await host.triggerRaid(ctx.guild, cfg, { manual: true });
    const until = Math.floor((cfg.raidUntil || Date.now()) / 1000);
    return {
      embed: {
        color: 0xEF4444,
        title: emoji.cross + '  Verrouillage anti-raid activé',
        description: '> Les salons texte sont verrouillés et les nouveaux joins non whitelistés sont refusés.\n> Fin automatique <t:' + until + ':R> — lève le verrouillage avec **' + ctx.prefix + 'antiraid-unlock**.',
        fields: [
          { name: emoji.moderation + '  Salons verrouillés', value: String(cfg.lockedChannels.length), inline: true },
          { name: emoji.ping + '  Fin auto', value: '<t:' + until + ':T>', inline: true },
        ],
      },
    };
  }, { admin: true });

  A('antiraid-unlock', 'Lève immédiatement le verrouillage anti-raid', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const unlocked = await getHost(ctx).stopGuild(ctx.guild, { reason: 'Verrouillage levé par un administrateur', alert: false, force: true });
    return okEmbed(emoji.check + '  Verrouillage levé', unlocked ? '**' + unlocked + '** salon(s) déverrouillé(s), le serveur est de nouveau ouvert.' : 'Aucun salon n\'était verrouillé.');
  }, { admin: true });

  A('antiraid-whitelist', 'Gère les membres épargnés par l\'anti-raid', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id).antiraid;
    const sub = String(ctx.args[0] || 'list').toLowerCase();
    if (sub === 'list' || !['add', 'remove', 'del'].includes(sub)) {
      const list = cfg.whitelist.slice(0, 20).map(id => '<@' + id + '>  (' + id + ')');
      if (cfg.whitelist.length > 20) list.push('… +' + (cfg.whitelist.length - 20) + ' autres');
      return {
        embed: {
          color: 0x0EA5E9,
          title: emoji.rules + '  Whitelist anti-raid — ' + cfg.whitelist.length,
          description: list.length ? list.join('\n') : '> Aucun membre en whitelist.\n> Ajoute-en avec **' + ctx.prefix + 'antiraid-whitelist add <membre>**.',
          footer: 'Les membres et rôles whitelistés ne sont jamais expulsés, bannis ou bloqués par l\'anti-raid ni par +kickall. Gère les rôles avec +wl.',
        },
      };
    }
    let userId = null;
    let label = '';
    const member = await resolveMember(ctx.message, ctx.args[1]);
    if (member) { userId = member.id; label = '<@' + member.id + '>'; }
    else if (/^\d{17,20}$/.test(String(ctx.args[1] || ''))) { userId = String(ctx.args[1]); label = '<@' + userId + '>'; }
    if (!userId) return miss('antiraid-whitelist <add|remove|list> <membre>');
    if (sub === 'add') {
      if (cfg.whitelist.includes(userId)) return okEmbed(emoji.info + '  Déjà en whitelist', label + ' est déjà épargné par l\'anti-raid.', 0x0EA5E9);
      if (userId === ctx.client.user.id) return okEmbed(emoji.info + '  Inutile', 'Le bot lui-même est déjà épargné.', 0x0EA5E9);
      cfg.whitelist.push(userId);
      cfg.whitelist = [...new Set(cfg.whitelist)];
      await store.save();
      return okEmbed(emoji.check + '  Ajouté à la whitelist', label + ' ne sera plus expulsé ni bloqué par l\'anti-raid.');
    }
    if (!cfg.whitelist.includes(userId)) return okEmbed(emoji.info + '  Absent de la whitelist', label + ' n\'y figure pas.', 0x0EA5E9);
    cfg.whitelist = cfg.whitelist.filter(id => id !== userId);
    await store.save();
    return okEmbed(emoji.check + '  Retiré de la whitelist', label + ' est de nouveau soumis aux règles anti-raid.', 0xF59E0B);
  }, { usage: '<add|remove|list> [membre]', admin: true });

  A('antiraid-logs', 'Définit le salon où sont envoyées les alertes anti-raid', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id).antiraid;
    if (!ctx.args[0] || /^(off|none|reset)$/i.test(ctx.args[0])) {
      cfg.logChannelId = null;
      await store.save();
      return okEmbed(emoji.folder + '  Logs anti-raid désactivés', 'Les alertes seront envoyées dans le salon système du serveur.', 0x64748B);
    }
    const channel = resolveChannel(ctx, ctx.args[0]);
    if (!channel || typeof channel.send !== 'function') return miss('antiraid-logs <#salon|off>');
    cfg.logChannelId = channel.id;
    await store.save();
    return okEmbed(emoji.folder + '  Salon de logs défini', 'Les alertes anti-raid arrivent maintenant dans <#' + channel.id + '>.');
  }, { usage: '<#salon|off>', admin: true });

  A('wl', 'Ouvre le sélecteur de whitelist (rôles et membres protégés)', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const store = getStore(ctx);
    const cfg = wl.ensureCfg(store.guild(ctx.guild.id).antiraid);
    const sub = String(ctx.args[0] || '').toLowerCase();
    if (sub === 'clear' || sub === 'reset' || sub === 'vider') {
      const removed = wl.clearWhitelist(cfg);
      await store.save();
      const panel = wl.buildPanel(ctx, ctx.guild, cfg);
      panel.embed.color = 0x22C55E;
      panel.embed.title = emoji.check + '  Whitelist vidée';
      panel.embed.description = '> **' + removed + '** entrée(s) retirée(s). Plus aucun rôle ni membre n\'est protégé automatiquement.\n> Utilise les menus ci-dessous pour ajouter de nouvelles protections.';
      return panel;
    }
    if (wl.cleanCfg(ctx.guild, cfg)) await store.save();
    return wl.buildPanel(ctx, ctx.guild, cfg);
  }, { aliases: ['whitelist'], usage: '[clear]' });
};

const { emoji } = require('./_emojis');
const ui = require('./_ui');
const { resolveRole, resolveMember } = require('./_util');
const permissions = require('../lib/permissions');

function getStore(ctx) { return ctx.state && ctx.state.store; }

function guard(ctx) {
  if (!ctx.guild) return 'Commande serveur uniquement.';
  const store = getStore(ctx);
  if (!store) return 'Système de permissions indisponible.';
  const cfg = store.guild(ctx.guild.id);
  if (!permissions.canManage(ctx, cfg, 'admin')) {
    return ui.permDeniedPayload(ctx, { name: 'perms', category: 'perms' }, {
      required: 'admin',
      userLevel: permissions.effectiveLevel(ctx, cfg),
    });
  }
  return null;
}

function levelList() { return permissions.LEVELS.join(', '); }

function renderMap(obj, formatter, max) {
  const entries = Object.entries(obj || {});
  if (!entries.length) return 'Aucun';
  const limit = max || 15;
  const lines = entries.slice(0, limit).map(([k, v]) => formatter(k, v));
  if (entries.length > limit) lines.push('… +' + (entries.length - limit) + ' autre(s)');
  return lines.join('\n').slice(0, 1024);
}

function overview(ctx, cfg) {
  const perms = cfg.perms;
  const level = permissions.effectiveLevel(ctx, cfg);
  const categories = Object.keys(ctx.commands.categories).sort();
  const defaults = categories.map(cat => {
    const req = (perms.categories && perms.categories[cat]) || permissions.DEFAULT_CATEGORY_LEVELS[cat] || 'everyone';
    const base = permissions.DEFAULT_CATEGORY_LEVELS[cat] || 'everyone';
    const changed = perms.categories && perms.categories[cat] && perms.categories[cat] !== base;
    return '+ ' + cat.padEnd(11) + '  ' + permissions.label(req).padEnd(16) + (changed ? ' (modifié)' : '');
  });
  return {
    embed: {
      color: 0x0EA5E9,
      title: emoji.rules + '  Permissions de ' + ctx.guild.name,
      description: '### ' + emoji.sparkles + '  Ton niveau : **' + permissions.label(level) + '**\n> Les permissions Discord comptent aussi : Administrateur/Gérer le serveur → **Administrateur**, Gérer les messages/Expulser/Bannir/Modérer → **Modérateur**.\n> Personne ne peut configurer les permissions sans être au moins **Administrateur**.',
      fields: [
        { name: emoji.folder + '  Niveaux par catégorie', value: '\`\`\`\n' + defaults.join('\n') + '\n\`\`\`', inline: false },
        { name: emoji.stats + '  Surcharges', value: '**' + Object.keys(perms.commands || {}).length + '** commande(s)\n**' + Object.keys(perms.categories || {}).length + '** catégorie(s)\n**' + Object.keys(perms.roles || {}).length + '** rôle(s)\n**' + Object.keys(perms.users || {}).length + '** membre(s)', inline: true },
        { name: emoji.rules + '  Niveaux disponibles', value: '**everyone** → tout le monde\n**mod** → modérateur\n**admin** → administrateur\n**owner** → propriétaire', inline: true },
        { name: emoji.clipboard + '  Commandes', value: '**' + ctx.prefix + 'perms-set <commande> <niveau|reset>**\n**' + ctx.prefix + 'perms-category <catégorie> <niveau|reset>**\n**' + ctx.prefix + 'perms-role <rôle> <niveau|reset>**\n**' + ctx.prefix + 'perms-user <membre> <niveau|reset>**\n**' + ctx.prefix + 'perms-reset** — remet tout à zéro', inline: false },
      ],
      footer: 'Les commandes owner restent réservées à l\'owner du bot et les commandes buyer aux acheteurs.',
    },
  };
}

module.exports = (api) => {
  const P = (name, desc, fn, opts) => api.add(name, 'perms', desc, fn, opts || {});
  const miss = (u) => 'Utilisation: +' + u;

  P('perms', 'Affiche la configuration des permissions du serveur', ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    return overview(ctx, getStore(ctx).guild(ctx.guild.id));
  });

  P('perms-set', 'Définit le niveau requis pour une commande', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const raw = String(ctx.args[0] || '').toLowerCase().replace(/^\+/, '');
    const levelRaw = ctx.args[1];
    if (!raw || !levelRaw) return miss('perms-set <commande> <everyone|mod|admin|owner|reset>');
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id);
    const cmd = ctx.commands.commands.get(raw) || ctx.commands.commands.get(ctx.commands.aliases.get(raw));
    if (!cmd) return 'Commande inconnue: ' + raw + '.';
    if (/^(reset|default|defaut|défaut)$/i.test(levelRaw)) {
      delete cfg.perms.commands[cmd.name];
      await store.save();
      return { embed: { color: 0x22C55E, title: emoji.check + '  Surcharge retirée', description: '> La commande **' + ctx.prefix + cmd.name + '** suit de nouveau le niveau de sa catégorie (**' + permissions.label(permissions.requiredLevel(cmd, cfg)) + '**).' } };
    }
    const level = permissions.normalizeLevel(levelRaw);
    if (!level) return miss('perms-set <commande> <everyone|mod|admin|owner|reset>');
    cfg.perms.commands[cmd.name] = level;
    await store.save();
    return { embed: { color: 0x0EA5E9, title: emoji.rules + '  Permission mise à jour', description: '> **' + ctx.prefix + cmd.name + '** requiert maintenant le niveau **' + permissions.label(level) + '**.', fields: [{ name: emoji.info + '  Niveaux', value: levelList(), inline: false }] } };
  }, { usage: '<commande> <niveau|reset>' });

  P('perms-category', 'Définit le niveau requis pour toute une catégorie', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const cat = String(ctx.args[0] || '').toLowerCase();
    const levelRaw = ctx.args[1];
    if (!cat || !levelRaw) return miss('perms-category <catégorie> <everyone|mod|admin|owner|reset>');
    if (!ctx.commands.categories.has(cat)) return 'Catégorie inconnue: ' + cat + '. Catégories : ' + [...ctx.commands.categories.keys()].join(', ');
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id);
    const meta = ui.metaFor(cat);
    if (/^(reset|default|defaut|défaut)$/i.test(levelRaw)) {
      delete cfg.perms.categories[cat];
      await store.save();
      const fallback = permissions.DEFAULT_CATEGORY_LEVELS[cat] || 'everyone';
      return { embed: { color: 0x22C55E, title: emoji.check + '  Surcharge retirée', description: '> La catégorie **' + meta.label + '** suit de nouveau le niveau par défaut (**' + permissions.label(fallback) + '**).' } };
    }
    const level = permissions.normalizeLevel(levelRaw);
    if (!level) return miss('perms-category <catégorie> <everyone|mod|admin|owner|reset>');
    cfg.perms.categories[cat] = level;
    await store.save();
    return { embed: { color: 0x0EA5E9, title: emoji.rules + '  Catégorie mise à jour', description: '> La catégorie **' + meta.label + '** (' + ctx.commands.categories.get(cat) + ' commandes) requiert maintenant le niveau **' + permissions.label(level) + '**.' } };
  }, { usage: '<catégorie> <niveau|reset>' });

  P('perms-role', 'Accorde un niveau de permission à un rôle', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const levelRaw = ctx.args.slice(1).join(' ');
    const role = resolveRole(ctx, ctx.args[0]);
    if (!role) return miss('perms-role <@rôle|nom|id> <everyone|mod|admin|owner|reset>');
    if (!levelRaw) return miss('perms-role <@rôle|nom|id> <niveau|reset>');
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id);
    if (/^(reset|remove|del|delete|retirer)$/i.test(levelRaw)) {
      delete cfg.perms.roles[role.id];
      await store.save();
      return { embed: { color: 0x22C55E, title: emoji.check + '  Rôle retiré', description: '> Le rôle <@&' + role.id + '> n\'accorde plus de niveau personnalisé.' } };
    }
    const level = permissions.normalizeLevel(levelRaw);
    if (!level) return miss('perms-role <@rôle|nom|id> <everyone|mod|admin|owner|reset>');
    cfg.perms.roles[role.id] = level;
    await store.save();
    return { embed: { color: 0x0EA5E9, title: emoji.rules + '  Rôle mis à jour', description: '> Les membres avec <@&' + role.id + '> ont maintenant le niveau **' + permissions.label(level) + '** (ou plus).', fields: [{ name: emoji.info + '  Niveaux', value: levelList(), inline: false }] } };
  }, { usage: '<rôle> <niveau|reset>' });

  P('perms-user', 'Accorde un niveau de permission à un membre', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const rawLevel = ctx.args.slice(1).join(' ');
    const member = await resolveMember(ctx.message, ctx.args[0]);
    if (!member) return miss('perms-user <@membre|id> <everyone|mod|admin|owner|reset>');
    if (!rawLevel) return miss('perms-user <@membre|id> <niveau|reset>');
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id);
    if (/^(reset|remove|del|delete|retirer)$/i.test(rawLevel)) {
      delete cfg.perms.users[member.id];
      await store.save();
      return { embed: { color: 0x22C55E, title: emoji.check + '  Membre retiré', description: '> <@' + member.id + '> n\'a plus de niveau personnalisé.' } };
    }
    const level = permissions.normalizeLevel(rawLevel);
    if (!level) return miss('perms-user <@membre|id> <everyone|mod|admin|owner|reset>');
    cfg.perms.users[member.id] = level;
    await store.save();
    return { embed: { color: 0x0EA5E9, title: emoji.rules + '  Membre mis à jour', description: '> <@' + member.id + '> a maintenant le niveau **' + permissions.label(level) + '** (ou plus).', fields: [{ name: emoji.info + '  Niveaux', value: levelList(), inline: false }] } };
  }, { usage: '<membre> <niveau|reset>' });

  P('perms-reset', 'Réinitialise toutes les permissions personnalisées du serveur', async ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const store = getStore(ctx);
    const cfg = store.guild(ctx.guild.id);
    cfg.perms = { categories: {}, commands: {}, roles: {}, users: {} };
    await store.save();
    return { embed: { color: 0x22C55E, title: emoji.check + '  Permissions réinitialisées', description: '> Toutes les surcharges du serveur ont été effacées. Les niveaux par défaut s\'appliquent de nouveau : modération et rôles → **Modérateur**, anti-raid et permissions → **Administrateur**, le reste → **Tout le monde**.' } };
  });

  P('perms-overrides', 'Liste toutes les surcharges de permissions du serveur', ctx => {
    const blocked = guard(ctx);
    if (blocked) return blocked;
    const cfg = getStore(ctx).guild(ctx.guild.id);
    const p = cfg.perms;
    const commands = renderMap(p.commands, (k, v) => '+ ' + k + '  →  ' + permissions.label(v));
    const categories = renderMap(p.categories, (k, v) => '+ ' + k + '  →  ' + permissions.label(v));
    const roles = renderMap(p.roles, (k, v) => '<@&' + k + '>  →  ' + permissions.label(v));
    const users = renderMap(p.users, (k, v) => '<@' + k + '>  →  ' + permissions.label(v));
    return {
      embed: {
        color: 0x0EA5E9,
        title: emoji.clipboard + '  Surcharges de permissions',
        fields: [
          { name: emoji.folder + '  Catégories', value: '\`\`\`\n' + categories + '\n\`\`\`', inline: false },
          { name: emoji.clipboard + '  Commandes', value: '\`\`\`\n' + commands + '\n\`\`\`', inline: false },
          { name: emoji.roles + '  Rôles', value: roles, inline: true },
          { name: emoji.members + '  Membres', value: users, inline: true },
        ],
        footer: 'Utilise +perms-reset pour tout effacer.',
      },
    };
  });
};

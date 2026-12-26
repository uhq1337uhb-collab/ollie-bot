const { ChannelType } = require('discord.js');
const permissions = require('../lib/permissions');
const tickets = require('../lib/tickets');
const { resolveMember, resolveRole, resolveChannel } = require('./_util');
const { emoji } = require('./_emojis');

function normalizeWord(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
function isAdmin(ctx) {
  const store = ctx.state && ctx.state.store;
  const gcfg = ctx.guild && store && typeof store.guild === 'function' ? store.guild(ctx.guild.id) : null;
  const level = permissions.effectiveLevel(ctx, gcfg);
  return permissions.rank(level) >= permissions.rank('admin');
}
function adminDenied() {
  return 'Permission Administrateur requise.';
}
async function resolveCategoryArg(ctx, arg) {
  const raw = String(arg || '').trim();
  if (!raw) return null;
  const idMatch = raw.match(/[0-9]{17,20}/);
  const channels = ctx.guild && ctx.guild.channels;
  if (!channels) return null;
  const isCategory = (ch) => ch && Number(ch.type) === ChannelType.GuildCategory;
  if (idMatch) {
    let found = channels.cache && typeof channels.cache.get === 'function' ? channels.cache.get(idMatch[0]) : null;
    if (!found && typeof channels.fetch === 'function') found = await channels.fetch(idMatch[0]).catch(() => null);
    if (isCategory(found)) return found;
  }
  const needle = normalizeWord(raw.replace(/^#/, ''));
  const allChannels = channels.cache && typeof channels.cache.values === 'function' ? [...channels.cache.values()] : [];
  const list = allChannels.filter(isCategory);
  return list.find((c) => normalizeWord(c.name) === needle) || list.find((c) => normalizeWord(c.name).includes(needle)) || null;
}
async function resolveLogArg(ctx, arg) {
  const raw = String(arg || '').trim();
  if (!raw) return null;
  const low = normalizeWord(raw);
  if (['off', 'none', 'reset', 'aucun', 'desactive', 'disable'].includes(low)) return { reset: true, channel: null };
  let channel = resolveChannel(ctx, raw);
  if (!channel && ctx.guild && ctx.guild.channels && ctx.guild.channels.cache && typeof ctx.guild.channels.cache.values === 'function') {
    const needle = normalizeWord(raw.replace(/^#/, ''));
    const channels = [...ctx.guild.channels.cache.values()].filter((c) => c && typeof c.send === 'function' && Number(c.type) !== ChannelType.GuildCategory);
    channel = channels.find((c) => normalizeWord(c.name) === needle) || channels.find((c) => normalizeWord(c.name).includes(needle)) || null;
  }
  const idMatch = raw.match(/[0-9]{17,20}/);
  if (!channel && idMatch && ctx.guild.channels && typeof ctx.guild.channels.fetch === 'function') {
    channel = await ctx.guild.channels.fetch(idMatch[0]).catch(() => null);
  }
  if (!channel || typeof channel.send !== 'function') return null;
  if (Number(channel.type) === ChannelType.GuildCategory) return null;
  return { reset: false, channel };
}
function supportListText(cfg) {
  if (!cfg.supportRoles || !cfg.supportRoles.length) return 'Aucun rôle support (administrateurs et modérateurs uniquement).';
  return cfg.supportRoles.map((id) => '<@&' + id + '>').join(', ').slice(0, 1024);
}
function showConfigEmbed(cfg) {
  return {
    color: 0x0EA5E9,
    title: emoji.settings + '  Configuration des tickets',
    description: '> Gère la catégorie, le journal et l\'équipe support du système de tickets.',
    fields: [
      { name: emoji.folder + '  Catégorie', value: cfg.categoryId ? '<#' + cfg.categoryId + '>' : 'Automatique (`Tickets`)', inline: true },
      { name: emoji.clipboard + '  Journal', value: cfg.logChannelId ? '<#' + cfg.logChannelId + '>' : 'Journal serveur (`+config logs`)', inline: true },
      { name: emoji.members + '  Rôles support', value: supportListText(cfg), inline: false },
      { name: emoji.stats + '  Tickets ouverts', value: String(Object.keys(cfg.open || {}).length), inline: true },
      { name: emoji.vote + '  Prochain numéro', value: '#' + tickets.padNumber((Number(cfg.counter) || 0) + 1), inline: true },
    ],
  };
}

module.exports = (api) => {
  const T = (name, desc, fn, opts) => api.add(name, 'tickets', desc, fn, opts || {});
  const miss = (u) => 'Utilisation: +' + u;

  T('ticket', 'Ouvre un ticket privé avec le staff', async (ctx) => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    const res = await tickets.openTicket({
      state: ctx.state,
      guild: ctx.guild,
      client: ctx.client,
      user: ctx.author,
      member: ctx.member,
      subject: ctx.argString,
    });
    if (!res.ok) return emoji.error + '  ' + res.error;
    return {
      embed: {
        color: 0x22C55E,
        title: emoji.check + '  Ticket ouvert',
        description: '> Ton ticket **#' + tickets.padNumber(res.record.number) + '** est ouvert : <#' + res.channel.id + '>' + (res.record.subject ? '\n> Sujet : **' + res.record.subject + '**' : ''),
      },
    };
  }, { usage: '[sujet]' });

  T('ticket-panel', "Envoie le panneau d'ouverture de tickets", async (ctx) => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    if (!isAdmin(ctx)) return adminDenied();
    const store = ctx.state && ctx.state.store;
    if (!store) return 'Stockage indisponible.';
    const gcfg = store.guild(ctx.guild.id);
    return tickets.buildPanel(gcfg, ctx.argString);
  }, { usage: '[message]', admin: true });

  T('ticket-close', 'Ferme le ticket courant', async (ctx) => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    const res = await tickets.closeTicket({
      state: ctx.state,
      guild: ctx.guild,
      client: ctx.client,
      channel: ctx.channel,
      user: ctx.author,
      member: ctx.member,
      reason: ctx.argString,
    });
    if (!res.ok) return emoji.error + '  ' + res.error;
    return { embed: res.embed };
  }, { usage: '[raison]' });

  T('ticket-claim', 'Prend en charge le ticket courant', async (ctx) => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    const res = await tickets.claimTicket({
      state: ctx.state,
      guild: ctx.guild,
      channel: ctx.channel,
      user: ctx.author,
      member: ctx.member,
    });
    if (!res.ok) return emoji.error + '  ' + res.error;
    if (res.already) return 'Ce ticket est déjà pris en charge par toi.';
    return {
      embed: {
        color: 0x22C55E,
        title: emoji.check + '  Ticket pris en charge',
        description: '> <@' + ctx.author.id + '> prend en charge le ticket **#' + tickets.padNumber(res.record.number) + '**.',
      },
    };
  });

  T('ticket-unclaim', 'Libère la prise en charge du ticket courant', async (ctx) => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    const res = await tickets.unclaimTicket({
      state: ctx.state,
      guild: ctx.guild,
      channel: ctx.channel,
      user: ctx.author,
      member: ctx.member,
    });
    if (!res.ok) return emoji.error + '  ' + res.error;
    return {
      embed: {
        color: 0xF59E0B,
        title: emoji.unlock + '  Ticket libéré',
        description: '> <@' + ctx.author.id + '> libère le ticket **#' + tickets.padNumber(res.record.number) + '**.',
      },
    };
  });

  T('ticket-config', 'Configure le système de tickets', async (ctx) => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    if (!isAdmin(ctx)) return adminDenied();
    const store = ctx.state && ctx.state.store;
    if (!store) return 'Stockage indisponible.';
    const gcfg = store.guild(ctx.guild.id);
    const cfg = tickets.ensureTicketConfig(gcfg);
    const sub = normalizeWord(ctx.args[0]);
    if (!sub || sub === 'show' || sub === 'voir' || sub === 'config') return { embed: showConfigEmbed(cfg) };
    if (sub === 'category' || sub === 'categorie') {
      const arg = ctx.args.slice(1).join(' ').trim();
      if (!arg) return miss('ticket-config category <catégorie|auto>');
      if (['auto', 'none', 'reset', 'defaut', 'default'].includes(normalizeWord(arg))) {
        cfg.categoryId = null;
        await store.save();
        return 'Catégorie des tickets remise sur automatique (catégorie **Tickets** créée si besoin).';
      }
      const category = await resolveCategoryArg(ctx, arg);
      if (!category) return 'Catégorie introuvable. Utilise le nom exact ou l\'ID d\'une catégorie de salons.';
      cfg.categoryId = String(category.id);
      await store.save();
      return emoji.check + '  Catégorie des tickets définie sur **' + category.name + '** (<#' + category.id + '>).';
    }
    if (sub === 'log' || sub === 'logs' || sub === 'journal') {
      const arg = ctx.args.slice(1).join(' ').trim();
      if (!arg) return miss('ticket-config log <salon|off>');
      const resolved = await resolveLogArg(ctx, arg);
      if (!resolved) return 'Salon de journal introuvable (salon texte requis).';
      if (resolved.reset) {
        cfg.logChannelId = null;
        await store.save();
        return 'Journal des tickets désactivé (le journal serveur `+config logs` reste utilisé s\'il est configuré).';
      }
      cfg.logChannelId = String(resolved.channel.id);
      await store.save();
      return emoji.check + '  Journal des tickets défini sur <#' + resolved.channel.id + '>.';
    }
    if (sub === 'support' || sub === 'staff') {
      const action = normalizeWord(ctx.args[1]);
      const rest = ctx.args.slice(2).join(' ').trim();
      if (!action || action === 'list' || action === 'liste' || action === 'show') {
        return {
          embed: {
            color: 0x0EA5E9,
            title: emoji.members + '  Rôles support des tickets',
            description: supportListText(cfg),
          },
        };
      }
      if (action === 'clear' || action === 'reset' || action === 'vider') {
        cfg.supportRoles = [];
        await store.save();
        return 'Rôles support retirés : seuls les administrateurs et modérateurs peuvent gérer les tickets.';
      }
      if (action === 'add' || action === 'ajouter' || action === 'remove' || action === 'del' || action === 'retirer') {
        if (!rest) return miss('ticket-config support ' + action + ' <rôle>');
        const role = resolveRole(ctx, rest);
        if (!role) return 'Rôle introuvable.';
        if (String(role.id) === String(ctx.guild.id)) return 'Le rôle @everyone ne peut pas être rôle support.';
        const adding = action === 'add' || action === 'ajouter';
        if (adding) {
          if (cfg.supportRoles.includes(String(role.id))) return 'Ce rôle est déjà dans l\'équipe support.';
          if (cfg.supportRoles.length >= 25) return 'Maximum 25 rôles support.';
          cfg.supportRoles.push(String(role.id));
          await store.save();
          return emoji.check + '  Rôle <@&' + role.id + '> ajouté à l\'équipe support des tickets.';
        }
        if (!cfg.supportRoles.includes(String(role.id))) return 'Ce rôle n\'est pas dans l\'équipe support.';
        cfg.supportRoles = cfg.supportRoles.filter((id) => String(id) !== String(role.id));
        await store.save();
        return emoji.check + '  Rôle <@&' + role.id + '> retiré de l\'équipe support des tickets.';
      }
      return miss('ticket-config support <list|add|remove|clear> [rôle]');
    }
    if (sub === 'reset' || sub === 'reinitialiser') {
      cfg.categoryId = null;
      cfg.logChannelId = null;
      cfg.supportRoles = [];
      await store.save();
      return 'Configuration des tickets réinitialisée (les tickets ouverts sont conservés).';
    }
    return miss('ticket-config <show|category|log|support|reset>');
  }, { usage: '[show|category|log|support|reset]', admin: true });

  T('ticket-add', 'Ajoute un membre au ticket courant', async (ctx) => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    if (!ctx.args[0]) return miss('ticket-add <membre>');
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return 'Membre introuvable.';
    if (target.user && target.user.bot) return 'Impossible d\'ajouter un bot au ticket.';
    const res = await tickets.addTicketMember({
      state: ctx.state,
      guild: ctx.guild,
      channel: ctx.channel,
      actor: ctx.author,
      member: ctx.member,
      targetId: target.id,
    });
    if (!res.ok) return emoji.error + '  ' + res.error;
    return {
      embed: {
        color: 0x22C55E,
        title: emoji.check + '  Membre ajouté au ticket',
        description: '> <@' + target.id + '> peut maintenant voir et écrire dans le ticket **#' + tickets.padNumber(res.record.number) + '**.',
      },
    };
  }, { usage: '<membre>' });

  T('ticket-remove', 'Retire un membre du ticket courant', async (ctx) => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    if (!ctx.args[0]) return miss('ticket-remove <membre>');
    const target = await resolveMember(ctx.message, ctx.args[0]);
    const targetId = target ? target.id : ((String(ctx.args[0]).match(/[0-9]{17,20}/) || [null])[0]);
    if (!targetId) return 'Membre introuvable.';
    const res = await tickets.removeTicketMember({
      state: ctx.state,
      guild: ctx.guild,
      channel: ctx.channel,
      actor: ctx.author,
      member: ctx.member,
      targetId,
    });
    if (!res.ok) return emoji.error + '  ' + res.error;
    return {
      embed: {
        color: 0xF59E0B,
        title: emoji.check + '  Membre retiré du ticket',
        description: '> <@' + targetId + '> n\'a plus accès au ticket **#' + tickets.padNumber(res.record.number) + '**.',
      },
    };
  }, { usage: '<membre>' });

  T('ticket-list', 'Liste les tickets ouverts', async (ctx) => {
    if (!ctx.guild) return 'Commande serveur uniquement.';
    const res = await tickets.listTickets({
      state: ctx.state,
      guild: ctx.guild,
      user: ctx.author,
      member: ctx.member,
    });
    if (!res.ok) return emoji.error + '  ' + res.error;
    if (!res.tickets.length) return res.staff ? 'Aucun ticket ouvert sur ce serveur.' : 'Tu n\'as aucun ticket ouvert.';
    const lines = res.tickets.slice(0, 25).map((rec) => {
      const status = rec.claimedBy ? 'pris en charge par <@' + rec.claimedBy + '>' : 'libre';
      const subject = rec.subject ? ' — `' + rec.subject + '`' : '';
      return '• **#' + tickets.padNumber(rec.number) + '** <#' + rec.channelId + '> — <@' + rec.userId + '> — ' + status + subject;
    });
    if (res.tickets.length > 25) lines.push('… et ' + (res.tickets.length - 25) + ' autre(s) ticket(s).');
    return {
      embed: {
        color: 0x0EA5E9,
        title: emoji.vote + '  Tickets ouverts — ' + res.tickets.length,
        description: lines.join('\n'),
        footer: { text: res.staff ? 'Vue staff' : 'Tes tickets' },
      },
    };
  }, { aliases: ['tickets'], usage: '' });
};

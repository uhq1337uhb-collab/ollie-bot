const { emoji } = require('../commands/_emojis');

const DEFAULT_WELCOME = 'Bienvenue {user} sur **{server}** ! Tu es le membre n°{count}.';

function formatWelcome(template, member) {
  const tpl = typeof template === 'string' && template.trim() ? template.trim() : DEFAULT_WELCOME;
  const guild = member.guild;
  const user = member.user || {};
  return tpl
    .replace(/\{user\}/gi, '<@' + member.id + '>')
    .replace(/\{name\}/gi, String(user.username || 'membre'))
    .replace(/\{tag\}/gi, String(user.tag || user.username || 'membre'))
    .replace(/\{server\}/gi, String(guild && guild.name ? guild.name : 'le serveur'))
    .replace(/\{count\}/gi, String(guild && guild.memberCount ? guild.memberCount : 0))
    .slice(0, 1900);
}

async function resolveTextChannel(guild, channelId) {
  if (!guild || !channelId) return null;
  let channel = guild.channels && guild.channels.cache ? guild.channels.cache.get(channelId) : null;
  if (!channel && guild.channels && typeof guild.channels.fetch === 'function') {
    channel = await guild.channels.fetch(channelId).catch(() => null);
  }
  if (!channel || typeof channel.send !== 'function') return null;
  return channel;
}

/* Journal d'événements configuré via +config logs. Best-effort, ne casse jamais une commande. */
async function sendGuildLog(store, guild, data) {
  try {
    if (!store || !guild || !data) return false;
    const cfg = store.guild(guild.id).config;
    if (!cfg || !cfg.logChannelId) return false;
    const channel = await resolveTextChannel(guild, cfg.logChannelId);
    if (!channel) return false;
    const embed = {
      color: data.color != null ? data.color : 0x7C5CFF,
      title: String(data.title || 'Journal du serveur').slice(0, 256),
      description: data.description ? String(data.description).slice(0, 4096) : undefined,
      fields: Array.isArray(data.fields) ? data.fields.slice(0, 25) : [],
      timestamp: new Date().toISOString(),
      footer: { text: 'Journal • configuration via +config logs' },
    };
    await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
    return true;
  } catch (err) {
    return false;
  }
}

/* Accueil + auto-rôle d'un nouveau membre. L'anti-raid est passé avant : on vérifie que le membre est toujours là. */
async function handleMemberJoin(member, store, log) {
  const logger = typeof log === 'function' ? log : () => {};
  try {
    if (!member || !member.guild || !member.user || member.user.bot) return { welcomed: false, roleAssigned: false };
    const guild = member.guild;
    const cfg = store ? store.guild(guild.id).config : null;
    if (!cfg) return { welcomed: false, roleAssigned: false };
    if (!cfg.welcomeChannelId && !cfg.autoRoleId) return { welcomed: false, roleAssigned: false };
    // Si l'anti-raid vient d'expulser le membre, fetch echoue : pas de message ni de rôle.
    const live = guild.members && typeof guild.members.fetch === 'function'
      ? await guild.members.fetch(member.id).catch(() => null)
      : member;
    if (!live) return { welcomed: false, roleAssigned: false };

    let roleAssigned = false;
    if (cfg.autoRoleId) {
      try {
        let role = guild.roles.cache.get(cfg.autoRoleId);
        if (!role && typeof guild.roles.fetch === 'function') role = await guild.roles.fetch(cfg.autoRoleId).catch(() => null);
        const me = guild.members.me;
        if (role && me && me.permissions && me.permissions.has('ManageRoles') && role.position < me.roles.highest.position) {
          await live.roles.add(role, 'Auto-rôle configuré via +config autorole');
          roleAssigned = true;
        }
      } catch (err) {
        logger('[CONFIG] auto-role impossible pour ' + member.id + ': ' + (err && err.message ? err.message : err));
      }
    }

    let welcomed = false;
    if (cfg.welcomeChannelId) {
      try {
        const channel = await resolveTextChannel(guild, cfg.welcomeChannelId);
        if (channel) {
          const content = formatWelcome(cfg.welcomeMessage, live);
          await channel.send({ content, allowedMentions: { users: [member.id] } });
          welcomed = true;
        }
      } catch (err) {
        logger('[CONFIG] message de bienvenue impossible pour ' + member.id + ': ' + (err && err.message ? err.message : err));
      }
    }

    if (welcomed || roleAssigned) {
      await sendGuildLog(store, guild, {
        color: 0x22C55E,
        title: emoji.members + '  Nouveau membre',
        description: '> <@' + member.id + '> a rejoint **' + guild.name + '**.',
        fields: [
          { name: emoji.stats + '  Compte', value: 'Créé <t:' + Math.floor((member.user.createdTimestamp || Date.now()) / 1000) + ':R>', inline: true },
          { name: emoji.check + '  Accueil', value: welcomed ? 'Message envoyé' : 'Désactivé', inline: true },
          { name: emoji.rules + '  Auto-rôle', value: roleAssigned ? 'Attribué' : 'Désactivé', inline: true },
        ],
      });
    }
    return { welcomed, roleAssigned };
  } catch (err) {
    logger('[CONFIG] accueil membre: ' + (err && err.message ? err.message : err));
    return { welcomed: false, roleAssigned: false };
  }
}

module.exports = { DEFAULT_WELCOME, formatWelcome, resolveTextChannel, sendGuildLog, handleMemberJoin };

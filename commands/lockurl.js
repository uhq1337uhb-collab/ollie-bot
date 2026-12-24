const { emoji } = require('./_emojis');
const permissions = require('../lib/permissions');
const { extractCode, stateLabel, BOT_RESTRICTION } = require('../lib/lockurl');

function ts(dateLike) {
  const ms = typeof dateLike === 'number' ? dateLike : Date.parse(dateLike || '');
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

function isServerOwner(ctx) {
  return !!(ctx.guild && ctx.author && String(ctx.guild.ownerId) === String(ctx.author.id));
}

function isGlobalOwner(ctx) {
  return permissions.isOwnerId(ctx.state, ctx.author && ctx.author.id);
}

function canDecide(ctx) {
  return isServerOwner(ctx) || isGlobalOwner(ctx);
}

function usageEmbed(ctx, color, title, description) {
  return {
    embed: {
      color,
      title,
      description,
      fields: [
        { name: emoji.link + '  Verrouiller un code', value: '`' + ctx.prefix + 'lockurl <code|url>`\nExemple : `' + ctx.prefix + 'lockurl discord.gg/zed`', inline: false },
        { name: emoji.stats + '  État', value: '`' + ctx.prefix + 'lockurl status` — état du verrou et de l\'URL actuelle', inline: true },
        { name: emoji.ping + '  Vérifier', value: '`' + ctx.prefix + 'lockurl check` — force une vérification immédiate', inline: true },
        { name: emoji.cross + '  Libérer', value: '`' + ctx.prefix + 'lockurl off` — propriétaire du serveur uniquement', inline: true },
      ],
      footer: { text: BOT_RESTRICTION },
    },
  };
}

function statusEmbed(ctx, cfg, res, title) {
  const enabled = !!(cfg && cfg.enabled && cfg.code);
  const code = enabled ? cfg.code : null;
  const state = res && res.state ? res.state : (cfg ? cfg.state : 'unlocked');
  const tier = res && res.tier !== null && res.tier !== undefined ? res.tier : null;
  const current = res ? res.current : (cfg ? cfg.lastSeenCode : null);
  const tierLow = !!(res && res.tierLow);
  const taken = res && res.takenBy ? res.takenBy : null;
  const color = !enabled ? 0x64748B : (state === 'active' && !tierLow ? 0x22C55E : (state === 'taken' || state === 'changed' ? 0xEF4444 : 0xF59E0B));
  const fields = [];
  if (enabled) {
    fields.push({ name: emoji.link + '  Code verrouillé', value: '`discord.gg/' + code + '`\n`' + code + '`', inline: true });
    fields.push({ name: emoji.stats + '  État', value: stateLabel(state, tierLow), inline: true });
    fields.push({ name: emoji.ping + '  Niveau de boost', value: tier === null ? 'Inconnu' : 'Niveau **' + tier + '**', inline: true });
    fields.push({ name: emoji.server + '  URL actuelle', value: current ? '`discord.gg/' + current + '`' : 'Aucune', inline: true });
    if (tier !== null && tier < 3) fields.push({ name: emoji.warning + '  Boosts', value: 'Niveau 3 requis pour une vanity URL', inline: true });
    if (cfg && cfg.lockedBy) fields.push({ name: emoji.members + '  Verrouillé par', value: '<@' + cfg.lockedBy + '>', inline: true });
    if (cfg && cfg.lockedAt) {
      const lockedAt = ts(cfg.lockedAt);
      fields.push({ name: emoji.random + '  Depuis', value: lockedAt ? '<t:' + lockedAt + ':R>' : '—', inline: true });
    }
    if (res && res.lastCheckedAt) {
      const checkedAt = ts(res.lastCheckedAt);
      if (checkedAt) fields.push({ name: emoji.info + '  Dernière vérification', value: '<t:' + checkedAt + ':R>', inline: true });
    }
    if (taken && taken.guildId) {
      fields.push({
        name: emoji.warning + '  Pris par',
        value: (taken.guildName ? '**' + String(taken.guildName).slice(0, 80) + '**\n' : '') + '`' + taken.guildId + '`',
        inline: true,
      });
    } else if (state === 'changed' && current) {
      fields.push({ name: emoji.warning + '  Remplacée par', value: '`discord.gg/' + current + '` au lieu de `discord.gg/' + code + '`', inline: false });
    }
    if (state === 'not_applied') {
      fields.push({ name: emoji.info + '  À faire', value: 'Le serveur a le niveau 3 : définis `' + code + '` dans **Paramètres du serveur → Vanity URL**.', inline: false });
    } else if (state === 'waiting_boosts') {
      fields.push({ name: emoji.info + '  À faire', value: 'Le verrou reste actif. Dès que le serveur atteint le niveau 3, applique `' + code + '` dans **Paramètres du serveur → Vanity URL**.', inline: false });
    } else if (state === 'active' && tierLow) {
      fields.push({ name: emoji.warning + '  Attention', value: 'Le niveau 3 est perdu : Discord peut libérer l\'URL à tout moment. Le verrou reste actif et t\'alerte si elle est prise.', inline: false });
    } else if (state === 'active') {
      fields.push({ name: emoji.check + '  Protection', value: 'Surveillance 24h/24 : toute perte de boost, modification ou prise par un autre serveur déclenche une alerte au propriétaire.', inline: false });
    }
  } else {
    fields.push({ name: emoji.info + '  Aucun verrou', value: 'Aucune URL n\'est verrouillée sur ce serveur. Utilise `' + ctx.prefix + 'lockurl <code|url>` pour en verrouiller une.', inline: false });
  }
  return {
    embed: {
      color,
      title: title || 'Protection URL',
      description: enabled
        ? '> ' + emoji.link + ' Le code `discord.gg/' + code + '` est verrouillé dans le bot : seul le propriétaire du serveur peut le modifier ou le libérer.'
        : '> ' + emoji.info + ' Protection de la vanity URL du serveur.',
      fields,
      footer: { text: BOT_RESTRICTION },
    },
  };
}

module.exports = (api) => {
  api.add('lockurl', 'antiraid', 'Verrouille la vanity URL du serveur (discord.gg/code) et alerte le propriétaire au moindre changement', async (ctx) => {
    if (!ctx.guild) {
      return 'Utilisation: ' + ctx.prefix + 'lockurl <code|url> | status | check | off — serveur uniquement.';
    }
    const engine = ctx.state && ctx.state.lockurl;
    if (!engine) {
      return { embed: { color: 0xEF4444, title: 'Protection URL indisponible', description: '> Le moteur de verrouillage des URLs n\'est pas actif.' } };
    }
    const sub = String(ctx.args[0] || '').toLowerCase();
    const cfg = engine.config(ctx.guild.id);

    if (sub === 'help' || sub === 'aide' || sub === '?') {
      return usageEmbed(ctx, 0x7C5CFF, 'Protection URL — utilisation', '> ' + emoji.info + ' Le bot verrouille un code de vanity URL par serveur et surveille l\'URL en continu. Seul le propriétaire du serveur (ou un owner du bot) peut verrouiller ou libérer un code.');
    }

    if (!sub || sub === 'status' || sub === 'etat' || sub === 'état' || sub === 'info') {
      let res = null;
      if (cfg.enabled && cfg.code) {
        res = await engine.checkGuild(ctx.client, ctx.guild.id, { guild: ctx.guild });
      }
      if (res && res.lastCheckedAt === undefined) res.lastCheckedAt = cfg.lastCheckedAt;
      return statusEmbed(ctx, cfg, res, 'Protection URL — état');
    }

    if (sub === 'check' || sub === 'verifier' || sub === 'vérifier') {
      if (!cfg.enabled || !cfg.code) return statusEmbed(ctx, cfg, null, 'Protection URL — état');
      const res = await engine.checkGuild(ctx.client, ctx.guild.id, { guild: ctx.guild, silent: false });
      if (res && res.lastCheckedAt === undefined) res.lastCheckedAt = cfg.lastCheckedAt;
      return statusEmbed(ctx, cfg, res, 'Protection URL — vérification');
    }

    if (sub === 'off' || sub === 'unlock' || sub === 'remove' || sub === 'release' || sub === 'stop' || sub === 'disable') {
      if (!canDecide(ctx)) {
        return { embed: { color: 0xEF4444, title: 'Réservé au propriétaire du serveur', description: '> ' + emoji.warning + ' Seul le propriétaire du serveur (ou un owner du bot) peut libérer le verrou d\'une URL.' } };
      }
      if (!cfg.enabled || !cfg.code) {
        return { embed: { color: 0xF59E0B, title: 'Aucune URL verrouillée', description: '> ' + emoji.info + ' Aucun code n\'est actuellement verrouillé sur ce serveur.' } };
      }
      const oldCode = cfg.code;
      await engine.unlock(ctx.guild.id);
      return {
        embed: {
          color: 0x22C55E,
          title: 'Verrou URL libéré',
          description: '> ' + emoji.check + ' Le code `discord.gg/' + oldCode + '` n\'est plus verrouillé ni surveillé par le bot.',
          fields: [
            { name: emoji.link + '  Ancien code', value: '`' + oldCode + '`', inline: true },
            { name: emoji.members + '  Décision de', value: '<@' + ctx.author.id + '>', inline: true },
          ],
        },
      };
    }

    if (!canDecide(ctx)) {
      return { embed: { color: 0xEF4444, title: 'Réservé au propriétaire du serveur', description: '> ' + emoji.warning + ' Seul le propriétaire du serveur (ou un owner du bot) peut verrouiller ou modifier l\'URL.' } };
    }

    const code = extractCode(ctx.args.join(' '));
    if (!code) {
      return usageEmbed(ctx, 0xF59E0B, 'Code d\'invitation invalide', '> ' + emoji.warning + ' Code invalide : utilise un code comme `zed` ou `discord.gg/zed` (2 à 32 caractères, lettres minuscules, chiffres et tirets).');
    }

    const before = cfg.enabled ? cfg.code : null;
    await engine.lock(ctx.guild.id, code, ctx.author.id);
    const res = await engine.checkGuild(ctx.client, ctx.guild.id, { guild: ctx.guild, silent: true });
    const view = statusEmbed(ctx, cfg, res, before && before !== code ? 'URL verrouillée — code remplacé' : 'URL verrouillée');
    const embed = view.embed;
    if (before && before !== code) {
      embed.fields.unshift({ name: emoji.random + '  Remplace', value: '`' + before + '` → `' + code + '`', inline: false });
    }
    if (res && res.state === 'taken' && res.takenBy && res.takenBy.guildId) {
      embed.color = 0xEF4444;
      embed.title = 'Code déjà pris par un autre serveur';
      embed.description = '> ' + emoji.warning + ' Le code `' + code + '` est déjà utilisé par ' +
        (res.takenBy.guildName ? '**' + String(res.takenBy.guildName).slice(0, 80) + '**' : 'un autre serveur') +
        '. Il reste verrouillé côté bot et le propriétaire sera alerté, mais Discord interdit aux bots de reprendre une vanity URL : choisis un autre code avec `' + ctx.prefix + 'lockurl <code>` ou libère avec `' + ctx.prefix + 'lockurl off`.';
    } else if (res && res.state === 'not_applied') {
      embed.description = '> ' + emoji.check + ' Code `' + code + '` verrouillé. Le serveur a le niveau 3 mais l\'URL n\'est pas encore définie : va dans **Paramètres du serveur → Vanity URL** et saisis `' + code + '`. Le bot la surveille ensuite 24h/24 et alerte le propriétaire au moindre changement.';
    } else if (res && res.state === 'waiting_boosts') {
      embed.description = '> ' + emoji.check + ' Code `' + code + '` verrouillé. Le serveur n\'a pas encore le niveau 3 de boosts : le verrou reste actif et dès que le niveau 3 est atteint, applique `' + code + '` dans **Paramètres du serveur → Vanity URL**. Le bot t\'alerte s\'il est perdu ou pris.';
    } else if (res && res.state === 'active') {
      embed.description = '> ' + emoji.check + ' Code `' + code + '` verrouillé et actif : `discord.gg/' + code + '` est sous surveillance 24h/24. Toute perte de boost, modification ou prise par un autre serveur déclenche une alerte au propriétaire.';
    } else if (res && res.state === 'changed') {
      embed.color = 0xEF4444;
      embed.title = 'URL verrouillée — URL actuelle différente';
      embed.description = '> ' + emoji.warning + ' Code `' + code + '` verrouillé, mais l\'URL actuelle du serveur est `discord.gg/' + (res.current || '?') + '`. Remets `' + code + '` dans **Paramètres du serveur → Vanity URL** : Discord interdit aux bots de la modifier.';
    }
    return { embed };
  }, { usage: '<code|url> | status | check | off' });
};

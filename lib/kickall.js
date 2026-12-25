const crypto = require('crypto');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const { emoji } = require('../commands/_emojis');
const ui = require('../commands/_ui');
const { sendGuildLog } = require('./server-config');
const { isWhitelistedMember } = require('./whitelist');

const CUSTOM_PREFIX = 'kickall:';
const SESSION_TTL_MS = 15 * 60 * 1000;
const KICK_DELAY_MS = 75;
const KICK_CONCURRENCY = 4;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function kickWithRetry(member, reason) {
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await member.kick(reason);
      return;
    } catch (err) {
      lastErr = err;
      const status = Number(err && (err.status || err.httpStatus)) || 0;
      const rate = status === 429 || (err && Number(err.code) === 429) || /rate limit|too many requests/i.test(String(err && err.message || err));
      if (!rate && status < 500) throw err;
      const retryAfter = err && (err.retryAfter || (err.rawError && err.rawError.retry_after));
      const waitMs = retryAfter ? Math.max(250, Math.ceil(Number(retryAfter) * 1000)) : Math.min(4000, 350 * Math.pow(2, attempt));
      await sleep(waitMs);
    }
  }
  throw lastErr;
}

function truncate(text, max) {
  const s = String(text == null ? '' : text);
  return s.length > max ? s.slice(0, Math.max(0, max - 1)) + '…' : s;
}

class KickallManager {
  constructor(options) {
    const opts = options || {};
    this.log = typeof opts.log === 'function' ? opts.log : () => {};
    this.sessions = new Map();
    this._timer = setInterval(() => this.prune(), 60000);
    if (this._timer.unref) this._timer.unref();
  }

  prune(now) {
    const stamp = now || Date.now();
    for (const [id, session] of this.sessions) {
      if (!session.busy && stamp - session.createdAt > SESSION_TTL_MS) this.sessions.delete(id);
    }
  }

  viewCtx(client, interaction, session) {
    return {
      client,
      author: interaction && interaction.user ? interaction.user : { username: session.authorName || 'admin', id: session.userId },
      prefix: session.prefix || '+',
    };
  }

  embedFor(client, interaction, session, data) {
    return ui.brandEmbed(this.viewCtx(client, interaction, session), data, { category: 'moderation' });
  }

  builderFor(client, interaction, session, data) {
    return ui.toEmbedBuilder(this.embedFor(client, interaction, session, data));
  }

  async canKickInGuild(guild) {
    try {
      const me = guild && (guild.members.me || await guild.members.fetchMe());
      if (!me || !me.permissions) return false;
      return me.permissions.has('KickMembers');
    } catch (err) {
      return false;
    }
  }

  countFields(session, withPreview) {
    const total = session.targets.length;
    const fields = [
      { name: emoji.moderation + '  À expulser', value: '**' + total + '** membre(s)' + (session.bots ? ' (dont ' + session.bots + ' bot(s))' : ''), inline: true },
      { name: emoji.check + '  Whitelist épargnée', value: '**' + session.whitelisted + '**', inline: true },
      { name: emoji.rules + '  Protégés d\'office', value: '**' + session.protectedCount + '** (toi, propriétaire, bot)', inline: true },
      { name: emoji.warning + '  Non expulsables (rôle ≥ bot)', value: '**' + session.hierarchyBlocked + '**', inline: true },
    ];
    if (withPreview && total) {
      const preview = session.targets.slice(0, 20).map((m) => '• ' + m.name).join('\n');
      fields.push({
        name: emoji.members + '  Cibles (aperçu)',
        value: truncate(preview + (total > 20 ? '\n… et ' + (total - 20) + ' autre(s)' : ''), 1024),
        inline: false,
      });
    }
    if (session.reason) fields.push({ name: emoji.clipboard + '  Raison', value: truncate(session.reason, 300), inline: false });
    return fields;
  }

  async createPanel(ctx) {
    const guild = ctx.guild;
    const client = ctx.client;
    const author = ctx.author;
    const baseSession = { prefix: ctx.prefix || '+', authorName: author.username || 'admin', userId: author.id };
    if (!guild || guild.ownerId !== author.id) {
      return {
        embed: this.embedFor(client, { user: author }, baseSession, {
          color: 0xEF4444,
          title: emoji.moderation + '  Kickall réservé au propriétaire',
          description: '> Seul le propriétaire de ce serveur peut lancer un kickall.',
        }),
        components: [],
      };
    }
    if (!(await this.canKickInGuild(guild))) {
      return {
        embed: this.embedFor(client, { user: author }, baseSession, {
          color: 0xEF4444,
          title: emoji.moderation + '  Kickall indisponible',
          description: '> Je n\'ai pas la permission **Expulser des membres** ou mon rôle est trop bas pour agir.',
        }),
        components: [],
      };
    }
    this.prune();
    let members;
    try {
      members = await guild.members.fetch();
    } catch (err) {
      this.log('[KICKALL] fetch membres impossible: ' + (err && err.message ? err.message : err));
      members = guild.members.cache;
    }
    if (!members || typeof members.values !== 'function') members = guild.members.cache;

    const store = ctx.state && ctx.state.store;
    const cfg = store && typeof store.guild === 'function' ? store.guild(guild.id).antiraid : null;
    const meId = client.user ? client.user.id : (guild.members.me ? guild.members.me.id : null);

    const targets = [];
    let whitelisted = 0;
    let autoProtected = 0;
    let hierarchyBlocked = 0;
    let bots = 0;
    for (const member of members.values()) {
      if (!member || !member.user) continue;
      if (isWhitelistedMember(member, cfg)) { whitelisted++; continue; }
      if (member.id === author.id || member.id === guild.ownerId || member.id === meId) { autoProtected++; continue; }
      if (!member.kickable) { hierarchyBlocked++; continue; }
      if (member.user.bot) bots++;
      targets.push({
        id: member.id,
        name: truncate(member.displayName || member.user.username || member.id, 80),
        tag: member.user.tag || member.user.username || member.id,
      });
    }
    targets.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));

    const id = crypto.randomBytes(7).toString('hex');
    const reason = String(ctx.argString || '').trim().slice(0, 200);
    const session = {
      id,
      guildId: guild.id,
      channelId: ctx.channel ? ctx.channel.id : null,
      userId: author.id,
      authorName: author.username || 'admin',
      prefix: ctx.prefix || '+',
      reason,
      targets,
      bots,
      protectedCount: autoProtected,
      hierarchyBlocked,
      whitelisted,
      createdAt: Date.now(),
      busy: false,
    };

    if (!targets.length) {
      return {
        embed: this.embedFor(client, { user: author }, session, {
          color: 0xF59E0B,
          title: emoji.moderation + '  Kickall — aucun membre à expulser',
          description: '> Tous les membres du serveur sont dans la whitelist ou protégés d\'office (toi, le propriétaire, le bot, rôles trop hauts).',
          fields: this.countFields(session, false),
        }),
        components: [],
      };
    }

    this.sessions.set(id, session);
    return { embed: this.confirmEmbed(client, { user: author }, session), components: this.confirmComponents(session) };
  }

  confirmEmbed(client, interaction, session) {
    return this.embedFor(client, interaction, session, {
      color: 0xEF4444,
      title: emoji.moderation + '  Confirmer le kickall',
      description: '> Tu es sur le point d\'expulser **' + session.targets.length + '** membre(s) : **tout le serveur sauf la whitelist**.\n> Les membres whitelistés, toi, le propriétaire, le bot et les rôles au-dessus du mien ne seront pas touchés. Action définitive.',
      fields: this.countFields(session, true),
    });
  }

  confirmComponents(session) {
    return [new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(CUSTOM_PREFIX + 'go:' + session.id)
        .setLabel('Oui, expulser ' + session.targets.length + ' membre(s)')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(CUSTOM_PREFIX + 'cancel:' + session.id)
        .setLabel('Annuler')
        .setStyle(ButtonStyle.Secondary)
    )];
  }

  cancelledPayload(client, interaction, session) {
    const embed = this.builderFor(client, interaction, session, {
      color: 0x64748B,
      title: emoji.check + '  Kickall annulé',
      description: '> Aucun membre n\'a été expulsé.',
    });
    return { embeds: [embed], components: [] };
  }

  async replyEphemeral(interaction, message) {
    try {
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: message, ephemeral: true });
      } else if (interaction.deferred && !interaction.replied && typeof interaction.editReply === 'function') {
        await interaction.editReply({ content: message, embeds: [], components: [] });
      }
    } catch (err) { /* interaction expirée */ }
  }

  async handleInteraction(client, interaction, state) {
    const customId = interaction && interaction.customId ? String(interaction.customId) : '';
    if (!customId.startsWith(CUSTOM_PREFIX)) return false;
    const parts = customId.split(':');
    const action = parts[1];
    const sessionId = parts[2];
    this.prune();
    const session = this.sessions.get(sessionId);
    if (!session) {
      await this.replyEphemeral(interaction, 'Ce panneau kickall a expiré ou a déjà été utilisé. Relance +kickall.');
      return true;
    }
    if (interaction.user.id !== session.userId) {
      await this.replyEphemeral(interaction, "Seul l'auteur de la commande peut utiliser ce panneau kickall.");
      return true;
    }
    if (interaction.guildId !== session.guildId) {
      await this.replyEphemeral(interaction, 'Ce panneau appartient à un autre serveur.');
      return true;
    }
    if (session.busy) {
      await this.replyEphemeral(interaction, 'Kickall déjà en cours, patiente quelques secondes.');
      return true;
    }
    try {
      if (action === 'cancel') {
        this.sessions.delete(session.id);
        await interaction.update(this.cancelledPayload(client, interaction, session));
        return true;
      }
      if (action === 'go') {
        await this.executeKick(client, interaction, state, session);
        return true;
      }
      await this.replyEphemeral(interaction, 'Action kickall inconnue.');
      return true;
    } catch (err) {
      session.busy = false;
      this.log('[KICKALL] interaction ' + action + ': ' + (err && err.message ? err.message : err));
      await this.replyEphemeral(interaction, 'Erreur pendant le kickall : ' + truncate(err && err.message ? err.message : err, 150));
      return true;
    }
  }

  async executeKick(client, interaction, state, session) {
    const targets = session.targets.slice();
    const runtimeCfg = state && state.store && typeof state.store.guild === 'function'
      ? state.store.guild(session.guildId).antiraid
      : null;
    session.busy = true;
    await interaction.deferUpdate();
    const guild = client.guilds.cache.get(session.guildId)
      || await client.guilds.fetch(session.guildId).catch(() => null);
    if (!guild) {
      this.sessions.delete(session.id);
      await interaction.editReply({
        embeds: [this.builderFor(client, interaction, session, {
          color: 0xEF4444,
          title: emoji.cross + '  Serveur introuvable',
          description: '> Le serveur a disparu ou le bot n\'y a plus accès.',
        })],
        components: [],
      }).catch(() => {});
      return;
    }

    const reason = ('Kickall' + (session.reason ? ' : ' + session.reason : '') + ' — par ' + session.authorName).slice(0, 480);
    const total = targets.length;
    let kicked = 0;
    let processed = 0;
    let whitelistedSkipped = 0;
    const failed = [];
    const progressEvery = total > 60 ? 25 : (total > 20 ? 10 : 5);
    const startedAt = Date.now();

    const meId = client.user ? client.user.id : (guild.members.me ? guild.members.me.id : null);
    let nextIndex = 0;
    let lastProgressAt = 0;
    let progressChain = Promise.resolve();
    const runWorker = async () => {
      while (true) {
        const index = nextIndex++;
        if (index >= targets.length) return;
        const target = targets[index];
        const remainingBefore = total - processed;
        if (target.id === meId) {
          processed++;
          if (remainingBefore > 0 && KICK_DELAY_MS > 0) await sleep(KICK_DELAY_MS);
          continue;
        }
        try {
          let member = guild.members.cache.get(target.id);
          if (!member && typeof guild.members.fetch === 'function') {
            member = await guild.members.fetch(target.id).catch(() => null);
          }
          if (!member) {
            failed.push({ name: target.name, error: 'Membre introuvable (déjà parti ?)' });
          } else if (member.id === meId) {
            /* jamais expulser le bot */
          } else if (isWhitelistedMember(member, runtimeCfg)) {
            whitelistedSkipped++;
          } else if (!member.kickable) {
            failed.push({ name: target.name, error: 'Plus expulsable (rôle ou permission)' });
          } else {
            await kickWithRetry(member, reason);
            kicked++;
          }
        } catch (err) {
          failed.push({ name: target.name, error: truncate(err && err.message ? err.message : err, 120) });
        }
        processed++;
        const remaining = total - processed;
        if (processed % progressEvery === 0 && remaining > 0 && Date.now() - lastProgressAt >= 700) {
          lastProgressAt = Date.now();
          const snapshot = { processed, kicked, failed: failed.length, remaining };
          progressChain = progressChain.then(async () => {
            const embed = this.builderFor(client, interaction, session, {
              color: 0xEF4444,
              title: emoji.moderation + '  Kickall en cours…',
              description: '> **' + snapshot.processed + ' / ' + total + '** membres traités\n> ' + emoji.check + ' Expulsés : **' + snapshot.kicked + '**  •  ' + emoji.cross + ' Échecs : **' + snapshot.failed + '**  •  Restants : **' + snapshot.remaining + '**',
            });
            await interaction.editReply({ embeds: [embed], components: [] }).catch(() => {});
          }).catch(() => {});
        }
        if (KICK_DELAY_MS > 0 && remaining > 0) await sleep(KICK_DELAY_MS);
      }
    };
    const workerCount = Math.max(1, Math.min(KICK_CONCURRENCY, targets.length));
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
    await progressChain;

    this.sessions.delete(session.id);
    const elapsed = Math.max(0, Date.now() - startedAt);
    const whitelistTotal = session.whitelisted + whitelistedSkipped;
    const sparedTotal = whitelistTotal + session.protectedCount;
    const fields = [
      { name: emoji.check + '  Expulsés', value: '**' + kicked + '**', inline: true },
      { name: emoji.cross + '  Échecs', value: '**' + failed.length + '**', inline: true },
      { name: emoji.rules + '  Whitelist', value: '**' + whitelistTotal + '** épargné(s)', inline: true },
      { name: emoji.info + '  Protégés d\'office', value: '**' + session.protectedCount + '**', inline: true },
      { name: emoji.ping + '  Durée', value: (elapsed / 1000).toFixed(1) + ' s', inline: true },
    ];
    if (session.hierarchyBlocked > 0) {
      fields.push({ name: emoji.warning + '  Rôles ≥ bot (non expulsables)', value: '**' + session.hierarchyBlocked + '**', inline: true });
    }
    if (failed.length) {
      const lines = failed.slice(0, 12).map((f) => '• **' + f.name + '** — ' + truncate(f.error, 90));
      if (failed.length > 12) lines.push('… et ' + (failed.length - 12) + ' autre(s)');
      fields.push({ name: emoji.warning + '  Détail des échecs', value: truncate(lines.join('\n'), 1024), inline: false });
    }
    const summary = this.builderFor(client, interaction, session, {
      color: failed.length ? 0xF59E0B : 0x22C55E,
      title: emoji.moderation + '  Kickall terminé',
      description: '> **' + kicked + '** membre(s) expulsé(s) sur **' + (kicked + failed.length) + '** traité(s).\n> ' + emoji.check + ' ' + sparedTotal + ' membre(s) épargné(s) (whitelist + protégés d\'office).',
      fields,
    });
    try {
      await interaction.editReply({ embeds: [summary], components: [] });
    } catch (err) {
      try {
        if (interaction.message && typeof interaction.message.edit === 'function') await interaction.message.edit({ embeds: [summary], components: [] });
      } catch (e) { /* message supprimé */ }
    }
    this.log('[KICKALL] ' + interaction.user.tag + ' @ ' + guild.name + ' : ' + kicked + ' kick, ' + failed.length + ' échec(s), ' + whitelistTotal + ' whitelist épargné(s), ' + session.protectedCount + ' protégé(s) d\'office');
    await sendGuildLog(state && state.store, guild, {
      color: failed.length ? 0xF59E0B : 0xEF4444,
      title: emoji.moderation + '  Kickall exécuté',
      description: '> <@' + session.userId + '> a lancé un kickall sur **' + guild.name + '**.',
      fields: [
        { name: emoji.check + '  Expulsés', value: '**' + kicked + '**', inline: true },
        { name: emoji.cross + '  Échecs', value: '**' + failed.length + '**', inline: true },
        { name: emoji.rules + '  Whitelist épargnée', value: '**' + whitelistTotal + '**', inline: true },
        { name: emoji.clipboard + '  Raison', value: truncate(session.reason || 'Kickall', 300), inline: false },
      ],
    });
  }
}

module.exports = { KickallManager, CUSTOM_PREFIX, SESSION_TTL_MS, KICK_DELAY_MS, KICK_CONCURRENCY };

const crypto = require('crypto');
const {
  ActionRowBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const { emoji } = require('../commands/_emojis');
const ui = require('../commands/_ui');
const { sendGuildLog } = require('./server-config');
const { isWhitelistedMember } = require('./whitelist');

const CUSTOM_PREFIX = 'kickall:';
const PAGE_SIZE = 25;
const SESSION_TTL_MS = 15 * 60 * 1000;
const KICK_DELAY_MS = 120;
const KICK_CONCURRENCY = 1;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

  async createPanel(ctx) {
    const guild = ctx.guild;
    const client = ctx.client;
    const author = ctx.author;
    if (!(await this.canKickInGuild(guild))) {
      return { embed: this.embedFor(client, { user: author }, { prefix: ctx.prefix || '+', userId: author.id }, {
        color: 0xEF4444,
        title: emoji.moderation + '  Kickall indisponible',
        description: '> Je n\'ai pas la permission **Expulser des membres** ou mon rôle est trop bas pour agir.',
      }), components: [] };
    }
    this.prune();
    try {
      if (guild.members && typeof guild.members.fetch === 'function') await guild.members.fetch();
    } catch (err) {
      this.log('[KICKALL] fetch membres impossible: ' + (err && err.message ? err.message : err));
    }
    const me = guild.members.me;
    const store = ctx.state && ctx.state.store;
    const antiraidCfg = store && typeof store.guild === 'function' ? store.guild(guild.id).antiraid : null;
    const kickable = [];
    let autoProtected = 0;
    let botsIgnored = 0;
    let whitelisted = 0;
    for (const member of guild.members.cache.values()) {
      if (!member || !member.user) continue;
      if (member.id === author.id) { autoProtected++; continue; }
      if (member.user.bot) { botsIgnored++; continue; }
      if (member.id === guild.ownerId) { autoProtected++; continue; }
      if (isWhitelistedMember(member, antiraidCfg)) { whitelisted++; continue; }
      if (member.kickable) {
        kickable.push({
          id: member.id,
          name: truncate(member.displayName || member.user.username || member.id, 80),
          tag: member.user.tag || member.user.username || member.id,
        });
      } else {
        autoProtected++;
      }
    }
    kickable.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
    if (!kickable.length) {
      const session = { prefix: ctx.prefix || '+', authorName: author.username, userId: author.id };
      return { embed: this.embedFor(client, { user: author }, session, {
        color: 0xF59E0B,
        title: emoji.moderation + '  Kickall — aucun membre expulsable',
        description: '> Tous les membres humains sont protégés (toi, le propriétaire, les rôles au-dessus du mien) ou aucun membre n\'est présent.',
      }), components: [] };
    }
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
      kickable,
      keep: new Set(),
      protectedCount: autoProtected,
      botsIgnored,
      whitelisted,
      page: 0,
      stage: 'selecting',
      createdAt: Date.now(),
      busy: false,
    };
    this.sessions.set(id, session);
    return this.createPanelPayload(client, { user: author }, session);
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

  createPanelPayload(client, interaction, session) {
    return { embed: this.panelEmbed(client, interaction, session), components: this.panelComponents(session) };
  }

  slice(session) {
    const totalPages = Math.max(1, Math.ceil(session.kickable.length / PAGE_SIZE));
    session.page = Math.min(Math.max(0, session.page || 0), totalPages - 1);
    const start = session.page * PAGE_SIZE;
    return { totalPages, items: session.kickable.slice(start, start + PAGE_SIZE) };
  }

  panelEmbed(client, interaction, session) {
    const total = session.kickable.length;
    const kept = session.keep.size;
    const targets = total - kept;
    const { totalPages } = this.slice(session);
    const fields = [
      { name: emoji.members + '  Membres expulsables', value: '**' + total + '**', inline: true },
      { name: emoji.check + '  Épargnés', value: '**' + kept + '**', inline: true },
      { name: emoji.moderation + '  À expulser', value: '**' + targets + '**', inline: true },
      { name: emoji.rules + '  Protégés d\'office', value: '**' + session.protectedCount + '** (toi, propriétaire, rôles trop hauts)', inline: false },
    ];
    if (session.whitelisted > 0) {
      fields.push({ name: emoji.check + '  Whitelist', value: '**' + session.whitelisted + '** membre(s) épargné(s) par la whitelist', inline: true });
    }
    if (session.botsIgnored > 0) {
      fields.push({ name: emoji.info + '  Bots ignorés', value: '**' + session.botsIgnored + '**', inline: true });
    }
    if (session.reason) fields.push({ name: emoji.clipboard + '  Raison', value: truncate(session.reason, 300), inline: false });
    return this.embedFor(client, interaction, session, {
      color: targets > 0 ? 0xEF4444 : 0x22C55E,
      title: emoji.moderation + '  Kickall — choisis qui épargner',
      description: '> Sélectionne dans le menu les membres à **ne pas expulser**. Tous les autres membres expulsables seront kick après confirmation.\n> Tu peux changer de page pour couvrir tout le serveur ; la sélection est conservée.',
      fields,
    });
  }

  panelComponents(session) {
    const { items, totalPages } = this.slice(session);
    const rows = [];
    const options = items.map((m) => new StringSelectMenuOptionBuilder()
      .setLabel(m.name)
      .setValue(m.id)
      .setDescription(('@' + m.tag + '  •  ' + (session.keep.has(m.id) ? 'épargné' : 'à expulser')).slice(0, 100))
      .setDefault(session.keep.has(m.id)));
    if (options.length) {
      rows.push(new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(CUSTOM_PREFIX + 'sel:' + session.id)
          .setPlaceholder('Page ' + (session.page + 1) + '/' + totalPages + ' — choisis qui ne pas kick')
          .setMinValues(0)
          .setMaxValues(Math.max(1, options.length))
          .addOptions(options)
      ));
    }
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(CUSTOM_PREFIX + 'nav:' + session.id + ':prev')
        .setLabel('Précédent')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(session.page <= 0),
      new ButtonBuilder()
        .setCustomId(CUSTOM_PREFIX + 'noop:' + session.id)
        .setLabel('Page ' + (session.page + 1) + '/' + totalPages)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(true),
      new ButtonBuilder()
        .setCustomId(CUSTOM_PREFIX + 'nav:' + session.id + ':next')
        .setLabel('Suivant')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(session.page >= totalPages - 1)
    ));
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(CUSTOM_PREFIX + 'page:' + session.id + ':clear')
        .setLabel('Aucun sur cette page')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(CUSTOM_PREFIX + 'page:' + session.id + ':keep')
        .setLabel('Tout garder (page)')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(CUSTOM_PREFIX + 'ask:' + session.id)
        .setLabel('Confirmer')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(CUSTOM_PREFIX + 'cancel:' + session.id)
        .setLabel('Annuler')
        .setStyle(ButtonStyle.Secondary)
    ));
    return rows;
  }

  confirmEmbed(client, interaction, session) {
    const targets = session.kickable.length - session.keep.size;
    const keptList = [...session.keep].slice(0, 20).map((id) => '<@' + id + '>').join(', ');
    const fields = [
      { name: emoji.members + '  À expulser', value: '**' + targets + '** membre(s)', inline: true },
      { name: emoji.check + '  Épargnés', value: '**' + session.keep.size + '**', inline: true },
      { name: emoji.rules + '  Protégés d\'office', value: '**' + session.protectedCount + '**', inline: true },
      { name: emoji.clipboard + '  Raison', value: truncate(session.reason || 'Kickall', 300), inline: false },
    ];
    if (session.keep.size > 0) {
      fields.push({ name: emoji.check + '  Membres épargnés', value: truncate(keptList + (session.keep.size > 20 ? ' … et ' + (session.keep.size - 20) + ' autre(s)' : ''), 1024), inline: false });
    }
    return this.embedFor(client, interaction, session, {
      color: 0xEF4444,
      title: emoji.moderation + '  Confirmer le kickall',
      description: '> Tu es sur le point d\'expulser **' + targets + '** membre(s).\n> Les membres épargnés et les protégés d\'office ne seront pas touchés. Cette action est définitive.',
      fields,
    });
  }

  confirmComponents(session) {
    const targets = session.kickable.length - session.keep.size;
    return [new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(CUSTOM_PREFIX + 'go:' + session.id)
        .setLabel('Oui, expulser ' + targets + ' membre(s)')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(targets <= 0),
      new ButtonBuilder()
        .setCustomId(CUSTOM_PREFIX + 'back:' + session.id)
        .setLabel('Retour')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(CUSTOM_PREFIX + 'cancel:' + session.id)
        .setLabel('Annuler')
        .setStyle(ButtonStyle.Secondary)
    )];
  }

  cancelledPayload(client, interaction, session) {
    const embed = this.embedFor(client, interaction, session, {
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
    } catch (err) { /* interaction expiree */ }
  }

  async handleInteraction(client, interaction, state) {
    const customId = interaction && interaction.customId ? String(interaction.customId) : '';
    if (!customId.startsWith(CUSTOM_PREFIX)) return false;
    const parts = customId.split(':');
    const action = parts[1];
    const sessionId = parts[2];
    const arg = parts[3];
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
      if (action === 'noop') {
        await this.replyEphemeral(interaction, 'Utilise les boutons ou le menu pour choisir qui épargner.');
        return true;
      }
      if (action === 'sel') {
        if (!interaction.isStringSelectMenu()) return true;
        const { items } = this.slice(session);
        const pageIds = new Set(items.map((m) => m.id));
        const selected = new Set((interaction.values || []).filter((id) => pageIds.has(id)));
        for (const id of pageIds) {
          if (selected.has(id)) session.keep.add(id);
          else session.keep.delete(id);
        }
        await interaction.update({ embeds: [this.panelEmbed(client, interaction, session)], components: this.panelComponents(session) });
        return true;
      }
      if (action === 'nav') {
        session.page += arg === 'next' ? 1 : -1;
        await interaction.update({ embeds: [this.panelEmbed(client, interaction, session)], components: this.panelComponents(session) });
        return true;
      }
      if (action === 'page') {
        const { items } = this.slice(session);
        for (const m of items) {
          if (arg === 'keep') session.keep.add(m.id);
          else session.keep.delete(m.id);
        }
        await interaction.update({ embeds: [this.panelEmbed(client, interaction, session)], components: this.panelComponents(session) });
        return true;
      }
      if (action === 'ask') {
        session.stage = 'confirm';
        await interaction.update({ embeds: [this.confirmEmbed(client, interaction, session)], components: this.confirmComponents(session) });
        return true;
      }
      if (action === 'back') {
        session.stage = 'selecting';
        await interaction.update({ embeds: [this.panelEmbed(client, interaction, session)], components: this.panelComponents(session) });
        return true;
      }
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
      this.log('[KICKALL] interaction ' + action + ': ' + (err && err.message ? err.message : err));
      await this.replyEphemeral(interaction, 'Erreur pendant le kickall : ' + truncate(err && err.message ? err.message : err, 150));
      return true;
    }
  }

  async executeKick(client, interaction, state, session) {
    const targets = session.kickable.filter((m) => !session.keep.has(m.id));
    const runtimeCfg = state && state.store && typeof state.store.guild === 'function' ? state.store.guild(session.guildId).antiraid : null;
    let whitelistedSkipped = 0;
    if (!targets.length) {
      await interaction.update({
        embeds: [this.embedFor(client, interaction, session, {
          color: 0x22C55E,
          title: emoji.check + '  Aucun membre à expulser',
          description: '> Tous les membres expulsables ont été épargnés.',
        })],
        components: [],
      });
      this.sessions.delete(session.id);
      return;
    }
    session.busy = true;
    await interaction.deferUpdate();
    const guild = client.guilds.cache.get(session.guildId)
      || await client.guilds.fetch(session.guildId).catch(() => null);
    if (!guild) {
      this.sessions.delete(session.id);
      await interaction.editReply({ embeds: [this.embedFor(client, interaction, session, {
        color: 0xEF4444,
        title: emoji.cross + '  Serveur introuvable',
        description: '> Le serveur a disparu ou le bot n\'y a plus accès.',
      })], components: [] }).catch(() => {});
      return;
    }
    const reason = ('Kickall' + (session.reason ? ' : ' + session.reason : '') + ' — par ' + session.authorName).slice(0, 480);
    let kicked = 0;
    let processed = 0;
    const failed = [];
    const progressEvery = targets.length > 20 ? 10 : 5;
    const startedAt = Date.now();

    const worker = async () => {
      while (true) {
        const target = targets.shift();
        if (!target) return;
        try {
          let member = guild.members.cache.get(target.id);
          if (!member && typeof guild.members.fetch === 'function') {
            member = await guild.members.fetch(target.id).catch(() => null);
          }
          if (!member) {
            failed.push({ name: target.name, error: 'Membre introuvable (déjà parti ?)' });
          } else if (isWhitelistedMember(member, runtimeCfg)) {
            whitelistedSkipped++;
          } else if (!member.kickable) {
            failed.push({ name: target.name, error: 'Plus expulsable (rôle ou permission)' });
          } else {
            await member.kick(reason);
            kicked++;
          }
        } catch (err) {
          failed.push({ name: target.name, error: truncate(err && err.message ? err.message : err, 120) });
        }
        processed++;
        if (processed % progressEvery === 0) {
          const remaining = targets.length;
          const total = session.kickable.length - session.keep.size;
          const embed = this.embedFor(client, interaction, session, {
            color: 0xEF4444,
            title: emoji.moderation + '  Kickall en cours…',
            description: '> **' + processed + ' / ' + total + '** membres traités\n> ' + emoji.check + ' Expulsés : **' + kicked + '**  •  ' + emoji.cross + ' Échecs : **' + failed.length + '**  •  Restants : **' + remaining + '**',
          });
          await interaction.editReply({ embeds: [embed], components: [] }).catch(() => {});
        }
        if (KICK_DELAY_MS > 0 && targets.length > 0) await sleep(KICK_DELAY_MS);
      }
    };

    const workers = [];
    for (let i = 0; i < Math.min(KICK_CONCURRENCY, targets.length); i++) workers.push(worker());
    await Promise.all(workers);

    this.sessions.delete(session.id);
    const elapsed = Math.max(0, Date.now() - startedAt);
    const fields = [
      { name: emoji.check + '  Expulsés', value: '**' + kicked + '**', inline: true },
      { name: emoji.cross + '  Échecs', value: '**' + failed.length + '**', inline: true },
      { name: emoji.rules + '  Épargnés', value: '**' + session.keep.size + '**', inline: true },
      { name: emoji.ping + '  Durée', value: (elapsed / 1000).toFixed(1) + ' s', inline: true },
    ];
    if (whitelistedSkipped > 0) {
      fields.push({ name: emoji.check + '  Whitelist', value: '**' + whitelistedSkipped + '** membre(s) ignoré(s) car protégé(s)', inline: true });
    }
    if (failed.length) {
      const lines = failed.slice(0, 12).map((f) => '• **' + f.name + '** — ' + truncate(f.error, 90));
      if (failed.length > 12) lines.push('… et ' + (failed.length - 12) + ' autre(s)');
      fields.push({ name: emoji.warning + '  Détail des échecs', value: truncate(lines.join('\n'), 1024), inline: false });
    }
    const summary = this.embedFor(client, interaction, session, {
      color: failed.length ? 0xF59E0B : 0x22C55E,
      title: emoji.moderation + '  Kickall terminé',
      description: '> **' + kicked + '** membre(s) expulsé(s) sur **' + (kicked + failed.length) + '** traité(s).\n> ' + emoji.check + ' ' + (session.keep.size + whitelistedSkipped) + ' membre(s) épargné(s) • ' + emoji.rules + ' ' + session.protectedCount + ' protégé(s) d\'office' + (whitelistedSkipped ? ' • whitelist : ' + whitelistedSkipped : '') + '.',
      fields,
    });
    try {
      await interaction.editReply({ embeds: [summary], components: [] });
    } catch (err) {
      try { if (interaction.message && typeof interaction.message.edit === 'function') await interaction.message.edit({ embeds: [summary], components: [] }); } catch (e) { /* message supprime */ }
    }
    this.log('[KICKALL] ' + interaction.user.tag + ' @ ' + guild.name + ' : ' + kicked + ' kick, ' + failed.length + ' echec(s), ' + session.keep.size + ' epargne(s)');
    await sendGuildLog(state && state.store, guild, {
      color: failed.length ? 0xF59E0B : 0xEF4444,
      title: emoji.moderation + '  Kickall exécuté',
      description: '> <@' + session.userId + '> a lancé un kickall sur **' + guild.name + '**.',
      fields: [
        { name: emoji.check + '  Expulsés', value: '**' + kicked + '**', inline: true },
        { name: emoji.cross + '  Échecs', value: '**' + failed.length + '**', inline: true },
        { name: emoji.rules + '  Épargnés', value: '**' + session.keep.size + '**', inline: true },
        { name: emoji.clipboard + '  Raison', value: truncate(session.reason || 'Kickall', 300), inline: false },
      ],
    });
  }
}

module.exports = { KickallManager, CUSTOM_PREFIX, PAGE_SIZE, SESSION_TTL_MS };

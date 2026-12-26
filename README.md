# Supermacy — Bot Discord (537 commandes, préfixe `+`)

Bot Discord en JavaScript (Node.js + discord.js v14) avec **537 commandes** uniques, des réponses en **embeds Supermacy**, un **dashboard web en direct** et un **hébergement multi-bots pour les acheteurs**. Préfixe par défaut : `+`.

## Ce que fait le bot

- **537 commandes** réparties en 13 catégories, toutes accessibles via le préfixe `+`.
- **Anti-raid complet** : filtre d'âge des comptes, détection de vague de joins, actions `kick` / `lock` / `both`, verrouillage automatique des salons, whitelist et alertes.
- **Verrou de vanity URL (`+lockurl`)** : verrouille un code `discord.gg/...` par serveur, surveille le niveau de boosts et l'URL 24h/24, alerte le propriétaire en MP (ou dans le salon de logs) dès que l'URL est libérée, modifiée ou prise par un autre serveur. Seul le propriétaire du serveur peut verrouiller ou libérer le code.
- **Kickall intégral (`+kickall`)** : réservé au **propriétaire du serveur**, expulse **tout le serveur sauf la whitelist** (`+wl`, membres et rôles), avec confirmation explicite, protections automatiques (auteur, propriétaire, bot jamais ciblé, rôles ≥ bot), suivi en direct, réessais sur limite de débit et journal des échecs.
- **Modération renforcée** : `+derank` retire tous les rôles d'un membre, `+lockname` / `+unlockname` bloquent ou débloquent son pseudo (réappliqué automatiquement en cas de changement), `+renew` recrée le salon ciblé (clone + suppression).
- **Confirmations auto-supprimées** : les réponses des commandes d'action (`+clear`, `+lock` / `+unlock`, `+hide` / `+unhide`, `+lockname` / `+unlockname`, `+kick`, `+ban`, `+warn`, `+renew`, etc.) sont supprimées automatiquement après 2 secondes ; les erreurs et messages d'usage restent visibles.
- **Tickets support (`+ticket`, `+ticket-panel`, `+ticket-config`, `+ticket-close`, `+ticket-claim`, `+ticket-unclaim`, `+ticket-add`, `+ticket-remove`, `+ticket-list` / `+tickets`)** : système complet avec panneau à bouton, salon privé par ticket, prise en charge par le staff, ajout/retrait de membres, fermeture avec suppression automatique du salon et transcription envoyée dans le journal, et configuration de la catégorie, du salon de journal et des rôles support. Les tickets ouverts sont persistés par serveur dans `lib/store.js`.
- **Configuration serveur (`+config`)** : journal d'événements, message et salon de bienvenue, auto-rôle, préfixe global et réinitialisation, réservés aux administrateurs et persistés dans `lib/store.js`.
- **Permissions granulaires** : niveaux `everyone < mod < admin < owner`, réglages par catégorie, commande, rôle ou membre.
- **Embeds Supermacy** : couleur par catégorie, auteur, footer, timestamp ; embed d'erreur et d'usage stylés.
- **Menu d'aide interactif** : `+help` ouvre un menu déroulant pour explorer les catégories, avec boutons Accueil, Aléatoire et Inviter Supermacy.
- **Sondages interactifs** : `+poll <question>` et `+quickpoll <question>` créent des sondages avec boutons cliquables et barre de progression en direct.
- **Réponse au ping** : mentionne le bot ou réponds à un de ses messages pour recevoir le préfixe actif et le total de commandes.
- **Recherche & suggestions** : `+search-commands <mot>`, `+command-info`, `+random-command`, et suggestion de la commande la plus proche en cas de faute de frappe.
- **Catégorie `owner`** : réservée aux IDs owner (`OWNER_ID` / `OWNER_IDS`), dont `1405277231298908180` et `272410535524302848` qui sont owners de **tous les bots**, y compris les bots hébergés des acheteurs. Gestion des bots hébergés (`+addbuyer`, `+removebuyer`, `+buyers`, `+buyer-info`, `+buyer-restart`, `+owner-stats`).
- **Catégorie `buyer`** : réservée aux acheteurs disposant d'un bot hébergé (`+mybot`, `+mybot-restart`, `+configbot` / `+botconfig`, `+set prefix`, `+buyer-guide`), et accessible au propriétaire du bot hébergé directement depuis son bot.
- **Whitelist interactive (`+wl`)** : panneau avec sélecteurs de rôles et de membres pour ajouter ou retirer des protections ; les rôles et membres whitelistés sont épargnés par l'anti-raid et automatiquement ignorés par `+kickall`.
- **Profil du bot (`+configbot` / `+botconfig`)** : grand panneau interactif avec menu déroulant et modales pour tout régler — pseudo global Discord, avatar, bannière, surnom, statut (`online`, `idle`, `dnd`, `invisible`), type d'activité (`playing`, `watching`, `listening`, `competing`, `streaming`) et URL de stream — avec persistance au redémarrage. Disponible sur le bot principal (owners) et sur chaque bot hébergé (son acheteur).
- **OSINT (`+osint`)** : toute la recherche OSINT passe par un seul embed à sélecteur avec sélecteur qui ouvre directement le formulaire complet (prénom, nom, date de naissance, ville, autres critères) : recherche personne, profils sociaux et entourage familial. Les résultats sont paginés avec des boutons Précédent, numéros de page (1, 2, 3...) et Suivant. Accessible aussi via `+help osint`.
- **Bots acheteurs hébergés 24h/24** : chaque acheteur ajouté obtient son propre client discord.js dans le même processus, avec les mêmes 537 commandes, son propre préfixe (`+set prefix <nouveau>`, persisté par bot), ses propres application emojis synchronisées automatiquement et une durée d'abonnement (1 mois, 2 mois, 1 an, 30j, 12h, permanent…). À expiration, le bot est arrêté et marqué `expired`.
- **Préfixe par bot** : `+set prefix <1 à 5 caractères>` et `+set prefix reset` sont réservés aux bots hébergés des acheteurs (seul l'acheteur propriétaire du bot ou un owner global peut les utiliser) ; le préfixe est persisté par bot (fichier local + sauvegarde Discord). Le bot principal garde son comportement d'origine : `+setprefix <préfixe>`, `+prefix-reset` et `+config prefix` restent réservés aux administrateurs du serveur.
- **Emojis par bot** : les 59 emojis custom sont uploadés comme application emojis sur le bot principal et sur chaque bot acheteur, puis résolus dynamiquement par client (aucun emoji cassé, aucun Unicode).
- **Dashboard web live** : statut en ligne, latence, uptime, serveurs, membres, bots hébergés, catégories, activité en direct, top commandes, état de la connexion et du keepalive.
- **Présence Discord** : affiche l'invitation du serveur Discord (`Joue à discord.gg/...`), configurable via `invite` dans `config.json` ou `DISCORD_INVITE`, ou personnalisée avec `+configbot status` et `+configbot activity`.
- **24/7 sur Render** : serveur HTTP sur `$PORT`, health check `/healthz`, ping interne toutes les 4 min et workflow GitHub Actions toutes les 10 min.

## Catégories (537 commandes)

| Catégorie | Commandes | Exemples |
|---|---|---|
| Texte & Encodage (`text`) | 120 | `+upper`, `+base64`, `+morse` |
| Maths & Conversions (`math`) | 100 | `+add`, `+factorial`, `+roman-encode` |
| Fun & Jeux (`fun`) | 80 | `+8ball`, `+roll 2d20+3`, `+poll` |
| Utilitaires (`utility`) | 77 | `+help`, `+userinfo`, `+config`, `+setprefix`, `+renew` |
| Modération (`moderation`) | 45 | `+kick`, `+kickall`, `+derank`, `+lockname`, `+unlockname` |
| Tickets (`tickets`) | 9 | `+ticket`, `+ticket-panel`, `+ticket-config`, `+ticket-close` |
| Rôles & Salons (`roles`) | 37 | `+role-create`, `+channel-create`, `+overwrite-deny` |
| Économie (`economy`) | 37 | `+daily`, `+work`, `+balance` |
| Anti-raid (`antiraid`, admin) | 13 | `+antiraid`, `+wl`, `+antiraid-on`, `+antiraid-lock`, `+lockurl` |
| Permissions (`perms`, admin) | 7 | `+perms`, `+perms-set`, `+perms-role` |
| Propriétaire (`owner`, privée) | 6 | `+addbuyer`, `+buyers`, `+owner-stats` |
| Acheteurs (`buyer`, privée) | 5 | `+mybot`, `+set prefix`, `+configbot`, `+mybot-restart`, `+buyer-guide` |
| OSINT (`osint`) | 1 | `+osint` |

Total : **537** (vérifiable avec `node commands/index.js` ou `npm.cmd run commands`).

## Owner et acheteurs (hébergement multi-bots)

Les owners sont définis par `OWNER_ID` (propriétaire de l'application, par défaut `1565432608454737991`) et `OWNER_IDS` (liste séparée par des virgules, `272410535524302848` et `1405277231298908180` par défaut). Le propriétaire de l'application est aussi ajouté automatiquement à la connexion.

1. L'owner tape `+addbuyer <id utilisateur> <token du bot> <durée>` (ex. `+addbuyer 123456789012345678 TOKEN 2 mois`) dans un salon où le bot principal est présent. Le message contenant le token est supprimé automatiquement, le token est validé auprès de Discord puis conservé uniquement côté serveur (jamais renvoyé dans les réponses, le dashboard ou `/api/status`).
2. Le bot de l'acheteur se connecte immédiatement avec les mêmes 537 commandes, son propre préfixe (par défaut `+`, modifiable via `+set prefix <nouveau>`), ses propres application emojis synchronisées et se reconnecte automatiquement.
3. L'acheteur dispose de `+mybot`, `+mybot-restart`, `+configbot` / `+botconfig`, `+set prefix <nouveau>` et `+buyer-guide` sur son bot hébergé (les commandes `buyer` sont accessibles à l'acheteur propriétaire du bot, y compris via `+help`). Les commandes `owner` restent réservées aux IDs owners, mais `1405277231298908180` et `272410535524302848` sont owners de tous les bots, y compris les bots hébergés.
   Le bot acheteur doit avoir l'option **Message Content Intent** activée dans son portail développeur (Bot > Privileged Gateway Intents) ; sinon `+addbuyer` indique précisément quoi activer. Ses application emojis sont synchronisées automatiquement à la connexion (réutilisation par nom, upload des manquants).
4. `+removebuyer <id utilisateur>` arrête le client et retire l'acheteur ; `+buyer-restart <id>` le redémarre (refusé si l'abonnement est expiré) ; `+buyers` et `+buyer-info <id>` affichent l'état, la durée et l'expiration. Un abonnement expiré est arrêté automatiquement (vérification toutes les 30 s) ; relancer `+addbuyer` avec une nouvelle durée le renouvelle.

### Persistance

Le disque Render gratuit est éphémère : en plus de `data/buyers.json`, le bot recopie automatiquement la liste (identifiants + tokens) dans un salon Discord privé `#supermacy-buyers` du serveur `BACKUP_GUILD_ID` (par défaut `1585743754474692720`), visible uniquement par le bot. Au démarrage, la sauvegarde la plus récente entre le fichier local et Discord est restaurée. Les tokens ne sont jamais exposés dans les réponses, le dashboard ou l'API.

## Verrou de vanity URL (`+lockurl`)

Discord réserve la modification de la vanity URL aux comptes utilisateurs : un bot reçoit `403 Bots cannot use this endpoint` sur `PATCH /guilds/{id}/vanity-url`. Le bot verrouille donc le code côté serveur, le surveille en continu (événement `guildUpdate` + vérification toutes les 30 s, réglable avec `LOCKURL_INTERVAL_MS`) et alerte le propriétaire du serveur en MP (repli : salon de logs anti-raid ou salon système) :

- `+lockurl <code|url>` : verrouille `zed` ou `discord.gg/zed` (propriétaire du serveur ou owner du bot uniquement) ;
- `+lockurl status` : état du verrou, niveau de boosts et URL actuelle ;
- `+lockurl check` : vérification immédiate ;
- `+lockurl off` : libère le verrou (propriétaire du serveur ou owner du bot uniquement).

États surveillés : `active`, `waiting_boosts` (niveau 3 perdu, URL libérée), `taken` (code pris par un autre serveur, avec son nom et son ID), `changed` (URL du serveur différente du code verrouillé), `not_applied` (niveau 3 atteint, code pas encore appliqué). Le verrou reste actif même quand l'URL est libérée ; seul le propriétaire du serveur peut le modifier ou le retirer.

## Démarrage local

```powershell
npm.cmd install
npm.cmd start
```

Configuration (la variable d'environnement est prioritaire) :

1. `config.json` : `{ "token": "TON_TOKEN", "prefix": "+", "invite": "https://discord.gg/ton-invitation" }`
2. Variables d'environnement : `DISCORD_TOKEN`, `PREFIX`, `DISCORD_INVITE`, `OWNER_ID`, `OWNER_IDS`, `BACKUP_GUILD_ID`, `KEEPALIVE_INTERVAL_MS`.

Dashboard local : http://localhost:3000 (ou `PORT` si défini).

## Déploiement sur Render (24h/24)

Le bot est **déjà déployé et en ligne** sur Render :

- Dashboard : https://ollie-bot-onhb.onrender.com
- Health check : https://ollie-bot-onhb.onrender.com/healthz
- Statut JSON : https://ollie-bot-onhb.onrender.com/api/status
- Dépôt GitHub : https://github.com/uhq1337uhb-collab/ollie-bot
- Dashboard Render : https://dashboard.render.com/web/srv-dcmoddek1f9s73edgltg

Chaque `git push origin main` redéploie automatiquement le service (`render.yaml` + `autoDeploy: true`).
Pour recréer le service ailleurs : **New +** → **Blueprint** → sélectionne le dépôt → renseigne `DISCORD_TOKEN` → **Apply**.

### Ce que fait `render.yaml`

- Service web Node (`plan: free`, région `frankfurt`), health check `/healthz`.
- Build : `npm ci --omit=dev` — démarrage : `node index.js`.
- Variables : `DISCORD_TOKEN` (secrète, à renseigner dans Render), `PREFIX`, `DISCORD_INVITE`, `OWNER_ID`, `OWNER_IDS`, `BACKUP_GUILD_ID`, `KEEPALIVE_INTERVAL_MS`.

### Connexion continue

- Reconnexion automatique du client principal en cas d'échec de login (backoff jusqu'à 60 s) et des clients acheteurs (shard reconnect géré par discord.js, session invalidée marquée en erreur).
- Ping HTTP interne toutes les 4 min vers `KEEPALIVE_URL` / `RENDER_EXTERNAL_URL` + `/healthz` pour garder l'instance gratuite éveillée.
- Workflow GitHub Actions `.github/workflows/keepalive.yml` : ping externe toutes les 10 min vers `/healthz`.

## API HTTP

- `GET /` : dashboard Supermacy.
- `GET /api/status` : état complet en JSON (bot, commandes, usage, bots hébergés, activité, connexion, keepalive) sans aucun token.
- `GET /healthz` : `ok` si le bot principal est connecté, `starting` sinon.
- `GET /emojis/<nom>.png|.gif` : emojis custom servis localement pour le dashboard.

## Emojis custom

Les emojis du bot et du dashboard sont des emojis personnalisés emoji.gg, centralisés dans `commands/_emojis.js` et servis par la route `/emojis/` depuis le dossier `emojis/`. Au démarrage de chaque client (bot principal et chaque bot acheteur), `lib/emoji-sync.js` liste les application emojis du bot, réutilise celles déjà présentes par nom, uploade les 59 manquantes depuis `emojis/` puis construit une carte `nom -> <:nom:id>` par client. `lib/emoji-context.js` (AsyncLocalStorage) résout les emojis dynamiquement pour chaque message et interaction, y compris dans les menus, boutons et embeds. Aucun emoji Unicode dans le bot ni dans le dashboard, et aucun markup custom dans `author.name` ou `footer.text` : Discord ne parse pas les emojis custom dans ces deux champs. L'emoji de catégorie est donc placé dans la description ou le titre (champs parsés), ce qui garantit un rendu visible sur le bot principal comme sur chaque bot hébergé.

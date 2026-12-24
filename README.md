# Supermacy — Bot Discord (518 commandes, préfixe `+`)

Bot Discord en JavaScript (Node.js + discord.js v14) avec **518 commandes** uniques, des réponses en **embeds Supermacy**, un **dashboard web en direct** et un **hébergement multi-bots pour les acheteurs**. Préfixe par défaut : `+`.

## Ce que fait le bot

- **518 commandes** réparties en 11 catégories (7 publiques, 2 à permissions et 2 privées), toutes accessibles via le préfixe `+`.
- **Anti-raid complet** : filtre d'âge des comptes, détection de vague de joins, actions `kick` / `lock` / `both`, verrouillage automatique des salons, whitelist et alertes.
- **Permissions granulaires** : niveaux `everyone < mod < admin < owner`, réglages par catégorie, commande, rôle ou membre.
- **Embeds Supermacy** : couleur par catégorie, auteur, footer, timestamp ; embed d'erreur et d'usage stylés.
- **Menu d'aide interactif** : `+help` ouvre un menu déroulant pour explorer les catégories, avec boutons Accueil, Aléatoire et Inviter Supermacy.
- **Sondages interactifs** : `+poll <question>` et `+quickpoll <question>` créent des sondages avec boutons cliquables et barre de progression en direct.
- **Réponse au ping** : mentionne le bot ou réponds à un de ses messages pour recevoir le préfixe actif et le total de commandes.
- **Recherche & suggestions** : `+search-commands <mot>`, `+command-info`, `+random-command`, et suggestion de la commande la plus proche en cas de faute de frappe.
- **Catégorie `owner`** : visible dans l'aide avec la mention « Réservé au propriétaire », réservée aux IDs owner (`OWNER_ID` / `OWNER_IDS`), gestion des bots hébergés (`+addbuyer`, `+removebuyer`, `+buyers`, `+buyer-info`, `+buyer-restart`, `+owner-stats`).
- **Catégorie `buyer`** : réservée aux acheteurs disposant d'un bot hébergé (`+mybot`, `+mybot-restart`, `+mybot-invite`, `+buyer-guide`).
- **Bots acheteurs hébergés 24h/24** : chaque acheteur ajouté obtient son propre client discord.js dans le même processus, avec les mêmes 518 commandes et le même préfixe, surveillance et reconnexion automatique.
- **Dashboard web live** : statut en ligne, latence, uptime, serveurs, membres, bots hébergés, catégories, activité en direct, top commandes, état de la connexion et du keepalive.
- **Présence Discord** : affiche l'invitation du serveur Discord (`Joue à discord.gg/...`), configurable via `invite` dans `config.json` ou `DISCORD_INVITE`.
- **24/7 sur Render** : serveur HTTP sur `$PORT`, health check `/healthz`, ping interne toutes les 4 min et workflow GitHub Actions toutes les 10 min.

## Catégories (518 commandes)

| Catégorie | Commandes | Exemples |
|---|---|---|
| Texte & Encodage (`text`) | 120 | `+upper`, `+base64`, `+morse` |
| Maths & Conversions (`math`) | 100 | `+add`, `+factorial`, `+roman-encode` |
| Fun & Jeux (`fun`) | 80 | `+8ball`, `+roll 2d20+3`, `+poll` |
| Utilitaires (`utility`) | 75 | `+help`, `+userinfo`, `+serverinfo` |
| Modération (`moderation`) | 41 | `+kick`, `+ban`, `+clear` |
| Rôles & Salons (`roles`) | 37 | `+role-create`, `+channel-create`, `+overwrite-deny` |
| Économie (`economy`) | 37 | `+daily`, `+work`, `+balance` |
| Anti-raid (`antiraid`, admin) | 11 | `+antiraid`, `+antiraid-on`, `+antiraid-lock` |
| Permissions (`perms`, admin) | 7 | `+perms`, `+perms-set`, `+perms-role` |
| Propriétaire (`owner`, privée) | 6 | `+addbuyer`, `+buyers`, `+owner-stats` |
| Acheteurs (`buyer`, privée) | 4 | `+mybot`, `+mybot-restart`, `+mybot-invite`, `+buyer-guide` |

Total : **518** (vérifiable avec `node commands/index.js` ou `npm.cmd run commands`).

## Owner et acheteurs (hébergement multi-bots)

Les owners sont définis par `OWNER_ID` (propriétaire de l'application, par défaut `1565432608454737991`) et `OWNER_IDS` (liste séparée par des virgules, `272410535524302848` par défaut). Le propriétaire de l'application est aussi ajouté automatiquement à la connexion.

1. L'owner tape `+addbuyer <id utilisateur> <token du bot>` dans un salon où le bot principal est présent. Le message contenant le token est supprimé automatiquement, le token est validé auprès de Discord puis conservé uniquement côté serveur (jamais renvoyé dans les réponses, le dashboard ou `/api/status`).
2. Le bot de l'acheteur se connecte immédiatement avec les mêmes 518 commandes, le préfixe `+` et se reconnecte automatiquement.
3. L'acheteur dispose de `+mybot`, `+mybot-restart`, `+mybot-invite` et `+buyer-guide`. Les commandes `owner` sont toujours refusées aux clients hébergés.
   Le bot acheteur doit avoir l'option **Message Content Intent** activée dans son portail développeur (Bot > Privileged Gateway Intents) ; sinon `+addbuyer` indique précisément quoi activer.
4. `+removebuyer <id utilisateur>` arrête le client et retire l'acheteur ; `+buyer-restart <id>` le redémarre ; `+buyers` et `+buyer-info <id>` affichent l'état.

### Persistance

Le disque Render gratuit est éphémère : en plus de `data/buyers.json`, le bot recopie automatiquement la liste (identifiants + tokens) dans un salon Discord privé `#supermacy-buyers` du serveur `BACKUP_GUILD_ID` (par défaut `1585743754474692720`), visible uniquement par le bot. Au démarrage, la sauvegarde la plus récente entre le fichier local et Discord est restaurée. Les tokens ne sont jamais exposés dans les réponses, le dashboard ou l'API.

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

Les emojis du bot et du dashboard sont des emojis personnalisés emoji.gg, centralisés dans `commands/_emojis.js` (identifiants d'application emojis) et servis par la route `/emojis/` depuis le dossier `emojis/`. Aucun emoji Unicode dans le bot ni dans le dashboard.

# OLLIE — Bot Discord (500 commandes, préfixe `+`)

Bot Discord en JavaScript (Node.js + discord.js v14) avec **exactement 500 commandes** uniques, des réponses en **embeds stylés** et un **dashboard web en direct**.

## ✨ Ce que fait le bot

- **500 commandes** réparties en 7 catégories, toutes accessibles via le préfixe `+`.
- **Embeds OLLIE** : chaque réponse a sa couleur de catégorie, son auteur, son footer, son timestamp.
- **Menu d'aide interactif** : `+help` ouvre un menu déroulant pour explorer les catégories, des boutons `Accueil`, `Commande aléatoire` et `Inviter OLLIE`.
- **Sondages interactifs** : `+poll <question>` et `+quickpoll <question>` créent des sondages avec boutons cliquables et barre de progression en direct.
- **Recherche & suggestions** : `+search-commands <mot>`, `+command-info`, `+random-command`, et si tu te trompes de commande le bot te propose la plus proche.
- **Dashboard web live** (servi par le bot) : statut en ligne, latence, uptime, serveurs, membres, commandes exécutées, top commandes.
- **Présence Discord** : affiche l'invitation du serveur Discord (`Joue à discord.gg/...`), configurable via `invite` dans `config.json` ou `DISCORD_INVITE`.
- **24/7 sur Render** : serveur HTTP sur `$PORT`, health check `/healthz`, et ping automatique toutes les 10 min pour garder l'instance gratuite éveillée.

## 📂 Catégories (500 commandes)

| Catégorie | Commandes | Exemples |
|---|---|---|
| 🔤 Texte & Encodage (`text`) | 120 | `+upper`, `+base64`, `+morse` |
| 🧮 Maths & Conversions (`math`) | 100 | `+add`, `+factorial`, `+roman-encode` |
| 🎉 Fun & Jeux (`fun`) | 85 | `+8ball`, `+roll 2d20+3`, `+poll` |
| 🛠️ Utilitaires (`utility`) | 80 | `+help`, `+userinfo`, `+serverinfo` |
| 🛡️ Modération (`moderation`) | 41 | `+kick`, `+ban`, `+clear` |
| 🎭 Rôles & Salons (`roles`) | 37 | `+role-create`, `+channel-create`, `+overwrite-deny` |
| 💰 Économie (`economy`) | 37 | `+daily`, `+work`, `+balance` |

Total : **500** (vérifiable avec `npm run commands`).

## 🚀 Démarrage local

```powershell
npm.cmd install
npm.cmd start
```

Le token se configure de deux façons (la variable d'environnement est prioritaire) :

1. `config.json` : `{ "token": "TON_TOKEN", "prefix": "+", "invite": "https://discord.gg/ton-invitation" }`
2. Variables d'environnement : `DISCORD_TOKEN`, `PREFIX` et `DISCORD_INVITE`

Dashboard local : http://localhost:3000 (ou `PORT` si défini).

## ☁️ Déploiement sur Render (24h/24)

Le dépôt contient déjà `render.yaml` (Blueprint) et le code est prêt pour Render.

1. Crée un dépôt **GitHub vide** (sans README), par exemple `ollie-bot`.
2. Dans ce dossier :
   ```powershell
   git remote add origin https://github.com/<ton-pseudo>/ollie-bot.git
   git push -u origin main
   ```
3. Va sur [dashboard.render.com](https://dashboard.render.com) → **New +** → **Blueprint** → sélectionne le dépôt.
4. Render détecte `render.yaml`. Renseigne la variable `DISCORD_TOKEN` (le token du bot) quand il la demande, puis **Apply**.
5. Après quelques minutes, le bot est en ligne et le dashboard est disponible sur `https://<nom-du-service>.onrender.com`.

### Ce que fait `render.yaml`

- Service web Node (`plan: free`, région `frankfurt`).
- Build : `npm ci --omit=dev` — démarrage : `node index.js`.
- Health check Render : `/healthz`.
- Variables : `DISCORD_TOKEN` (secret, à saisir dans Render), `PREFIX=+`, `DISCORD_INVITE=https://discord.gg/7JxEv6mfKc`, `NODE_VERSION=22.12.0`, `KEEPALIVE_INTERVAL_MS=600000`.

### Rester connecté 24h/24

- Le bot écoute sur `process.env.PORT` et expose un serveur HTTP : Render peut donc l'héberger comme **Web Service**.
- Le plan gratuit de Render met une instance en veille après **15 min sans trafic entrant**. Le bot s'auto-ping donc sur `RENDER_EXTERNAL_URL/healthz` toutes les **10 min** (`KEEPALIVE_INTERVAL_MS`), ce qui compte comme trafic entrant et le garde éveillé.
- Pour un « always on » garanti sans dépendre du ping : passe le service en plan payant **Starter** dans Render (Settings → Instance Type). Sinon le plan gratuit suffit pour du 24/7 avec le keepalive.
- Le bot se reconnecte tout seul à Discord (discord.js) et gère proprement `SIGTERM`/`SIGINT`.

## 🔐 Sécurité

- `config.json` et `data/` sont dans `.gitignore` : le token n'est **jamais** poussé sur GitHub.
- Si le token a été partagé publiquement (chat, capture, etc.), régénère-le dans le Discord Developer Portal → Bot → Reset Token, puis mets-le à jour dans Render (Environment) et dans `config.json`.

## 🗂️ Structure

```
index.js                  Cœur du bot : client Discord, commandes, interactions, dashboard HTTP, keepalive
commands/index.js         Registre des 500 commandes (doublons interdits)
commands/_ui.js           Embeds OLLIE, menu d'aide, sondages interactifs
commands/_util.js         Helpers partagés (couleurs, temps, résolveurs)
commands/text.js         120 commandes texte / encodage / hash
commands/math.js         100 commandes maths / conversions
commands/fun.js          85 commandes fun / jeux / sondages
commands/utility.js      80 commandes utilitaires (dont help)
commands/moderation.js   41 commandes de modération
commands/roles.js        37 commandes rôles / salons / threads / emojis
commands/economy.js      37 commandes d'économie (persistance data/economy.json)
commands/misc.js         Module réserve (0 commande, garde le total à 500)
lib/dashboard.html       Dashboard web live (thème sombre, néon)
lib/avatar.png           Avatar du bot
emojis/                  472 emojis (PNG/GIF) issus de 26 packs emoji.gg + _manifest.json
render.yaml              Blueprint Render
config.example.json      Modèle de configuration
```

## 🎨 Collection d'emojis (emoji.gg)

Le dossier `emojis/` contient **472 emojis** (374 PNG, 98 GIF, ~22 Mo) choisis pour un serveur/bot Discord, issus de 26 packs de [emoji.gg/packs](https://emoji.gg/packs/) :

- **Utilitaires & rôles** : Crimson / Blurple / Silver / Gold / White Utility Icons, discord server utility, All Discord Needs, BASIC ESSENTIALS, Rose Server Utility Icons
- **Modération / staff / admin** : Moderation members boosts, Discord Admin Staff Roles, Staff Pack, Developer & Staff Wrench, Pastel Staff/Mod Shield, Moderation, Color Shields, Pastel Owner Crown
- **Badges & vérifiés** : Minimal Verified Checkmark, Colorful Verified Badge
- **Flèches & onboarding** : Arrow Collection, For Your Discord Onboarding, Discord Welcome Decorations, Channel Emojis
- **Bots & messagerie** : Clyde Pack, discord bot, discord bot pack, Messaging
- **Réactions & fun** : Golden Chat Reactions, Cute Love Reactions, Animated Heart Emojis, Toshi Animated Reactions, Animated Cosmic Icons

`emojis/_manifest.json` liste chaque fichier avec son nom, son pack d'origine et son URL source.

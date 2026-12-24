const fs = require('fs');
const path = require('path');
const { formatDuration, pick, rand, resolveMember } = require('./_util');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'economy.json');

let store = {};
try {
  const raw = fs.readFileSync(DATA_FILE, 'utf8');
  const parsed = JSON.parse(raw);
  if (parsed && typeof parsed === 'object') store = parsed;
} catch { store = {}; }

let saveTimer = null;
function persist() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2));
    } catch (err) {
      console.error('Sauvegarde economie impossible:', err.message);
    }
  }, 400);
  if (saveTimer.unref) saveTimer.unref();
}

const ITEMS = {
  cafe: { name: 'Cafe', price: 20, desc: 'Un petit cafe serre' },
  pizza: { name: 'Pizza', price: 60, desc: 'Une pizza entiere' },
  chapeau: { name: 'Chapeau', price: 120, desc: 'Un chapeau stylé' },
  bouclier: { name: 'Bouclier', price: 250, desc: 'Un bouclier solide' },
  epee: { name: 'Epee', price: 300, desc: 'Une epee de collection' },
  montre: { name: 'Montre', price: 500, desc: 'Une montre de luxe' },
  diamant: { name: 'Diamant', price: 1500, desc: 'Un diamant brillant' },
  dragon: { name: 'Dragon', price: 5000, desc: 'Un dragon de compagnie' },
};

function newAccount() {
  return {
    balance: 100, bank: 0,
    lastDaily: 0, lastWeekly: 0, lastWork: 0, lastBeg: 0, lastCrime: 0, lastRob: 0,
    lastMine: 0, lastFish: 0, lastHunt: 0, lastChop: 0, lastForage: 0, lastFarm: 0, lastInterest: 0,
    inventory: {}, stats: { worked: 0, crime: 0, robbed: 0, gambled: 0, wins: 0 },
  };
}

function acc(id) {
  if (!store[id]) store[id] = newAccount();
  const a = store[id];
  if (!a.inventory) a.inventory = {};
  if (!a.stats) a.stats = {};
  if (typeof a.balance !== 'number') a.balance = 100;
  if (typeof a.bank !== 'number') a.bank = 0;
  return a;
}

function total(a) { return a.balance + a.bank; }

function cooldown(a, key, ms) {
  const now = Date.now();
  const elapsed = now - (a[key] || 0);
  if (elapsed < ms) return { ok: false, remaining: ms - elapsed };
  a[key] = now;
  return { ok: true };
}

function parseStake(ctx, a, idx) {
  const raw = (ctx.args[idx] || '').toLowerCase();
  if (raw === 'all' || raw === 'tout' || raw === 'max') return Math.floor(a.balance);
  if (raw === 'half' || raw === 'moitie') return Math.floor(a.balance / 2);
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.floor(n);
}

function parseAmount(raw, available) {
  const v = String(raw || '').toLowerCase();
  if (v === 'all' || v === 'tout' || v === 'max') return Math.floor(available);
  if (v === 'half' || v === 'moitie') return Math.floor(available / 2);
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.floor(n);
}

module.exports = (api) => {
  const E = (name, desc, fn, opts) => api.add(name, 'economy', desc, fn, opts || {});
  const miss = (u) => 'Utilisation: +' + u;

  E('balance', 'Affiche ton argent (liquide et banque)', ctx => {
    const a = acc(ctx.author.id);
    return {
      embed: {
        title: 'Porte-monnaie de ' + ctx.author.username,
        color: 0x2ecc71,
        fields: [
          { name: 'Liquide', value: String(a.balance), inline: true },
          { name: 'Banque', value: String(a.bank), inline: true },
          { name: 'Total', value: String(total(a)), inline: true },
        ],
      },
    };
  });

  E('bank', 'Affiche le solde de ta banque', ctx => {
    const a = acc(ctx.author.id);
    return 'Banque de ' + ctx.author.username + ': ' + a.bank + ' (liquide: ' + a.balance + ', total: ' + total(a) + ')';
  });

  E('daily', 'Recupere ta recompense quotidienne (toutes les 24h)', ctx => {
    const a = acc(ctx.author.id);
    const cd = cooldown(a, 'lastDaily', 86400000);
    if (!cd.ok) return 'Daily deja pris. Reviens dans ' + formatDuration(cd.remaining) + '.';
    const reward = 250;
    a.balance += reward;
    persist();
    return 'Daily recupere: +' + reward + ' pieces. Solde: ' + a.balance;
  });

  E('weekly', 'Recupere ta recompense hebdomadaire (toutes les 7j)', ctx => {
    const a = acc(ctx.author.id);
    const cd = cooldown(a, 'lastWeekly', 7 * 86400000);
    if (!cd.ok) return 'Weekly deja pris. Reviens dans ' + formatDuration(cd.remaining) + '.';
    const reward = 1000;
    a.balance += reward;
    persist();
    return 'Weekly recupere: +' + reward + ' pieces. Solde: ' + a.balance;
  });

  E('work', 'Travaille pour gagner de l argent (1h de cooldown)', ctx => {
    const a = acc(ctx.author.id);
    const cd = cooldown(a, 'lastWork', 3600000);
    if (!cd.ok) return 'Tu es fatigue. Reviens travailler dans ' + formatDuration(cd.remaining) + '.';
    const jobs = ['livreur de pizzas', 'developpeur', 'vendeur', 'serveur', 'streamer', 'mecanicien', 'prof de maths', 'jardinier'];
    const pay = rand(50, 150);
    a.balance += pay;
    a.stats.worked = (a.stats.worked || 0) + 1;
    persist();
    return 'Tu as travaille comme ' + pick(jobs) + ' et gagne ' + pay + ' pieces. Solde: ' + a.balance;
  });

  E('beg', 'Mendie quelques pieces (30s de cooldown)', ctx => {
    const a = acc(ctx.author.id);
    const cd = cooldown(a, 'lastBeg', 30000);
    if (!cd.ok) return 'Attends ' + formatDuration(cd.remaining) + ' avant de mendier encore.';
    const got = rand(1, 25);
    a.balance += got;
    persist();
    return pick(['Un passant te donne ', 'Un inconnu genereux te laisse ', 'Une vieille dame te tend ', 'Tu trouves par terre ']) + got + ' pieces. Solde: ' + a.balance;
  });

  E('crime', 'Tente un coup louche: gain ou amende (2h de cooldown)', ctx => {
    const a = acc(ctx.author.id);
    const cd = cooldown(a, 'lastCrime', 2 * 3600000);
    if (!cd.ok) return 'Trop chaud pour recommencer. Attends ' + formatDuration(cd.remaining) + '.';
    a.stats.crime = (a.stats.crime || 0) + 1;
    if (Math.random() < 0.55) {
      const gain = rand(100, 400);
      a.balance += gain;
      persist();
      return 'Coup reussi ! Tu empoches ' + gain + ' pieces. Solde: ' + a.balance;
    }
    const fine = Math.min(a.balance, rand(50, 200));
    a.balance -= fine;
    persist();
    return 'Coup rate ! Tu perds ' + fine + ' pieces d amende. Solde: ' + a.balance;
  });

  E('rob', 'Tente de voler un membre: +rob <membre> (1h de cooldown)', async ctx => {
    const a = acc(ctx.author.id);
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('rob <membre>');
    if (target.id === ctx.author.id) return 'Tu ne peux pas te voler toi-meme.';
    if (target.user.bot) return 'Les bots n ont pas de portefeuille.';
    const cd = cooldown(a, 'lastRob', 3600000);
    if (!cd.ok) return 'Tu es en cavale. Attends ' + formatDuration(cd.remaining) + '.';
    const t = acc(target.id);
    if (t.balance < 20) return target.user.username + ' n a pas assez de liquide (minimum 20).';
    a.stats.robbed = (a.stats.robbed || 0) + 1;
    if (Math.random() < 0.4) {
      const gain = Math.max(10, Math.floor(t.balance * (rand(10, 40) / 100)));
      t.balance -= gain;
      a.balance += gain;
      persist();
      return 'Vol reussi ! Tu prends ' + gain + ' pieces a ' + target.user.username + '.';
    }
    const fine = Math.min(a.balance, Math.max(10, Math.floor(a.balance * 0.1)));
    a.balance -= fine;
    persist();
    return 'Vol rate ! Tu payes ' + fine + ' pieces en amende.';
  });

  E('pay', 'Transfert de l argent liquide a un membre: +pay <membre> <montant>', async ctx => {
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('pay <membre> <montant>');
    if (target.id === ctx.author.id) return 'Tu ne peux pas te payer toi-meme.';
    if (target.user.bot) return 'Les bots n acceptent pas les paiements.';
    const a = acc(ctx.author.id);
    const amount = parseAmount(ctx.args[1], a.balance);
    if (!Number.isInteger(amount) || amount <= 0) return miss('pay <membre> <montant>');
    if (amount > a.balance) return 'Tu n as que ' + a.balance + ' pieces en liquide.';
    const t = acc(target.id);
    a.balance -= amount;
    t.balance += amount;
    persist();
    return 'Tu as paye ' + amount + ' pieces a ' + target.user.username + '.';
  });

  E('deposit', 'Depose du liquide a la banque: +deposit <montant|all>', ctx => {
    const a = acc(ctx.author.id);
    const amount = parseAmount(ctx.args[0], a.balance);
    if (!Number.isInteger(amount) || amount <= 0) return miss('deposit <montant|all>');
    if (amount > a.balance) return 'Tu n as que ' + a.balance + ' pieces en liquide.';
    a.balance -= amount;
    a.bank += amount;
    persist();
    return 'Depose ' + amount + ' pieces. Banque: ' + a.bank;
  });

  E('withdraw', 'Retire de l argent de la banque: +withdraw <montant|all>', ctx => {
    const a = acc(ctx.author.id);
    const amount = parseAmount(ctx.args[0], a.bank);
    if (!Number.isInteger(amount) || amount <= 0) return miss('withdraw <montant|all>');
    if (amount > a.bank) return 'Ta banque contient seulement ' + a.bank + ' pieces.';
    a.bank -= amount;
    a.balance += amount;
    persist();
    return 'Retire ' + amount + ' pieces. Liquide: ' + a.balance;
  });

  E('interest', 'Recolte les interets de ta banque (2% par jour)', ctx => {
    const a = acc(ctx.author.id);
    const cd = cooldown(a, 'lastInterest', 86400000);
    if (!cd.ok) return 'Interets deja pris. Reviens dans ' + formatDuration(cd.remaining) + '.';
    const gain = Math.floor(a.bank * 0.02);
    if (gain <= 0) return 'Ta banque est vide ou trop petite pour generer des interets.';
    a.bank += gain;
    persist();
    return 'Interets recuperes: +' + gain + ' pieces. Banque: ' + a.bank;
  });

  E('gamble-flip', 'Mise sur pile ou face: +gamble-flip <mise|all> [pile|face]', ctx => {
    const a = acc(ctx.author.id);
    const stake = parseStake(ctx, a, 0);
    if (!Number.isInteger(stake) || stake <= 0) return miss('gamble-flip <mise> [pile|face]');
    if (stake > a.balance) return 'Tu n as pas assez de liquide (' + a.balance + ').';
    const choice = (ctx.args[1] || 'pile').toLowerCase();
    if (!['pile', 'face'].includes(choice)) return 'Choisis pile ou face.';
    const result = pick(['pile', 'face']);
    a.stats.gambled = (a.stats.gambled || 0) + 1;
    if (result === choice) {
      a.balance += stake;
      a.stats.wins = (a.stats.wins || 0) + 1;
      persist();
      return 'Resultat: ' + result + '. Gagne ! +' + stake + ' pieces. Solde: ' + a.balance;
    }
    a.balance -= stake;
    persist();
    return 'Resultat: ' + result + '. Perdu ! -' + stake + ' pieces. Solde: ' + a.balance;
  });

  E('gamble-dice', 'Mise sur un chiffre du de (1-6, gain x6): +gamble-dice <mise|all> [chiffre]', ctx => {
    const a = acc(ctx.author.id);
    const stake = parseStake(ctx, a, 0);
    if (!Number.isInteger(stake) || stake <= 0) return miss('gamble-dice <mise> [chiffre 1-6]');
    if (stake > a.balance) return 'Tu n as pas assez de liquide (' + a.balance + ').';
    const guess = Number(ctx.args[1] || 6);
    if (!Number.isInteger(guess) || guess < 1 || guess > 6) return 'Chiffre entre 1 et 6 attendu.';
    const roll = rand(1, 6);
    a.stats.gambled = (a.stats.gambled || 0) + 1;
    if (roll === guess) {
      a.balance += stake * 5;
      a.stats.wins = (a.stats.wins || 0) + 1;
      persist();
      return 'De: ' + roll + '. Gagne ! +' + (stake * 5) + ' pieces. Solde: ' + a.balance;
    }
    a.balance -= stake;
    persist();
    return 'De: ' + roll + ' (choix: ' + guess + '). Perdu ! -' + stake + ' pieces. Solde: ' + a.balance;
  });

  E('gamble-slots', 'Machine a sous: +gamble-slots <mise|all>', ctx => {
    const a = acc(ctx.author.id);
    const stake = parseStake(ctx, a, 0);
    if (!Number.isInteger(stake) || stake <= 0) return miss('gamble-slots <mise|all>');
    if (stake > a.balance) return 'Tu n as pas assez de liquide (' + a.balance + ').';
    const symbols = ['cerise', 'citron', 'orange', 'raisin', 'cloche', 'diamant'];
    const a1 = pick(symbols), b1 = pick(symbols), c1 = pick(symbols);
    a.stats.gambled = (a.stats.gambled || 0) + 1;
    let mult = 0;
    if (a1 === b1 && b1 === c1) mult = a1 === 'diamant' ? 20 : 10;
    else if (a1 === b1 || b1 === c1 || a1 === c1) mult = 2;
    a.balance -= stake;
    if (mult > 0) {
      const win = stake * mult;
      a.balance += win;
      a.stats.wins = (a.stats.wins || 0) + 1;
      persist();
      return '[' + a1 + ' | ' + b1 + ' | ' + c1 + '] Gagne x' + mult + ' ! +' + win + ' pieces. Solde: ' + a.balance;
    }
    persist();
    return '[' + a1 + ' | ' + b1 + ' | ' + c1 + '] Perdu ! -' + stake + ' pieces. Solde: ' + a.balance;
  });

  E('roulette-bet', 'Roulette 0-36 (pair=noir, impair=rouge, 0=vert): +roulette-bet <rouge|noir|vert> <mise>', ctx => {
    const a = acc(ctx.author.id);
    const color = (ctx.args[0] || '').toLowerCase();
    if (!['rouge', 'noir', 'vert'].includes(color)) return miss('roulette-bet <rouge|noir|vert> <mise>');
    const stake = parseStake(ctx, a, 1);
    if (!Number.isInteger(stake) || stake <= 0) return miss('roulette-bet <couleur> <mise>');
    if (stake > a.balance) return 'Tu n as pas assez de liquide (' + a.balance + ').';
    const n = rand(0, 36);
    const result = n === 0 ? 'vert' : (n % 2 === 0 ? 'noir' : 'rouge');
    a.stats.gambled = (a.stats.gambled || 0) + 1;
    if (result === color) {
      const mult = color === 'vert' ? 14 : 2;
      const win = stake * mult;
      a.balance += win;
      a.stats.wins = (a.stats.wins || 0) + 1;
      persist();
      return 'Roulette: ' + n + ' (' + result + '). Gagne x' + mult + ' ! +' + win + ' pieces. Solde: ' + a.balance;
    }
    a.balance -= stake;
    persist();
    return 'Roulette: ' + n + ' (' + result + '). Perdu ! -' + stake + ' pieces. Solde: ' + a.balance;
  });

  E('lottery', 'Loterie: choisis un numero 0-36, gain x30: +lottery <numero> <mise>', ctx => {
    const a = acc(ctx.author.id);
    const number = Number(ctx.args[0]);
    if (!Number.isInteger(number) || number < 0 || number > 36) return miss('lottery <numero 0-36> <mise>');
    const stake = parseStake(ctx, a, 1);
    if (!Number.isInteger(stake) || stake <= 0) return miss('lottery <numero> <mise>');
    if (stake > a.balance) return 'Tu n as pas assez de liquide (' + a.balance + ').';
    const draw = rand(0, 36);
    a.stats.gambled = (a.stats.gambled || 0) + 1;
    if (draw === number) {
      const win = stake * 30;
      a.balance += win;
      a.stats.wins = (a.stats.wins || 0) + 1;
      persist();
      return 'Tirage: ' + draw + '. JACKPOT ! +' + win + ' pieces. Solde: ' + a.balance;
    }
    a.balance -= stake;
    persist();
    return 'Tirage: ' + draw + ' (ton numero: ' + number + '). Perdu ! -' + stake + ' pieces. Solde: ' + a.balance;
  });

  E('scratch', 'Carte a gratter a 100 pieces', ctx => {
    const a = acc(ctx.author.id);
    const cost = 100;
    if (a.balance < cost) return 'Il faut ' + cost + ' pieces pour gratter (solde: ' + a.balance + ').';
    const prizes = [0, 0, 0, 50, 100, 100, 200, 1000];
    const prize = pick(prizes);
    a.balance -= cost;
    a.balance += prize;
    persist();
    return prize > 0 ? 'Carte gagnante: +' + prize + ' pieces (cout ' + cost + '). Solde: ' + a.balance : 'Carte perdante (-' + cost + '). Solde: ' + a.balance;
  });

  function job(ctx, opts) {
    const a = acc(ctx.author.id);
    const cd = cooldown(a, opts.key, opts.cd);
    if (!cd.ok) return 'Ce travail est en recharge. Reviens dans ' + formatDuration(cd.remaining) + '.';
    const gain = rand(opts.min, opts.max);
    a.balance += gain;
    persist();
    return opts.verb + ' et gagne ' + gain + ' pieces. Solde: ' + a.balance;
  }

  E('mine', 'Mine des minerais (30 min de cooldown)', ctx => job(ctx, { key: 'lastMine', cd: 30 * 60000, verb: 'Tu mines ' + pick(['du charbon', 'du fer', 'de l argent', 'de l or', 'un diamant']), min: 20, max: 260 }));
  E('fish', 'Peche des poissons (20 min de cooldown)', ctx => job(ctx, { key: 'lastFish', cd: 20 * 60000, verb: 'Tu peches ' + pick(['une truite', 'un saumon', 'une carpe', 'un thon', 'une anguille']), min: 15, max: 180 }));
  E('hunt', 'Chasse (30 min de cooldown)', ctx => job(ctx, { key: 'lastHunt', cd: 30 * 60000, verb: 'Tu chasses ' + pick(['un lapin', 'un sanglier', 'un cerf', 'un canard', 'un renard']), min: 25, max: 220 }));
  E('chop', 'Coupe du bois (15 min de cooldown)', ctx => job(ctx, { key: 'lastChop', cd: 15 * 60000, verb: 'Tu coupes ' + pick(['du chene', 'du sapin', 'du bouleau', 'du hetre']), min: 10, max: 90 }));
  E('forage', 'Cueille des baies et champignons (10 min de cooldown)', ctx => job(ctx, { key: 'lastForage', cd: 10 * 60000, verb: 'Tu cueilles ' + pick(['des fraises', 'des myrtilles', 'des champignons', 'des mures', 'des noisettes']), min: 5, max: 70 }));
  E('farm', 'Recolte ta ferme (1h de cooldown)', ctx => job(ctx, { key: 'lastFarm', cd: 60 * 60000, verb: 'Tu recoltes ' + pick(['du ble', 'du mais', 'des tomates', 'des pommes de terre', 'des carottes']), min: 30, max: 140 }));

  E('collect', 'Affiche quels travaux sont disponibles maintenant', ctx => {
    const a = acc(ctx.author.id);
    const now = Date.now();
    const jobs = [
      ['work', 3600000], ['beg', 30000], ['crime', 2 * 3600000], ['mine', 30 * 60000], ['fish', 20 * 60000],
      ['hunt', 30 * 60000], ['chop', 15 * 60000], ['forage', 10 * 60000], ['farm', 60 * 60000],
    ];
    const lines = jobs.map(([name, ms]) => {
      const elapsed = now - (a['last' + name.charAt(0).toUpperCase() + name.slice(1)] || 0);
      return name + ': ' + (elapsed >= ms ? 'disponible' : 'dans ' + formatDuration(ms - elapsed));
    });
    return lines.join('\n');
  });

  E('cooldowns', 'Affiche tous tes temps de recharge', ctx => {
    const a = acc(ctx.author.id);
    const now = Date.now();
    const pairs = [['daily', 86400000], ['weekly', 7 * 86400000], ['work', 3600000], ['beg', 30000], ['crime', 7200000], ['rob', 3600000], ['interest', 86400000], ['mine', 1800000], ['fish', 1200000], ['hunt', 1800000], ['chop', 900000], ['forage', 600000], ['farm', 3600000]];
    const lines = pairs.filter(([k]) => a['last' + k.charAt(0).toUpperCase() + k.slice(1)]).map(([k, ms]) => {
      const left = ms - (now - a['last' + k.charAt(0).toUpperCase() + k.slice(1)]);
      return k + ': ' + (left > 0 ? formatDuration(left) : 'pret');
    });
    return lines.length ? lines.join('\n') : 'Aucun cooldown actif.';
  });

  E('leaderboard', 'Classement des joueurs les plus riches', async ctx => {
    const rows = Object.entries(store).map(([id, a]) => [id, total(acc(id))]).sort((x, y) => y[1] - x[1]).slice(0, 10);
    if (!rows.length) return 'Economie encore vide.';
    const lines = [];
    let rank = 1;
    for (const [id, sum] of rows) {
      let name = 'Utilisateur ' + id;
      try { const u = await ctx.client.users.fetch(id); name = u.username; } catch {}
      lines.push('#' + (rank++) + ' ' + name + ': ' + sum);
    }
    return 'Classement (top 10):\n' + lines.join('\n');
  });

  E('richest', 'Affiche le joueur le plus riche', async ctx => {
    const rows = Object.entries(store).map(([id, a]) => [id, total(acc(id))]).sort((x, y) => y[1] - x[1]);
    if (!rows.length) return 'Aucun joueur enregistre.';
    const [id, sum] = rows[0];
    let name = 'Utilisateur ' + id;
    try { const u = await ctx.client.users.fetch(id); name = u.username; } catch {}
    return 'Le plus riche: ' + name + ' avec ' + sum + ' pieces.';
  });

  E('profile', 'Affiche ton profil economique', ctx => {
    const a = acc(ctx.author.id);
    const invCount = Object.values(a.inventory).reduce((s, n) => s + n, 0);
    return {
      embed: {
        title: 'Profil economique de ' + ctx.author.username,
        color: 0x3498db,
        fields: [
          { name: 'Liquide', value: String(a.balance), inline: true },
          { name: 'Banque', value: String(a.bank), inline: true },
          { name: 'Total', value: String(total(a)), inline: true },
          { name: 'Objets', value: String(invCount), inline: true },
          { name: 'Travaux effectues', value: String(a.stats.worked || 0), inline: true },
          { name: 'Crimes', value: String(a.stats.crime || 0), inline: true },
          { name: 'Vols', value: String(a.stats.robbed || 0), inline: true },
          { name: 'Paris joues', value: String(a.stats.gambled || 0), inline: true },
          { name: 'Paris gagnes', value: String(a.stats.wins || 0), inline: true },
        ],
      },
    };
  });

  E('stats', 'Statistiques economiques detaillees', ctx => {
    const a = acc(ctx.author.id);
    const s = a.stats;
    const winRate = s.gambled ? Math.round((s.wins || 0) / s.gambled * 100) : 0;
    return 'Travaux: ' + (s.worked || 0) + ' | Crimes: ' + (s.crime || 0) + ' | Vols: ' + (s.robbed || 0) + ' | Paris: ' + (s.gambled || 0) + ' (taux de reussite ' + winRate + '%) | Total: ' + total(a);
  });

  E('shop', 'Liste les objets du magasin', () => {
    const lines = Object.entries(ITEMS).map(([id, it]) => id + ' - ' + it.name + ': ' + it.price + ' pieces (' + it.desc + ')');
    return 'Magasin:\n' + lines.join('\n') + '\nAchat: +buy <id> [quantite] | Revente: +sell <id> [quantite]';
  });

  E('item-info', 'Details sur un objet du magasin', ctx => {
    const id = (ctx.args[0] || '').toLowerCase();
    const it = ITEMS[id];
    if (!it) return 'Objet inconnu. Tape +shop pour la liste.';
    return it.name + ' (' + id + ')\nPrix: ' + it.price + '\nRevente: ' + Math.floor(it.price * 0.6) + '\nDescription: ' + it.desc;
  });

  E('buy', 'Achete un objet: +buy <id> [quantite]', ctx => {
    const id = (ctx.args[0] || '').toLowerCase();
    const it = ITEMS[id];
    if (!it) return 'Objet inconnu. Tape +shop pour la liste.';
    const qty = ctx.args[1] !== undefined ? Math.floor(Number(ctx.args[1])) : 1;
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000) return miss('buy <id> [quantite 1-1000]');
    const a = acc(ctx.author.id);
    const cost = it.price * qty;
    if (a.balance < cost) return 'Pas assez de liquide: il faut ' + cost + ' pieces (tu as ' + a.balance + ').';
    a.balance -= cost;
    a.inventory[id] = (a.inventory[id] || 0) + qty;
    persist();
    return 'Achat: ' + qty + ' x ' + it.name + ' pour ' + cost + ' pieces. Solde: ' + a.balance;
  });

  E('sell', 'Revend un objet: +sell <id> [quantite]', ctx => {
    const id = (ctx.args[0] || '').toLowerCase();
    const it = ITEMS[id];
    if (!it) return 'Objet inconnu. Tape +inventory pour tes objets.';
    const a = acc(ctx.author.id);
    const have = a.inventory[id] || 0;
    if (!have) return 'Tu n as aucun ' + it.name + '.';
    const qty = ctx.args[1] !== undefined ? Math.floor(Number(ctx.args[1])) : 1;
    if (!Number.isInteger(qty) || qty < 1) return miss('sell <id> [quantite]');
    if (qty > have) return 'Tu n as que ' + have + ' x ' + it.name + '.';
    const gain = Math.floor(it.price * 0.6) * qty;
    a.inventory[id] = have - qty;
    if (a.inventory[id] <= 0) delete a.inventory[id];
    a.balance += gain;
    persist();
    return 'Vendu ' + qty + ' x ' + it.name + ' pour ' + gain + ' pieces. Solde: ' + a.balance;
  });

  E('inventory', 'Affiche ton inventaire', ctx => {
    const a = acc(ctx.author.id);
    const entries = Object.entries(a.inventory).filter(([, n]) => n > 0);
    if (!entries.length) return 'Inventaire vide.';
    return entries.map(([id, n]) => (ITEMS[id] ? ITEMS[id].name : id) + ' x' + n).join(', ');
  });

  E('econ-reset', 'Reinitialise le compte economique d un membre (admin)', async ctx => {
    if (!ctx.member || !ctx.member.permissions || !ctx.member.permissions.has('Administrator')) return 'Permission Administrateur requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('econ-reset <membre>');
    store[target.id] = newAccount();
    persist();
    return 'Compte economique de ' + target.user.username + ' reinitialise.';
  }, { admin: true });

  E('econ-give', 'Donne de l argent a un membre (admin): +econ-give <membre> <montant>', async ctx => {
    if (!ctx.member || !ctx.member.permissions || !ctx.member.permissions.has('Administrator')) return 'Permission Administrateur requise.';
    const target = await resolveMember(ctx.message, ctx.args[0]);
    if (!target) return miss('econ-give <membre> <montant>');
    const amount = Math.floor(Number(ctx.args[1]));
    if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1e9) return miss('econ-give <membre> <montant>');
    const a = acc(target.id);
    a.balance = Math.max(0, a.balance + amount);
    persist();
    return (amount > 0 ? 'Donne ' : 'Retire ') + Math.abs(amount) + ' pieces a ' + target.user.username + '. Solde: ' + a.balance;
  }, { admin: true });
};

const { rand, pick, shuffle } = require('./_util');
const ui = require('./_ui');

const JOKES = [
  'Pourquoi les plongeurs plongent-ils toujours en arriere et jamais en avant ? Parce que sinon ils tombent dans le bateau.',
  'Que dit un informaticien quand il s est noye ? Il a clique sur Annuler.',
  'Pourquoi le livre de maths est-il triste ? Parce qu il avait trop de problemes.',
  'Qu est-ce qu un canard fait dans un magasin de musique ? Il fait coin-coin... mais en solde.',
  'Comment appelle-t-on un boomerang qui ne revient pas ? Un bout de bois.',
  'Pourquoi les elephants ont-ils de grandes oreilles ? Pour pouvoir se moucher partout.',
  'Un homme entre dans un bar et commande un verre d eau. Le barman sort un pistolet. L homme dit merci et part. Pourquoi ? Parce qu il avait le hoquet.',
  'Que fait une fraise sur un cheval ? Tagada tagada.',
  'Pourquoi les squelettes ne se battent-ils jamais ? Ils n ont pas les tripes.',
  'Qu est-ce qui est jaune et qui attend ? Jonathan.',
  'Pourquoi l ordinateur a-t-il froid ? Parce qu il a laisse ses fenetres ouvertes.',
  'Comment appelle-t-on un chat tout petit ? Un chaton. Et un chat tout petit qui est parti ? Un chaton parti.',
];

const PUNS = [
  'Je suis fan de toi... mais seulement quand tu es en marche.',
  'Les amis de mes amis sont mes amis. Les amis de mes ennemis sont mes ennemis. Les ennemis de mes ennemis sont mes amis. Et les ennemis de mes amis sont... des ennemis.',
  'J ai achete un paquet de chips. Il etait vide. J ai ete degu.',
  'Le temps, c est comme un rouleau de papier toilette : moins il en reste, plus ca va vite.',
  'Je voulais faire une blague sur les mots, mais je n ai pas trouve le mot juste.',
  'Une pizza se plaint a une autre : tu me trouves trop riche en fromage ? L autre repond : arretes, tu es trop fourbe.',
  'J ai un ami qui est accro au cafe. On lui a dit d arreter, il a dit : pas le choix, je suis un expresso addict.',
  'Pourquoi les etoiles ne vont-elles jamais en prison ? Parce qu elles ont un bon alibi.',
  'Je ne suis pas paresseux, je suis en mode economie d energie.',
  'Les chiffres ne mentent jamais, mais les statistiques... c est une autre histoire.',
];

const QUOTES = [
  'Le seul vrai voyage, c est de changer de regard. - Proust',
  'Rien ne se perd, rien ne se cree, tout se transforme. - Lavoisier',
  'La simplicite est la sophistication supreme. - Leonard de Vinci',
  'Le doute est le commencement de la sagesse. - Aristote',
  'Ce que nous pensons, nous le devenons. - Bouddha',
  'Un voyage de mille lieues commence toujours par un premier pas. - Lao Tseu',
  'L imagination est plus importante que le savoir. - Einstein',
  'Savoir qu on ne sait rien, c est le debut de la sagesse. - Socrate',
  'La connaissance s acquiert par l experience, tout le reste n est que de l information. - Einstein',
  'Le bonheur n est pas au bout du chemin, il est le chemin.',
];

const FACTS = [
  'Une journee sur Venus est plus longue qu une annee sur Venus.',
  'Les pieuvres ont trois coeurs et un sang bleu.',
  'Le miel ne se gater jamais, meme apres des milliers d annees.',
  'Les chats passent environ 70% de leur vie a dormir.',
  'Un eclair est environ cinq fois plus chaud que la surface du Soleil.',
  'Le corps humain contient environ 37 000 milliards de cellules.',
  'Les bananes sont legerement radioactives a cause du potassium-40.',
  'La Grande Muraille de Chine n est pas visible a l oeil nu depuis l espace.',
  'Les empreintes digitales des koalas sont presque identiques aux notres.',
  'Le son ne se propage pas dans le vide.',
  'La langue d un camaleon est plus longue que son corps.',
  'Les requins existent depuis plus longtemps que les arbres.',
];

const WYR = [
  'Savoir voler mais seulement a 1 metre du sol, ou etre invisible seulement quand tu chantes ?',
  'Avoir une teleportation illimitee mais toujours 3 heures en retard, ou lire dans les pensees mais seulement celles des animaux ?',
  'Manger que ton plat prefere pour le reste de ta vie, ou ne plus jamais pouvoir en manger ?',
  'Avoir le Wi-Fi parfait partout mais plus de batterie au bout de 2 heures, ou une batterie infinie mais internet a 2G ?',
  'Pouvoir parler toutes les langues du monde, ou jouer de tous les instruments parfaitement ?',
  'Vivre sans musique, ou vivre sans films et series ?',
  'Etre toujours 10 minutes en avance ou toujours 10 minutes en retard ?',
  'Avoir un bouton pour recharger ton compte, mais aussi un bouton qui double tes impots, ou aucun des deux ?',
];

const NHIE = [
  'J ai deja envoye un message au mauvais destinataire.',
  'J ai deja mange quelque chose tombe par terre.',
  'J ai deja fait semblant de ne pas voir quelqu un dans la rue.',
  'J ai deja chante a tue-tete sous la douche.',
  'J ai deja dormi plus de 16 heures d affilee.',
  'J ai deja menti sur mon age.',
  'J ai deja voyage sans rien preparer.',
  'J ai deja parlee toute seule a voix haute.',
  'J ai deja oublie le prenom d une personne en pleine conversation.',
  'J ai deja regarde une serie entiere en une nuit.',
];

const TRUTHS = [
  'Quel est ton pire souvenir d ecole ?',
  'Quelle est la derniere chose qui t a fait pleurer ?',
  'Quel est le mensonge le plus gros que tu aies raconte ?',
  'Quelle est ta plus grande peur irrationnelle ?',
  'Quelle est la chose la plus embarrassante de ton historique de recherche ?',
  'Qui dans ce serveur appelles-tu en cas de probleme ?',
  'Quel talent caches-tu ?',
  'Quel est ton pire regret ?',
  'Quelle habitude aimerais-tu perdre ?',
  'Quelle est la derniere personne a t avoir fait rire aux larmes ?',
  'Quel est le compliment le plus bizarre que tu aies recu ?',
  'Si tu pouvais effacer un souvenir, ce serait lequel ?',
];

const DARES = [
  'Envoie un message vocal en chantant le refrain de ta chanson preferee.',
  'Ecris une phrase en ne utilisant que la premiere lettre de chaque mot.',
  'Fais un compliment sincère a la troisieme personne du chat.',
  'Change ta photo de profil pendant 10 minutes.',
  'Envoie le dernier emoji que tu as utilise sans contexte.',
  'Imite un animal de ton choix en message vocal.',
  'Raconte une histoire en 3 phrases.',
  'Donne ton avis le plus impopulaire sur un film.',
  'Ecrit un mini poeme sur la personne au-dessus de toi dans le chat.',
  'Tape le plus rapidement possible une phrase de 20 mots sans faute.',
  'Fais semblant d etre un guide touristique pendant 5 messages.',
  'Envoie un message avec les yeux fermes.',
];

const COMPLIMENTS = [
  'T es genre de personne qui rend les mauvaises journees moins lourdes.',
  'Ton cerveau est dangereusement efficace.',
  'T as le genre d humour qui sauve une conversation.',
  'T es beaucoup plus fort que tu ne le penses.',
  'Ta presence change legerement une piece quand tu entres.',
  'T es quelqu un sur qui on peut compter.',
  'Ton style a quelque chose de tres reconnaissable.',
  'Tu es la preuve vivante que les bonnes personnes existent encore.',
  'T as une facon de dire les choses qui donne envie d ecouter.',
  'T es une des rares personnes qui savent vraiment ecouter.',
  'Ton energie est contagieuse et pas dans le mauvais sens.',
  'T es la personne que les autres sont contents de voir arriver.',
];

const ROASTS = [
  'T as tellement de charisme que meme ton ombre hesite a te suivre.',
  'T es le genre de personne qui dit je reviens dans 5 minutes et qui revient le lendemain.',
  'Ton sens de l orientation est une legende urbaine.',
  'T as la patience d une cocotte-minute.',
  'T es pas lent, t es juste en mode demonstration.',
  'Ton GPS a officiellement demande le divorce.',
  'T as deja reussi a te perdre dans un couloir.',
  'T es legerement moins fiable qu une alerte meteo.',
  'T as tellement de bons plans que tu en oublies tous les tiens.',
  'T es la raison pour laquelle les notices disent ne pas avaler.',
  'T as un humour qui ferait rire un caillou, mais le caillou est poli.',
  'T es la version beta d une personne plus sympa.',
];

const PICKUPLINES = [
  'Excuse-moi, je cherchais un mode d emploi, mais toi t es une evidence.',
  'Tu dois etre un aimant, parce que mon cote ironique t est attire.',
  'T as un plan pour ce soir ? Parce que j ai besoin de quelqu un avec qui rater mes projets.',
  'Je suis nul en geographie, tu peux me dire ou se trouve ton cote ?',
  'Si t etais un cafe, tu serais un decafeine sans sucre : simple mais efficace.',
  'T as perdu quelque chose ? Parce que ton originalite vient de passer par la.',
  'On peut pas tous etre parfaits, mais toi tu es pas loin.',
  'Ton plus grand defaut, c est que tu es pas dans mon salon.',
  'Tu ressembles bizarrement a mon prochain mauvais choix.',
  'Je te connais pas, mais je suis deja jaloux de tes amis.',
  'T es comme un bug : des que j ai commence a te regarder, je peux plus m arreter.',
  'Tu sais ce qui te va le mieux ? Me faire rire.',
];

const FORTUNES = [
  'Une opportunite inattendue frappera a ta porte cette semaine.',
  'Ton prochain cafe sera meilleur que le precedent.',
  'Tu vas retrouver quelque chose que tu croyais perdu.',
  'Une conversation importante t attend dans les prochains jours.',
  'Ton effort finira par payer, meme si c est plus tard que prevu.',
  'Quelqu un pense a toi en ce moment.',
  'Un petit changement dans ta routine va tout ameliorer.',
  'Le calme revient apres la tempete.',
  'Une bonne nouvelle arrive par un message inattendu.',
  'Tu as raison sur une chose que tout le monde critique.',
  'Ton prochain fou rire sera mémorable.',
  'Les choses prennent forme, meme si ca ne se voit pas encore.',
];

const WORDS = ['maison','soleil','nuage','riviere','montagne','foret','océan','phonème','sapin','fenetre','lumière','orage','jardin','chemin','pierre','voiture','fromage','musique','livre','stylo','chaise','tapis','vitesse','courage','silence','miroir','boussole','horloge','camion','fusee','planete','étoile','guitare','clavier','souris','bouteille','chocolat','cafe','train','avion','port','phare','craie','toile','ciseaux','parapluie','valise','bougie'];
const ADJ = ['sombre','lent','vif','rouge','doux','grand','petit','étrange','brillant','calme','rapide','triste',' joyeux','froid','chaud','simple','secret','double','mou','ferme'];
const RWORDS = ['pomme','nuage','tigre','lampe','sable','canard','robot','etoile','givre','brique','voile','renard','plume','tempete','miroir','galaxie','buisson','chalet','trampoline','fromage'];

function parseDice(expr) {
  const m = String(expr || '').toLowerCase().match(/^(\d{1,3})d(\d{1,7})([+-]\d{1,6})?$/);
  if (!m) return null;
  const count = Number(m[1]), sides = Number(m[2]);
  const bonus = m[3] ? Number(m[3]) : 0;
  if (count < 1 || count > 100 || sides < 2 || sides > 1000000) return null;
  return { count, sides, bonus };
}

function rollDice(expr) {
  const d = parseDice(expr);
  if (!d) return null;
  const rolls = Array.from({ length: d.count }, () => rand(1, d.sides));
  const total = rolls.reduce((a, b) => a + b, 0) + d.bonus;
  const bonusTxt = d.bonus ? (d.bonus > 0 ? ' + ' + d.bonus : ' - ' + Math.abs(d.bonus)) : '';
  return expr + ' -> [' + rolls.join(', ') + ']' + bonusTxt + ' = ' + total;
}

const EMOJIS = ['😀','😂','😎','🥳','😴','🤔','😇','🥵','😭','🤯','👀','🔥','✨','💀','🤡','👻','🐸','🐙','🦊','🐼','🍕','🍔','🍟','🌮','🍩','🍎','⚡','🌍','🌙','⭐'];
const TAROT = [
  ['Le Mat', 'nouveau depart, liberte, spontaneite'],
  ['Le Bateleur', 'initiative, talent, creation'],
  ['La Papesse', 'intuition, secret, sagesse interieure'],
  ['L Imperatrice', 'abondance, creativite, douceur'],
  ['L Empereur', 'structure, autorite, stabilite'],
  ['Le Pape', 'transmission, conseil, tradition'],
  ['Les Amoureux', 'choix, union, alignement'],
  ['Le Chariot', 'volonte, victoire, mouvement'],
  ['La Justice', 'equilibre, verite, consequence'],
  ['L Hermite', 'introspection, retrait, lumiere'],
  ['La Roue de Fortune', 'cycle, hasard, tournant'],
  ['La Force', 'maitrise, courage, patience'],
  ['Le Pendu', 'pause, nouveau regard, lacher prise'],
  ['La Mort', 'fin, transformation, renaissance'],
  ['La Temperance', 'harmonie, dosage, guerison'],
  ['Le Diable', 'desir, attachement, tentation'],
  ['La Tour', 'bouleversement, revelation, chute'],
  ['L Etoile', 'espoir, inspiration, renouveau'],
  ['La Lune', 'illusion, reves, incertitude'],
  ['Le Soleil', 'joie, reussite, clarte'],
  ['Le Jugement', 'bilan, eveil, appel'],
  ['Le Monde', 'accomplissement, plenitude, voyage'],
];
const ZODIAC = [
  ['belier', '21 mars - 19 avril'], ['taureau', '20 avril - 20 mai'], ['gemeaux', '21 mai - 20 juin'],
  ['cancer', '21 juin - 22 juillet'], ['lion', '23 juillet - 22 aout'], ['vierge', '23 aout - 22 septembre'],
  ['balance', '23 septembre - 22 octobre'], ['scorpion', '23 octobre - 21 novembre'], ['sagittaire', '22 novembre - 21 decembre'],
  ['capricorne', '22 decembre - 19 janvier'], ['verseau', '20 janvier - 18 fevrier'], ['poissons', '19 fevrier - 20 mars'],
];
const CHINESE = ['rat','buffalo','tigre','lapin','dragon','serpent','cheval','chevre','singe','coq','chien','cochon'];
const RPS = ['pierre','feuille','ciseaux'];
const RPSLS = ['pierre','feuille','ciseaux','lezard','spock'];
const BEATS = {
  pierre: ['ciseaux', 'lezard'], feuille: ['pierre', 'spock'], ciseaux: ['feuille', 'lezard'],
  lezard: ['spock', 'feuille'], spock: ['ciseaux', 'pierre'],
};
const SUITS = ['Pique','Coeur','Carreau','Trefle'];
const RANKS = ['2','3','4','5','6','7','8','9','10','Valet','Dame','Roi','As'];

function hashText(s) {
  let h = 0;
  for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}

module.exports = (api) => {
  const F = (name, desc, fn) => api.add(name, 'fun', desc, fn);
  const miss = (u) => 'Utilisation: +' + u;

  F('8ball', 'Reponse magique de la boule 8', ctx => {
    const answers = ['Oui, absolument.','C est certain.','Sans aucun doute.','Les signes pointent vers oui.','Probablement.','Ca semble bien parti.','Reponds plus tard.','Je ne peux pas predire maintenant.','Concentre-toi et redemande.','Ne compte pas dessus.','Ma reponse est non.','Mes sources disent non.'];
    return 'Question: ' + (ctx.argString || '(aucune)') + '\nReponse: ' + pick(answers);
  });
  F('coinflip', 'Lance une piece (pile ou face)', () => pick(['Pile', 'Face']));
  F('dice', 'Lance un de classique a 6 faces', () => 'Resultat: ' + rand(1, 6));
  F('d4', 'Lance un de a 4 faces', () => 'Resultat: ' + rand(1, 4));
  F('d6', 'Lance un de a 6 faces', () => 'Resultat: ' + rand(1, 6));
  F('d8', 'Lance un de a 8 faces', () => 'Resultat: ' + rand(1, 8));
  F('d10', 'Lance un de a 10 faces', () => 'Resultat: ' + rand(1, 10));
  F('d12', 'Lance un de a 12 faces', () => 'Resultat: ' + rand(1, 12));
  F('d20', 'Lance un de a 20 faces', () => 'Resultat: ' + rand(1, 20));
  F('d100', 'Lance un de a 100 faces', () => 'Resultat: ' + rand(1, 100));
  F('d3', 'Lance un de a 3 faces', () => 'Resultat: ' + rand(1, 3));
  F('d1000', 'Lance un de a 1000 faces', () => 'Resultat: ' + rand(1, 1000));
  F('roll', 'Lance des des au format XdY+Z (ex: 2d20+3)', ctx => {
    if (!ctx.args[0]) return miss('roll <XdY[+Z]>');
    return rollDice(ctx.args[0]) || 'Format invalide. Exemple: 2d20+3 (1-100 des, 2-1000000 faces).';
  });
  F('roll-2d6', 'Lance 2 des a 6 faces', () => rollDice('2d6'));
  F('roll-3d6', 'Lance 3 des a 6 faces', () => rollDice('3d6'));
  F('roll-4d6', 'Lance 4 des a 6 faces', () => rollDice('4d6'));
  F('roll-5d6', 'Lance 5 des a 6 faces', () => rollDice('5d6'));
  F('roll-6d6', 'Lance 6 des a 6 faces', () => rollDice('6d6'));
  F('roll-2d20', 'Lance 2 des a 20 faces', () => rollDice('2d20'));
  F('flip3', 'Lance 3 pieces', () => Array.from({ length: 3 }, () => pick(['Pile', 'Face'])).join(', '));
  F('flip5', 'Lance 5 pieces', () => Array.from({ length: 5 }, () => pick(['Pile', 'Face'])).join(', '));
  F('rps', 'Pierre-feuille-ciseaux contre le bot', ctx => {
    const choice = (ctx.args[0] || '').toLowerCase();
    const map = { rock: 'pierre', paper: 'feuille', scissors: 'ciseaux', caillou: 'pierre' };
    const me = map[choice] || choice;
    if (!RPS.includes(me)) return miss('rps <pierre|feuille|ciseaux>');
    const bot = pick(RPS);
    if (me === bot) return 'Egalite ! Les deux ont choisi ' + me + '.';
    if (BEATS[me].slice(0, 2).includes(bot)) return 'Tu gagnes ! ' + me + ' bat ' + bot + '.';
    return 'Tu perds ! ' + bot + ' bat ' + me + '.';
  });
  F('rpsls', 'Pierre-feuille-ciseaux-lezard-spock', ctx => {
    const choice = (ctx.args[0] || '').toLowerCase().replace('é', 'e');
    if (!RPSLS.includes(choice)) return miss('rpsls <pierre|feuille|ciseaux|lezard|spock>');
    const bot = pick(RPSLS);
    if (choice === bot) return 'Egalite ! Les deux ont choisi ' + choice + '.';
    if (BEATS[choice].includes(bot)) return 'Tu gagnes ! ' + choice + ' bat ' + bot + '.';
    return 'Tu perds ! ' + bot + ' bat ' + choice + '.';
  });
  F('choose', 'Choisit une option au hasard parmi celles donnees', ctx => {
    if (!ctx.args.length) return miss('choose <option1> <option2> ...');
    return 'Je choisis: ' + pick(ctx.args);
  });
  F('random-item', 'Choisit un element au hasard dans une liste', ctx => {
    if (!ctx.args.length) return miss('random-item <a> <b> ...');
    return pick(ctx.args);
  });
  F('shuffle', 'Melange une liste d elements', ctx => {
    if (!ctx.args.length) return miss('shuffle <a> <b> ...');
    return shuffle(ctx.args).join(' ');
  });
  F('random-number', 'Nombre aleatoire entre 0 et 100', () => String(rand(0, 100)));
  F('random-letter', 'Lettre aleatoire de l alphabet', () => pick('abcdefghijklmnopqrstuvwxyz'.split('')));
  F('random-word', 'Mot francais aleatoire', () => pick(WORDS));
  F('random-emoji', 'Emoji aleatoire', () => pick(EMOJIS));
  F('joke', 'Raconte une blague', () => pick(JOKES));
  F('pun', 'Raconte un jeu de mots', () => pick(PUNS));
  F('quote', 'Citation inspirante aleatoire', () => pick(QUOTES));
  F('fact', 'Fait aleatoire', () => pick(FACTS));
  F('wouldyourather', 'Question tu preferes', () => pick(WYR));
  F('neverhaveiever', 'Affirmation jamais je n ai...', () => pick(NHIE));
  F('truth', 'Question verite', () => pick(TRUTHS));
  F('dare', 'Defi action ou verite', () => pick(DARES));
  F('compliment', 'Compliment aleatoire pour la personne mentionnee ou l auteur', ctx => {
    const target = ctx.message.mentions && ctx.message.mentions.users.first();
    const name = target ? target.username : ctx.author.username;
    return name + ': ' + pick(COMPLIMENTS);
  });
  F('roast', 'Roast leger pour la personne mentionnee ou l auteur', ctx => {
    const target = ctx.message.mentions && ctx.message.mentions.users.first();
    const name = target ? target.username : ctx.author.username;
    return name + ': ' + pick(ROASTS);
  });
  F('ship', 'Calcule l affinite entre deux personnes', ctx => {
    if (ctx.args.length < 2) return miss('ship <nom1> <nom2>');
    const [a, b] = ctx.args;
    const pct = hashText(a.toLowerCase() + '|' + b.toLowerCase()) % 101;
    const bar = '#'.repeat(Math.round(pct / 5)).padEnd(20, '.');
    return a + ' + ' + b + ' = ' + pct + '%\n[' + bar + ']';
  });
  F('rate', 'Note un sujet sur 10 (deterministe)', ctx => {
    if (!ctx.argString) return miss('rate <sujet>');
    const n = hashText(ctx.argString.toLowerCase()) % 11;
    return ctx.argString + ': ' + n + '/10';
  });
  F('pickupline', 'Phrase de drague aleatoire', () => pick(PICKUPLINES));
  F('fortune', 'Ligne de fortune aleatoire', () => pick(FORTUNES));
  F('horoscope', 'Horoscope du jour pour un signe (ou aleatoire)', ctx => {
    const sign = (ctx.args[0] || '').toLowerCase();
    const preds = ['journee ideale pour commencer quelque chose.', 'evite de repondre trop vite aux messages.', 'une bonne surprise arrive par un proche.', 'fais le premier pas, ca va payer.', 'range ton bureau, ton esprit suivra.', 'un petit risque controle te reussira.', 'ecoute ton instinct avant les avis des autres.', 'prends du temps pour toi, c est necessaire.', 'une vieille idee merite une seconde chance.', 'dis ce que tu penses, quelqu un a besoin de l entendre.'];
    if (!sign) {
      const [s] = pick(ZODIAC);
      return s.charAt(0).toUpperCase() + s.slice(1) + ': ' + pick(preds);
    }
    const found = ZODIAC.find(([s]) => s === sign || s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') === sign);
    if (!found) return 'Signe inconnu. Exemples: belier, taureau, gemeaux, cancer, lion, vierge, balance, scorpion, sagittaire, capricorne, verseau, poissons.';
    return found[0].charAt(0).toUpperCase() + found[0].slice(1) + ' (' + found[1] + '): ' + pick(preds);
  });
  F('lucky-number', 'Numero porte-bonheur entre 1 et 999', () => String(rand(1, 999)));
  F('random-color', 'Couleur aleatoire en hex', () => '#' + rand(0, 0xFFFFFF).toString(16).padStart(6, '0').toUpperCase());
  F('random-rgb', 'Couleur RGB aleatoire', () => 'rgb(' + rand(0, 255) + ', ' + rand(0, 255) + ', ' + rand(0, 255) + ')');
  F('random-hex', 'Code hexadecimal aleatoire a 6 chiffres', () => '#' + rand(0, 0xFFFFFF).toString(16).padStart(6, '0').toUpperCase());
  F('random-pastel', 'Couleur pastel aleatoire en hex', () => {
    const c = () => rand(150, 235).toString(16).padStart(2, '0');
    return '#' + c() + c() + c();
  });
  F('random-dark', 'Couleur sombre aleatoire en hex', () => {
    const c = () => rand(0, 90).toString(16).padStart(2, '0');
    return '#' + c() + c() + c();
  });
  F('random-light', 'Couleur claire aleatoire en hex', () => {
    const c = () => rand(180, 255).toString(16).padStart(2, '0');
    return '#' + c() + c() + c();
  });
  F('password', 'Genere un mot de passe aleatoire (16 caracteres)', ctx => {
    const len = ctx.args[0] ? Number(ctx.args[0]) : 16;
    if (!Number.isInteger(len) || len < 4 || len > 128) return miss('password [longueur 4-128]');
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+';
    const crypto = require('crypto');
    let out = '';
    for (let i = 0; i < len; i++) out += chars[crypto.randomInt(chars.length)];
    return out;
  });
  F('uuid', 'Genere un UUID v4', () => require('crypto').randomUUID());
  F('poll', 'Cree un sondage interactif Oui/Non', async ctx => {
    if (!ctx.argString) return miss('poll <question>');
    return ui.createPoll(ctx, ctx.argString.slice(0, 200), 'poll');
  });
  F('quickpoll', 'Cree un mini sondage interactif Vrai/Faux', async ctx => {
    if (!ctx.argString) return miss('quickpoll <question>');
    return ui.createPoll(ctx, ctx.argString.slice(0, 200), 'quick');
  });
  F('slot', 'Machine a sous textuelle', () => {
    const symbols = ['cerise', 'citron', 'orange', 'raisin', 'cloche', 'diamant'];
    const a = pick(symbols), b = pick(symbols), c = pick(symbols);
    const win = a === b && b === c ? 'JACKPOT !' : (a === b || b === c || a === c) ? 'Paire ! Presque.' : 'Perdu.';
    return '[' + a + ' | ' + b + ' | ' + c + '] ' + win;
  });
  F('roulette', 'Roulette russe textuelle (sur 6 chambres)', () => rand(1, 6) === 1 ? 'PAN ! Une balle a blanc. T as perdu.' : 'Clic. Chambre vide. Tu survis.');
  F('random-bool', 'Retourne vrai ou faux au hasard', () => pick(['true', 'false']));
  F('random-direction', 'Direction aleatoire', () => pick(['nord', 'sud', 'est', 'ouest', 'nord-est', 'nord-ouest', 'sud-est', 'sud-ouest']));
  F('random-card', 'Tire une carte aleatoire', () => pick(RANKS) + ' de ' + pick(SUITS));
  F('random-rank', 'Rang de carte aleatoire', () => pick(RANKS));
  F('draw-card', 'Tire 5 cartes aleatoires (sans remise approximative)', () => {
    const deck = [];
    for (const s of SUITS) for (const r of RANKS) deck.push(r + ' de ' + s);
    return shuffle(deck).slice(0, 5).join(', ');
  });
  F('tarot', 'Tire une carte de tarot avec sa signification', () => {
    const [name, meaning] = pick(TAROT);
    return name + ' - ' + meaning;
  });
  F('zodiac', 'Affiche les dates d un signe du zodiaque', ctx => {
    const sign = (ctx.args[0] || '').toLowerCase();
    if (!sign) return ZODIAC.map(([s, d]) => s + ': ' + d).join('\n');
    const found = ZODIAC.find(([s]) => s === sign);
    return found ? found[0] + ': ' + found[1] : 'Signe inconnu.';
  });
  F('chinese-zodiac', 'Animal de l annee de naissance (zodiaque chinois)', ctx => {
    const year = Number(ctx.args[0]);
    if (!Number.isInteger(year) || year < 1900 || year > 2100) return miss('chinese-zodiac <annee 1900-2100>');
    return 'Annee ' + year + ': ' + CHINESE[((year - 1900) % 12 + 12) % 12];
  });
  F('team-split', 'Separe une liste en 2 equipes', ctx => {
    if (ctx.args.length < 2) return miss('team-split <a> <b> ...');
    const shuffled = shuffle(ctx.args);
    const mid = Math.ceil(shuffled.length / 2);
    return 'Equipe A: ' + shuffled.slice(0, mid).join(', ') + '\nEquipe B: ' + shuffled.slice(mid).join(', ');
  });
  F('team-split3', 'Separe une liste en 3 equipes', ctx => {
    if (ctx.args.length < 3) return miss('team-split3 <a> <b> <c> ...');
    const teams = [[], [], []];
    shuffle(ctx.args).forEach((x, i) => teams[i % 3].push(x));
    return teams.map((t, i) => 'Equipe ' + (i + 1) + ': ' + t.join(', ')).join('\n');
  });
  F('team-split4', 'Separe une liste en 4 equipes', ctx => {
    if (ctx.args.length < 4) return miss('team-split4 <a> <b> <c> <d> ...');
    const teams = [[], [], [], []];
    shuffle(ctx.args).forEach((x, i) => teams[i % 4].push(x));
    return teams.map((t, i) => 'Equipe ' + (i + 1) + ': ' + t.join(', ')).join('\n');
  });
  F('random-winner', 'Choisit un gagnant au hasard dans une liste', ctx => {
    if (!ctx.args.length) return miss('random-winner <a> <b> ...');
    return 'Gagnant: ' + pick(ctx.args);
  });
  F('random-index', 'Index aleatoire entre 0 et N', ctx => {
    const n = Number(ctx.args[0]);
    if (!Number.isFinite(n) || n < 0 || n > 1e9) return miss('random-index <max>');
    return String(rand(0, Math.floor(n)));
  });
  F('random-date', 'Date aleatoire entre 1970 et 2030', () => {
    const t = rand(Date.UTC(1970, 0, 1), Date.UTC(2030, 11, 31));
    return new Date(t).toISOString().slice(0, 10);
  });
  F('random-time', 'Heure aleatoire de la journee', () => String(rand(0, 23)).padStart(2, '0') + ':' + String(rand(0, 59)).padStart(2, '0'));
  F('random-year', 'Annee aleatoire entre 1900 et 2100', () => String(rand(1900, 2100)));
  F('random-weekday', 'Jour de la semaine aleatoire', () => pick(['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']));
  F('random-month', 'Mois aleatoire', () => pick(['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']));
  F('shipname', 'Fusionne deux prenoms en un seul', ctx => {
    if (ctx.args.length < 2) return miss('shipname <nom1> <nom2>');
    const a = ctx.args[0], b = ctx.args[1];
    const name = a.slice(0, Math.max(1, Math.ceil(a.length / 2))) + b.slice(Math.floor(b.length / 2));
    return name.charAt(0).toUpperCase() + name.slice(1);
  });
  F('nickname', 'Genere un surnom aleatoire', ctx => {
    const base = ctx.args[0] || ctx.author.username;
    return pick(['Le Grand', 'Le Furtif', 'Le Serein', 'Le Tendu', 'Le Malin', 'Le Rapide', 'Le Brave', 'Le Discret']) + ' ' + base;
  });
  F('random-multiple', 'Multiple aleatoire de N entre 1 et 10', ctx => {
    const n = Number(ctx.args[0]);
    if (!Number.isFinite(n) || n === 0) return miss('random-multiple <n>');
    return String(n * rand(1, 10));
  });
  F('random-ascii', 'Caractere ASCII imprimable aleatoire', () => String.fromCharCode(rand(33, 126)));
  F('palette', 'Genere une palette de 5 couleurs hex', () => Array.from({ length: 5 }, () => '#' + rand(0, 0xFFFFFF).toString(16).padStart(6, '0').toUpperCase()).join(' '));
  F('gradient', 'Genere un degrade de deux couleurs hex', () => '#' + rand(0, 0xFFFFFF).toString(16).padStart(6, '0').toUpperCase() + ' -> #' + rand(0, 0xFFFFFF).toString(16).padStart(6, '0').toUpperCase());
  F('random-username', 'Genere un pseudo aleatoire', () => pick(ADJ).trim() + pick(RWORDS) + rand(1, 999));
  F('random-sentence', 'Genere une phrase absurde aleatoire', () => {
    const subj = pick(['Le chat', 'La machine', 'Mon voisin', 'Le vent', 'Un pigeon', 'La lune', 'Ton cafe', 'Le robot']);
    const verb = pick(['regarde', 'evite', 'mange', 'ecoute', 'fabrique', 'cherche', 'oublie', 'recycle']);
    const obj = pick(['un nuage', 'la verite', 'un clavier', 'des chaussettes', 'le futur', 'une patate', 'son ombre', 'un plan secret']);
    return subj + ' ' + verb + ' ' + obj + '.';
  });
  F('haiku', 'Genere un haiku aleatoire', () => {
    const l1 = ['Le vent dans les pins', 'Un chat sur le toit', 'La pluie sur la vitre', 'Le train dans la nuit', 'Un vieux pont de bois'];
    const l2 = ['murmure un secret doux', 'observe le ciel qui tremble', 'efface les pas du jour', 'emporte nos mots trop lourds', 'compte les heures qui passent'];
    const l3 = ['le soir tombe.', 'tout est calme.', 'rien ne presse.', 'demain attend.', 'la lumiere reste.'];
    return pick(l1) + '\n' + pick(l2) + '\n' + pick(l3);
  });
};

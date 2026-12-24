const ROMAN = [
  [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
  [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
];
const ROMAN_VALUES = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };

function toRoman(n) {
  if (!Number.isInteger(n) || n < 1 || n > 3999) return null;
  let out = '';
  for (const [v, sym] of ROMAN) while (n >= v) { out += sym; n -= v; }
  return out;
}

function fromRoman(s) {
  const up = s.toUpperCase();
  if (!/^[IVXLCDM]+$/.test(up)) return null;
  let total = 0;
  for (let i = 0; i < up.length; i++) {
    const cur = ROMAN_VALUES[up[i]];
    const next = ROMAN_VALUES[up[i + 1]] || 0;
    total += cur < next ? -cur : cur;
  }
  if (total < 1 || total > 3999) return null;
  return toRoman(total) === up ? total : null;
}

function isPrime(n) {
  if (!Number.isInteger(n) || n < 2) return false;
  if (n < 4) return true;
  if (n % 2 === 0 || n % 3 === 0) return false;
  for (let i = 5; i * i <= n; i += 6) if (n % i === 0 || n % (i + 2) === 0) return false;
  return true;
}

function primeFactors(n) {
  if (!Number.isInteger(n) || n < 2) return null;
  const out = [];
  let x = n;
  for (let d = 2; d * d <= x; d++) while (x % d === 0) { out.push(d); x /= d; }
  if (x > 1) out.push(x);
  return out;
}

function gcd(a, b) {
  a = Math.abs(a); b = Math.abs(b);
  while (b) { [a, b] = [b, a % b]; }
  return a;
}

function fmt(n) {
  if (!Number.isFinite(n)) return 'Resultat invalide.';
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toPrecision(12)));
}

module.exports = (api) => {
  const M = (name, desc, fn) => api.add(name, 'math', desc, fn);
  const miss = (usage) => 'Utilisation: +' + usage;
  const num = (v) => {
    if (v === undefined) return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };
  const two = (ctx, usage, cb) => {
    const a = num(ctx.args[0]); const b = num(ctx.args[1]);
    if (a === null || b === null) return miss(usage);
    return cb(a, b);
  };
  const one = (ctx, usage, cb) => {
    const a = num(ctx.args[0]);
    if (a === null) return miss(usage);
    return cb(a);
  };
  const intOrErr = (v, usage) => {
    const n = num(v);
    if (n === null || !Number.isInteger(n)) return { err: miss(usage) };
    return { n };
  };

  M('add', 'Additionne deux nombres', ctx => two(ctx, 'add <a> <b>', (a, b) => fmt(a + b)));
  M('sub', 'Soustrait deux nombres', ctx => two(ctx, 'sub <a> <b>', (a, b) => fmt(a - b)));
  M('mul', 'Multiplie deux nombres', ctx => two(ctx, 'mul <a> <b>', (a, b) => fmt(a * b)));
  M('div', 'Divise deux nombres', ctx => two(ctx, 'div <a> <b>', (a, b) => b === 0 ? 'Division par zero impossible.' : fmt(a / b)));
  M('mod', 'Donne le reste de la division', ctx => two(ctx, 'mod <a> <b>', (a, b) => b === 0 ? 'Modulo zero impossible.' : fmt(a % b)));
  M('pow', 'Eleve un nombre a une puissance', ctx => two(ctx, 'pow <base> <exposant>', (a, b) => fmt(Math.pow(a, b))));
  M('sqrt', 'Racine carree', ctx => one(ctx, 'sqrt <n>', a => a < 0 ? 'Pas de racine reelle negative.' : fmt(Math.sqrt(a))));
  M('cbrt', 'Racine cubique', ctx => one(ctx, 'cbrt <n>', a => fmt(Math.cbrt(a))));
  M('abs', 'Valeur absolue', ctx => one(ctx, 'abs <n>', a => fmt(Math.abs(a))));
  M('floor', 'Arrondit a l entier inferieur', ctx => one(ctx, 'floor <n>', a => fmt(Math.floor(a))));
  M('ceil', 'Arrondit a l entier superieur', ctx => one(ctx, 'ceil <n>', a => fmt(Math.ceil(a))));
  M('round', 'Arrondit a l entier le plus proche', ctx => one(ctx, 'round <n>', a => fmt(Math.round(a))));
  M('trunc', 'Tronque la partie decimale', ctx => one(ctx, 'trunc <n>', a => fmt(Math.trunc(a))));
  M('sign', 'Signe d un nombre (-1, 0, 1)', ctx => one(ctx, 'sign <n>', a => String(Math.sign(a))));
  M('min', 'Plus petit de deux nombres', ctx => two(ctx, 'min <a> <b>', (a, b) => fmt(Math.min(a, b))));
  M('max', 'Plus grand de deux nombres', ctx => two(ctx, 'max <a> <b>', (a, b) => fmt(Math.max(a, b))));
  M('avg', 'Moyenne des nombres fournis', ctx => {
    const nums = ctx.args.map(num);
    if (!nums.length || nums.some(n => n === null)) return miss('avg <n1> <n2> ...');
    return fmt(nums.reduce((a, b) => a + b, 0) / nums.length);
  });
  M('median', 'Mediane des nombres fournis', ctx => {
    const nums = ctx.args.map(num);
    if (!nums.length || nums.some(n => n === null)) return miss('median <n1> <n2> ...');
    const sorted = nums.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return fmt(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
  });
  M('sum', 'Somme des nombres fournis', ctx => {
    const nums = ctx.args.map(num);
    if (!nums.length || nums.some(n => n === null)) return miss('sum <n1> <n2> ...');
    return fmt(nums.reduce((a, b) => a + b, 0));
  });
  M('product', 'Produit des nombres fournis', ctx => {
    const nums = ctx.args.map(num);
    if (!nums.length || nums.some(n => n === null)) return miss('product <n1> <n2> ...');
    return fmt(nums.reduce((a, b) => a * b, 1));
  });
  M('gcd', 'Plus grand commun diviseur', ctx => two(ctx, 'gcd <a> <b>', (a, b) => {
    if (!Number.isInteger(a) || !Number.isInteger(b)) return 'Entiers attendus.';
    return fmt(gcd(a, b));
  }));
  M('lcm', 'Plus petit commun multiple', ctx => two(ctx, 'lcm <a> <b>', (a, b) => {
    if (!Number.isInteger(a) || !Number.isInteger(b)) return 'Entiers attendus.';
    if (a === 0 || b === 0) return '0';
    return fmt(Math.abs(a * b) / gcd(a, b));
  }));
  M('factorial', 'Factorielle d un entier (0-170)', ctx => one(ctx, 'factorial <n>', a => {
    if (!Number.isInteger(a) || a < 0 || a > 170) return 'Entier entre 0 et 170 attendu.';
    let r = 1n;
    for (let i = 2n; i <= BigInt(a); i++) r *= i;
    return r.toString();
  }));
  M('fib', 'N-ieme nombre de Fibonacci (0-1476)', ctx => one(ctx, 'fib <n>', a => {
    if (!Number.isInteger(a) || a < 0 || a > 1476) return 'Entier entre 0 et 1476 attendu.';
    let x = 0n, y = 1n;
    for (let i = 0; i < a; i++) [x, y] = [y, x + y];
    return x.toString();
  }));
  M('isprime', 'Verifie si un nombre est premier', ctx => one(ctx, 'isprime <n>', a => isPrime(a) ? 'Oui, ' + a + ' est premier.' : 'Non, ' + a + ' n est pas premier.'));
  M('nextprime', 'Plus petit nombre premier superieur ou egal', ctx => one(ctx, 'nextprime <n>', a => {
    let n = Math.max(2, Math.ceil(a));
    if (n > 1e9) return 'Nombre trop grand.';
    while (!isPrime(n)) n++;
    return String(n);
  }));
  M('primefactors', 'Decomposition en facteurs premiers', ctx => one(ctx, 'primefactors <n>', a => {
    const f = primeFactors(a);
    return f ? f.join(' x ') : 'Entier >= 2 attendu.';
  }));
  M('iseven', 'Verifie si un nombre est pair', ctx => one(ctx, 'iseven <n>', a => Number.isInteger(a) ? (a % 2 === 0 ? 'Oui, pair.' : 'Non, impair.') : 'Entier attendu.'));
  M('isodd', 'Verifie si un nombre est impair', ctx => one(ctx, 'isodd <n>', a => Number.isInteger(a) ? (a % 2 !== 0 ? 'Oui, impair.' : 'Non, pair.') : 'Entier attendu.'));
  M('hypot', 'Hypotenuse de deux cotes', ctx => two(ctx, 'hypot <a> <b>', (a, b) => fmt(Math.hypot(a, b))));
  M('log', 'Logarithme naturel', ctx => one(ctx, 'log <n>', a => a <= 0 ? 'Domaine: n > 0.' : fmt(Math.log(a))));
  M('log10', 'Logarithme base 10', ctx => one(ctx, 'log10 <n>', a => a <= 0 ? 'Domaine: n > 0.' : fmt(Math.log10(a))));
  M('exp', 'Exponentielle e^x', ctx => one(ctx, 'exp <n>', a => fmt(Math.exp(a))));
  M('sin', 'Sinus (radians)', ctx => one(ctx, 'sin <n>', a => fmt(Math.sin(a))));
  M('cos', 'Cosinus (radians)', ctx => one(ctx, 'cos <n>', a => fmt(Math.cos(a))));
  M('tan', 'Tangente (radians)', ctx => one(ctx, 'tan <n>', a => fmt(Math.tan(a))));
  M('asin', 'Arc sinus (radians)', ctx => one(ctx, 'asin <n>', a => a < -1 || a > 1 ? 'Domaine: [-1, 1].' : fmt(Math.asin(a))));
  M('acos', 'Arc cosinus (radians)', ctx => one(ctx, 'acos <n>', a => a < -1 || a > 1 ? 'Domaine: [-1, 1].' : fmt(Math.acos(a))));
  M('atan', 'Arc tangente (radians)', ctx => one(ctx, 'atan <n>', a => fmt(Math.atan(a))));
  M('deg2rad', 'Degres vers radians', ctx => one(ctx, 'deg2rad <degres>', a => fmt(a * Math.PI / 180)));
  M('rad2deg', 'Radians vers degres', ctx => one(ctx, 'rad2deg <radians>', a => fmt(a * 180 / Math.PI)));
  M('pi', 'Valeur de PI', () => String(Math.PI));
  M('e', 'Valeur de e', () => String(Math.E));
  M('phi', 'Nombre d or', () => String((1 + Math.sqrt(5)) / 2));
  M('random-int', 'Entier aleatoire entre min et max inclus', ctx => two(ctx, 'random-int <min> <max>', (a, b) => {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a > b) return 'Entiers attendus avec min <= max.';
    if (b - a > 1e12) return 'Intervalle trop grand.';
    return String(Math.floor(Math.random() * (b - a + 1)) + a);
  }));
  M('random-float', 'Flottant aleatoire entre min et max', ctx => two(ctx, 'random-float <min> <max>', (a, b) => {
    if (a > b) return 'min doit etre <= max.';
    return fmt(Math.random() * (b - a) + a);
  }));
  M('percent-of', 'Calcule p% de n', ctx => two(ctx, 'percent-of <pourcentage> <n>', (p, n) => fmt(n * p / 100)));
  M('percent-change', 'Variation en pourcentage entre deux valeurs', ctx => two(ctx, 'percent-change <ancien> <nouveau>', (a, b) => a === 0 ? 'Ancienne valeur nulle.' : fmt((b - a) / Math.abs(a) * 100) + ' %'));
  M('increase', 'Augmente un nombre d un pourcentage', ctx => two(ctx, 'increase <n> <pourcentage>', (n, p) => fmt(n * (1 + p / 100))));
  M('decrease', 'Diminue un nombre d un pourcentage', ctx => two(ctx, 'decrease <n> <pourcentage>', (n, p) => fmt(n * (1 - p / 100))));
  M('tip', 'Calcule le pourboire et le total', ctx => {
    const a = num(ctx.args[0]); const b = num(ctx.args[1]);
    if (a === null || b === null) return miss('tip <montant> <pourcentage>');
    return 'Pourboire: ' + fmt(a * b / 100) + ' | Total: ' + fmt(a * (1 + b / 100));
  });
  M('split-bill', 'Partage une addition entre plusieurs personnes', ctx => {
    const a = num(ctx.args[0]); const people = num(ctx.args[1]);
    if (a === null || people === null || people <= 0) return miss('split-bill <montant> <personnes>');
    const pct = ctx.args[2] !== undefined ? num(ctx.args[2]) : 0;
    if (pct === null) return miss('split-bill <montant> <personnes> [pourcentage]');
    const total = a * (1 + pct / 100);
    return 'Total avec pourboire: ' + fmt(total) + ' | Par personne: ' + fmt(total / people);
  });
  M('discount', 'Calcule un prix apres remise', ctx => two(ctx, 'discount <prix> <pourcentage>', (p, r) => 'Prix final: ' + fmt(p * (1 - r / 100)) + ' | Economie: ' + fmt(p * r / 100)));
  M('tax', 'Calcule un prix avec taxe', ctx => two(ctx, 'tax <prix> <pourcentage>', (p, r) => 'Prix TTC: ' + fmt(p * (1 + r / 100)) + ' | Taxe: ' + fmt(p * r / 100)));
  M('half', 'Divise un nombre par deux', ctx => one(ctx, 'half <n>', a => fmt(a / 2)));
  M('double', 'Double un nombre', ctx => one(ctx, 'double <n>', a => fmt(a * 2)));
  M('triple', 'Triple un nombre', ctx => one(ctx, 'triple <n>', a => fmt(a * 3)));
  M('square', 'Carre d un nombre', ctx => one(ctx, 'square <n>', a => fmt(a * a)));
  M('cube', 'Cube d un nombre', ctx => one(ctx, 'cube <n>', a => fmt(a * a * a)));
  M('invert', 'Inverse d un nombre (1/n)', ctx => one(ctx, 'invert <n>', a => a === 0 ? 'Zero n a pas d inverse.' : fmt(1 / a)));
  M('clamp', 'Borne un nombre entre min et max', ctx => {
    const n = num(ctx.args[0]); const lo = num(ctx.args[1]); const hi = num(ctx.args[2]);
    if (n === null || lo === null || hi === null) return miss('clamp <n> <min> <max>');
    if (lo > hi) return 'min doit etre <= max.';
    return fmt(Math.min(hi, Math.max(lo, n)));
  });
  M('lerp', 'Interpolation lineaire entre a et b', ctx => {
    const a = num(ctx.args[0]); const b = num(ctx.args[1]); const t = num(ctx.args[2]);
    if (a === null || b === null || t === null) return miss('lerp <a> <b> <t>');
    return fmt(a + (b - a) * t);
  });
  M('range', 'Genere une suite d entiers de a a b (max 100)', ctx => {
    const a = num(ctx.args[0]); const b = num(ctx.args[1]);
    if (a === null || b === null || !Number.isInteger(a) || !Number.isInteger(b)) return miss('range <debut> <fin>');
    if (Math.abs(b - a) > 99) return 'Intervalle trop grand (100 nombres max).';
    const step = a <= b ? 1 : -1;
    const out = [];
    for (let i = a; step > 0 ? i <= b : i >= b; i += step) out.push(i);
    return out.join(', ');
  });
  M('digit-sum', 'Somme des chiffres d un entier', ctx => one(ctx, 'digit-sum <n>', a => {
    if (!Number.isInteger(a)) return 'Entier attendu.';
    return String(String(Math.abs(a)).split('').reduce((s, d) => s + Number(d), 0));
  }));
  M('digit-product', 'Produit des chiffres d un entier', ctx => one(ctx, 'digit-product <n>', a => {
    if (!Number.isInteger(a)) return 'Entier attendu.';
    return String(String(Math.abs(a)).split('').reduce((s, d) => s * Number(d), 1));
  }));
  M('reverse-number', 'Inverse les chiffres d un nombre', ctx => {
    const raw = ctx.args[0];
    if (raw === undefined || !/^-?\d+$/.test(raw)) return miss('reverse-number <entier>');
    const sign = raw.startsWith('-') ? '-' : '';
    return sign + [...raw.replace('-', '')].reverse().join('').replace(/^0+(?=\d)/, '');
  });
  M('num-digits', 'Nombre de chiffres d un entier', ctx => one(ctx, 'num-digits <n>', a => Number.isInteger(a) ? String(String(Math.abs(a)).length) : 'Entier attendu.'));
  M('num-palindrome', 'Verifie si un nombre est un palindrome', ctx => one(ctx, 'num-palindrome <n>', a => {
    if (!Number.isInteger(a)) return 'Entier attendu.';
    const s = String(Math.abs(a));
    return s === [...s].reverse().join('') ? 'Oui, palindrome.' : 'Non.';
  }));
  M('bitand', 'ET binaire de deux entiers', ctx => two(ctx, 'bitand <a> <b>', (a, b) => Number.isInteger(a) && Number.isInteger(b) ? String(a & b) : 'Entiers attendus.'));
  M('bitor', 'OU binaire de deux entiers', ctx => two(ctx, 'bitor <a> <b>', (a, b) => Number.isInteger(a) && Number.isInteger(b) ? String(a | b) : 'Entiers attendus.'));
  M('bitxor', 'XOR binaire de deux entiers', ctx => two(ctx, 'bitxor <a> <b>', (a, b) => Number.isInteger(a) && Number.isInteger(b) ? String(a ^ b) : 'Entiers attendus.'));
  M('bitnot', 'NON binaire (32 bits)', ctx => one(ctx, 'bitnot <n>', a => Number.isInteger(a) ? String(~a) : 'Entier attendu.'));
  M('dec2bin', 'Convertit un decimal en binaire', ctx => { const r = intOrErr(ctx.args[0], 'dec2bin <entier>'); return r.err || (r.n >>> 0).toString(2); });
  M('bin2dec', 'Convertit un binaire en decimal', ctx => {
    const s = ctx.args[0];
    if (!s || !/^[01]{1,53}$/.test(s)) return miss('bin2dec <binaire>');
    return String(parseInt(s, 2));
  });
  M('dec2hex', 'Convertit un decimal en hexadecimal', ctx => { const r = intOrErr(ctx.args[0], 'dec2hex <entier>'); return r.err || (r.n >>> 0).toString(16).toUpperCase(); });
  M('hex2dec', 'Convertit un hexadecimal en decimal', ctx => {
    const s = ctx.args[0];
    if (!s || !/^(0x)?[0-9a-fA-F]{1,13}$/.test(s)) return miss('hex2dec <hexadecimal>');
    return String(parseInt(s.replace(/^0x/i, ''), 16));
  });
  M('dec2oct', 'Convertit un decimal en octal', ctx => { const r = intOrErr(ctx.args[0], 'dec2oct <entier>'); return r.err || (r.n >>> 0).toString(8); });
  M('oct2dec', 'Convertit un octal en decimal', ctx => {
    const s = ctx.args[0];
    if (!s || !/^[0-7]{1,17}$/.test(s)) return miss('oct2dec <octal>');
    return String(parseInt(s, 8));
  });
  M('roman-encode', 'Convertit un entier (1-3999) en chiffres romains', ctx => { const r = intOrErr(ctx.args[0], 'roman-encode <1-3999>'); if (r.err) return r.err; return toRoman(r.n) || 'Entier entre 1 et 3999 attendu.'; });
  M('roman-decode', 'Convertit des chiffres romains en entier', ctx => {
    const s = ctx.args[0];
    if (!s) return miss('roman-decode <romain>');
    const v = fromRoman(s);
    return v === null ? 'Romain invalide.' : String(v);
  });
  M('round-to', 'Arrondit a N decimales', ctx => {
    const n = num(ctx.args[0]); const d = Number(ctx.args[1]);
    if (n === null || !Number.isInteger(d) || d < 0 || d > 15) return miss('round-to <n> <decimales>');
    return fmt(Number(n.toFixed(d)));
  });
  M('floor10', 'Arrondit a la dizaine inferieure', ctx => one(ctx, 'floor10 <n>', a => fmt(Math.floor(a / 10) * 10)));
  M('ceil10', 'Arrondit a la dizaine superieure', ctx => one(ctx, 'ceil10 <n>', a => fmt(Math.ceil(a / 10) * 10)));
  M('abs-diff', 'Difference absolue entre deux nombres', ctx => two(ctx, 'abs-diff <a> <b>', (a, b) => fmt(Math.abs(a - b))));
  M('ctof', 'Celsius vers Fahrenheit', ctx => one(ctx, 'ctof <celsius>', a => fmt(a * 9 / 5 + 32)));
  M('ftoc', 'Fahrenheit vers Celsius', ctx => one(ctx, 'ftoc <fahrenheit>', a => fmt((a - 32) * 5 / 9)));
  M('km-mi', 'Kilometres vers miles', ctx => one(ctx, 'km-mi <km>', a => fmt(a * 0.621371)));
  M('mi-km', 'Miles vers kilometres', ctx => one(ctx, 'mi-km <miles>', a => fmt(a * 1.609344)));
  M('kg-lb', 'Kilogrammes vers livres', ctx => one(ctx, 'kg-lb <kg>', a => fmt(a * 2.2046226)));
  M('lb-kg', 'Livres vers kilogrammes', ctx => one(ctx, 'lb-kg <lb>', a => fmt(a * 0.45359237)));
  M('m-ft', 'Metres vers pieds', ctx => one(ctx, 'm-ft <m>', a => fmt(a * 3.2808399)));
  M('ft-m', 'Pieds vers metres', ctx => one(ctx, 'ft-m <ft>', a => fmt(a * 0.3048)));
  M('cm-in', 'Centimetres vers pouces', ctx => one(ctx, 'cm-in <cm>', a => fmt(a / 2.54)));
  M('in-cm', 'Pouces vers centimetres', ctx => one(ctx, 'in-cm <in>', a => fmt(a * 2.54)));
  M('l-gal', 'Litres vers gallons US', ctx => one(ctx, 'l-gal <litres>', a => fmt(a * 0.26417205)));
  M('gal-l', 'Gallons US vers litres', ctx => one(ctx, 'gal-l <gallons>', a => fmt(a * 3.78541178)));
  M('oz-g', 'Onces vers grammes', ctx => one(ctx, 'oz-g <oz>', a => fmt(a * 28.349523)));
  M('g-oz', 'Grammes vers onces', ctx => one(ctx, 'g-oz <g>', a => fmt(a / 28.349523)));
  M('is-square', 'Verifie si un entier est un carre parfait', ctx => one(ctx, 'is-square <n>', a => {
    if (!Number.isInteger(a) || a < 0) return 'Entier positif attendu.';
    const r = Math.round(Math.sqrt(a));
    return r * r === a ? 'Oui, ' + a + ' = ' + r + '^2.' : 'Non.';
  }));
  M('digit-root', 'Racine numerique d un entier', ctx => one(ctx, 'digit-root <n>', a => {
    if (!Number.isInteger(a) || a < 0) return 'Entier positif attendu.';
    let n = a;
    while (n >= 10) n = String(n).split('').reduce((s, d) => s + Number(d), 0);
    return String(n);
  }));
};

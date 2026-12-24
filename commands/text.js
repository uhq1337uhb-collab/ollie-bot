const crypto = require('crypto');
const { emoji } = require('./_emojis');

const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....',
  I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.',
  Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..', '0': '-----', '1': '.----', '2': '..---', '3': '...--',
  '4': '....-', '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
};
const MORSE_REV = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
const LEET = { a: '4', b: '8', e: '3', g: '6', i: '1', l: '1', o: '0', s: '5', t: '7', z: '2' };
const LEET_REV = { 4: 'a', 8: 'b', 3: 'e', 6: 'g', 1: 'i', 0: 'o', 5: 's', 7: 't', 2: 'z' };

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(input) {
  const buf = Buffer.from(String(input), 'utf8');
  let crc = 0xFFFFFFFF;
  for (const b of buf) crc = CRC_TABLE[(crc ^ b) & 0xFF] ^ (crc >>> 8);
  return ((crc ^ 0xFFFFFFFF) >>> 0).toString(16).padStart(8, '0');
}

function djb2(input) {
  let h = 5381;
  for (const ch of String(input)) h = (((h << 5) + h) + ch.codePointAt(0)) >>> 0;
  return h.toString(16);
}

function rot13(s) {
  return s.replace(/[a-zA-Z]/g, ch => {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function rot47(s) {
  return s.replace(/[!-~]/g, ch => String.fromCharCode(33 + ((ch.charCodeAt(0) - 33 + 47) % 94)));
}

module.exports = (api) => {
  const T = (name, desc, fn) => api.add(name, 'text', desc, fn);
  const miss = (usage) => 'Utilisation: ' + '+' + usage;
  const get = (ctx) => ctx.argString;

  T('upper', 'Passe le texte en majuscules', ctx => { const s = get(ctx); return s ? s.toUpperCase() : miss('upper <texte>'); });
  T('lower', 'Passe le texte en minuscules', ctx => { const s = get(ctx); return s ? s.toLowerCase() : miss('lower <texte>'); });
  T('title', 'Met une majuscule a chaque mot', ctx => { const s = get(ctx); return s ? s.replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()) : miss('title <texte>'); });
  T('capitalize', 'Met une majuscule au debut du texte', ctx => { const s = get(ctx); return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : miss('capitalize <texte>'); });
  T('swapcase', 'Inverse majuscules et minuscules', ctx => { const s = get(ctx); return s ? [...s].map(c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()).join('') : miss('swapcase <texte>'); });
  T('reverse-text', 'Inverse le texte caractere par caractere', ctx => { const s = get(ctx); return s ? [...s].reverse().join('') : miss('reverse-text <texte>'); });
  T('mock', 'Alterne majuscules et minuscules facon meme', ctx => {
    const s = get(ctx);
    if (!s) return miss('mock <texte>');
    let i = 0;
    return [...s].map(c => (/\p{L}/u.test(c) ? (i++ % 2 === 0 ? c.toLowerCase() : c.toUpperCase()) : c)).join('');
  });
  T('sponge', 'Transforme le texte en eponge (aleatoire)', ctx => {
    const s = get(ctx);
    if (!s) return miss('sponge <texte>');
    return [...s].map(c => (/\p{L}/u.test(c) ? (Math.random() < 0.5 ? c.toLowerCase() : c.toUpperCase()) : c)).join('');
  });
  T('clap', 'Separe chaque mot par un clap', ctx => { const s = get(ctx); return s ? s.trim().split(/\s+/).join(' ' + emoji.clap + ' ') : miss('clap <texte>'); });
  T('vaporwave', 'Convertit le texte en fullwidth vaporwave', ctx => {
    const s = get(ctx);
    if (!s) return miss('vaporwave <texte>');
    return [...s].map(c => {
      const code = c.codePointAt(0);
      if (code >= 33 && code <= 126) return String.fromCodePoint(code + 0xFEE0);
      if (c === ' ') return '\u3000';
      return c;
    }).join('');
  });
  T('uwu', 'Traduit le texte en uwu', ctx => {
    const s = get(ctx);
    if (!s) return miss('uwu <texte>');
    return s.replace(/[rl]/g, 'w').replace(/[RL]/g, 'W').replace(/n([aeiou])/g, 'ny$1').replace(/N([aeiou])/g, 'Ny$1').replace(/ove/g, 'uv') + ' uwu';
  });
  T('leet', 'Convertit le texte en leet speak', ctx => {
    const s = get(ctx);
    if (!s) return miss('leet <texte>');
    return [...s].map(c => LEET[c.toLowerCase()] || c).join('');
  });
  T('unleet', 'Retablit un texte leet speak', ctx => {
    const s = get(ctx);
    if (!s) return miss('unleet <texte>');
    return [...s].map(c => LEET_REV[c] || c).join('');
  });
  T('shout', 'Crie le texte en majuscules avec des points d exclamation', ctx => { const s = get(ctx); return s ? s.toUpperCase() + ' !!!' : miss('shout <texte>'); });
  T('whisper', 'Chuchote le texte en minuscules', ctx => { const s = get(ctx); return s ? s.toLowerCase() + '...' : miss('whisper <texte>'); });
  T('echo', 'Repete simplement le texte', ctx => { const s = get(ctx); return s || miss('echo <texte>'); });
  T('bubble', 'Espace chaque caractere du texte', ctx => { const s = get(ctx); return s ? [...s].join(' ') : miss('bubble <texte>'); });
  T('nospace', 'Supprime tous les espaces du texte', ctx => { const s = get(ctx); return s ? s.replace(/\s+/g, '') : miss('nospace <texte>'); });
  T('trim-text', 'Supprime les espaces au debut et a la fin', ctx => { const s = get(ctx); return s ? s.trim() : miss('trim-text <texte>'); });
  T('slug', 'Genere un slug URL propre a partir du texte', ctx => {
    const s = get(ctx);
    if (!s) return miss('slug <texte>');
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  });
  T('snake', 'Convertit le texte en snake_case', ctx => {
    const s = get(ctx);
    if (!s) return miss('snake <texte>');
    const words = s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^a-zA-Z0-9]+/).filter(Boolean).map(w => w.toLowerCase());
    return words.join('_');
  });
  T('kebab', 'Convertit le texte en kebab-case', ctx => {
    const s = get(ctx);
    if (!s) return miss('kebab <texte>');
    const words = s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^a-zA-Z0-9]+/).filter(Boolean).map(w => w.toLowerCase());
    return words.join('-');
  });
  T('camel', 'Convertit le texte en camelCase', ctx => {
    const s = get(ctx);
    if (!s) return miss('camel <texte>');
    const words = s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^a-zA-Z0-9]+/).filter(Boolean).map(w => w.toLowerCase());
    return words.map((w, i) => i === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1)).join('');
  });
  T('pascal', 'Convertit le texte en PascalCase', ctx => {
    const s = get(ctx);
    if (!s) return miss('pascal <texte>');
    const words = s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^a-zA-Z0-9]+/).filter(Boolean).map(w => w.toLowerCase());
    return words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('');
  });
  T('acronym', 'Donne les initiales en majuscules', ctx => {
    const s = get(ctx);
    return s ? s.trim().split(/\s+/).map(w => w.charAt(0).toUpperCase()).join('') : miss('acronym <texte>');
  });
  T('initials', 'Donne les initiales avec des points', ctx => {
    const s = get(ctx);
    return s ? s.trim().split(/\s+/).map(w => w.charAt(0).toUpperCase() + '.').join(' ') : miss('initials <texte>');
  });
  T('vowels', 'Ne garde que les voyelles', ctx => { const s = get(ctx); return s ? [...s].filter(c => /[aeiouyAEIOUY]/.test(c)).join('') || '(aucune voyelle)' : miss('vowels <texte>'); });
  T('consonants', 'Ne garde que les consonnes', ctx => { const s = get(ctx); return s ? [...s].filter(c => /[a-zA-Z]/.test(c) && !/[aeiouyAEIOUY]/.test(c)).join('') || '(aucune consonne)' : miss('consonants <texte>'); });
  T('no-vowels', 'Supprime les voyelles', ctx => { const s = get(ctx); return s ? [...s].filter(c => !/[aeiouyAEIOUY]/.test(c)).join('') : miss('no-vowels <texte>'); });
  T('no-consonants', 'Supprime les consonnes', ctx => { const s = get(ctx); return s ? [...s].filter(c => !(/[a-zA-Z]/.test(c) && !/[aeiouyAEIOUY]/.test(c))).join('') : miss('no-consonants <texte>'); });
  T('no-numbers', 'Supprime les chiffres', ctx => { const s = get(ctx); return s ? s.replace(/[0-9]/g, '') : miss('no-numbers <texte>'); });
  T('numbers-only', 'Ne garde que les chiffres', ctx => { const s = get(ctx); return s ? s.replace(/[^0-9]/g, '') || '(aucun chiffre)' : miss('numbers-only <texte>'); });
  T('letters-only', 'Ne garde que les lettres', ctx => { const s = get(ctx); return s ? s.replace(/[^\p{L}]/gu, '') || '(aucune lettre)' : miss('letters-only <texte>'); });
  T('wrap30', 'Coupe le texte en lignes de 30 caracteres max', ctx => {
    const s = get(ctx);
    if (!s) return miss('wrap30 <texte>');
    const words = s.split(/\s+/);
    const lines = [];
    let cur = '';
    for (const w of words) {
      if (!cur) cur = w;
      else if ((cur + ' ' + w).length <= 30) cur += ' ' + w;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    return lines.join('\n');
  });
  T('truncate', 'Coupe le texte a N caracteres', ctx => {
    const n = Number(ctx.args[0]);
    const s = ctx.args.slice(1).join(' ');
    if (!Number.isFinite(n) || !s) return miss('truncate <n> <texte>');
    const lim = Math.max(1, Math.min(1900, Math.floor(n)));
    return s.length <= lim ? s : s.slice(0, lim) + '...';
  });
  T('padleft', 'Complete le texte a gauche jusqu a N caracteres', ctx => {
    const n = Number(ctx.args[0]);
    const fill = ctx.args[1];
    const s = ctx.args.slice(2).join(' ');
    if (!Number.isFinite(n) || !fill || !s) return miss('padleft <n> <caractere> <texte>');
    const lim = Math.max(1, Math.min(1900, Math.floor(n)));
    return s.padStart(lim, fill.charAt(0));
  });
  T('padright', 'Complete le texte a droite jusqu a N caracteres', ctx => {
    const n = Number(ctx.args[0]);
    const fill = ctx.args[1];
    const s = ctx.args.slice(2).join(' ');
    if (!Number.isFinite(n) || !fill || !s) return miss('padright <n> <caractere> <texte>');
    const lim = Math.max(1, Math.min(1900, Math.floor(n)));
    return s.padEnd(lim, fill.charAt(0));
  });
  T('text-repeat', 'Repete le texte N fois (max 50)', ctx => {
    const n = Math.floor(Number(ctx.args[0]));
    const s = ctx.args.slice(1).join(' ');
    if (!Number.isFinite(n) || !s) return miss('text-repeat <n> <texte>');
    return Array(Math.max(1, Math.min(50, n))).fill(s).join(' ');
  });
  T('remove-sub', 'Supprime toutes les occurrences d un morceau de texte', ctx => {
    const sub = ctx.args[0];
    const s = ctx.args.slice(1).join(' ');
    if (!sub || !s) return miss('remove-sub <a-supprimer> <texte>');
    return s.split(sub).join('');
  });
  T('replace-text', 'Remplace un morceau de texte par un autre', ctx => {
    const from = ctx.args[0];
    const to = ctx.args[1];
    const s = ctx.args.slice(2).join(' ');
    if (!from || !to || !s) return miss('replace-text <ancien> <nouveau> <texte>');
    return s.split(from).join(to);
  });
  T('insert-text', 'Insere un texte a une position donnee', ctx => {
    const idx = Number(ctx.args[0]);
    const sub = ctx.args[1];
    const s = ctx.args.slice(2).join(' ');
    if (!Number.isFinite(idx) || !sub || !s) return miss('insert-text <index> <texte-a-inserer> <texte>');
    const pos = Math.max(0, Math.min([...s].length, Math.floor(idx)));
    const chars = [...s];
    chars.splice(pos, 0, sub);
    return chars.join('');
  });
  T('between', 'Extrait le texte entre deux delimiteurs', ctx => {
    const a = ctx.args[0];
    const b = ctx.args[1];
    const s = ctx.args.slice(2).join(' ');
    if (!a || !b || !s) return miss('between <debut> <fin> <texte>');
    const i = s.indexOf(a);
    if (i === -1) return 'Delimiteur de debut introuvable.';
    const j = s.indexOf(b, i + a.length);
    if (j === -1) return 'Delimiteur de fin introuvable.';
    return s.slice(i + a.length, j);
  });
  T('substring', 'Extrait une portion du texte par index', ctx => {
    const start = Number(ctx.args[0]);
    if (!Number.isFinite(start)) return miss('substring <debut> [fin] <texte>');
    let end;
    let rest = ctx.args.slice(1);
    if (rest.length > 1 && /^\d+$/.test(rest[0])) { end = Number(rest[0]); rest = rest.slice(1); }
    const s = rest.join(' ');
    if (!s) return miss('substring <debut> [fin] <texte>');
    const chars = [...s];
    return chars.slice(start, end === undefined ? undefined : end).join('') || '(vide)';
  });
  T('text-length', 'Affiche le nombre de caracteres du texte', ctx => { const s = get(ctx); return s ? String([...s].length) : miss('text-length <texte>'); });
  T('charcount', 'Compte les caracteres hors espaces', ctx => { const s = get(ctx); return s ? String(s.replace(/\s/g, '').length) : miss('charcount <texte>'); });
  T('wordcount', 'Compte les mots du texte', ctx => { const s = get(ctx); return s ? String(s.trim().split(/\s+/).filter(Boolean).length) : miss('wordcount <texte>'); });
  T('linecount', 'Compte les lignes du texte', ctx => { const s = get(ctx); return s ? String(s.split('\n').length) : miss('linecount <texte>'); });
  T('sentence-count', 'Compte les phrases du texte', ctx => { const s = get(ctx); return s ? String(s.split(/[.!?]+/).filter(x => x.trim()).length) : miss('sentence-count <texte>'); });
  T('longest-word', 'Trouve le mot le plus long', ctx => {
    const s = get(ctx);
    if (!s) return miss('longest-word <texte>');
    const words = s.trim().split(/\s+/);
    return words.reduce((a, b) => (b.length > a.length ? b : a), '');
  });
  T('shortest-word', 'Trouve le mot le plus court', ctx => {
    const s = get(ctx);
    if (!s) return miss('shortest-word <texte>');
    const words = s.trim().split(/\s+/);
    return words.reduce((a, b) => (b.length < a.length ? b : a), words[0] || '');
  });
  T('first-word', 'Retourne le premier mot', ctx => { const s = get(ctx); return s ? s.trim().split(/\s+/)[0] : miss('first-word <texte>'); });
  T('last-word', 'Retourne le dernier mot', ctx => {
    const s = get(ctx);
    if (!s) return miss('last-word <texte>');
    const w = s.trim().split(/\s+/);
    return w[w.length - 1];
  });
  T('words-sorted', 'Trie les mots par ordre alphabetique', ctx => { const s = get(ctx); return s ? s.trim().split(/\s+/).sort((a, b) => a.localeCompare(b)).join(' ') : miss('words-sorted <texte>'); });
  T('letters-sorted', 'Trie les lettres par ordre alphabetique', ctx => { const s = get(ctx); return s ? [...s.replace(/\s+/g, '')].sort().join('') : miss('letters-sorted <texte>'); });
  T('words-unique', 'Supprime les mots en double', ctx => {
    const s = get(ctx);
    if (!s) return miss('words-unique <texte>');
    return [...new Set(s.trim().split(/\s+/))].join(' ');
  });
  T('letters-unique', 'Supprime les lettres en double', ctx => {
    const s = get(ctx);
    if (!s) return miss('letters-unique <texte>');
    return [...new Set([...s.replace(/\s+/g, '')])].join('');
  });
  T('split-chars', 'Separe chaque caractere par un espace', ctx => { const s = get(ctx); return s ? [...s].join(' ') : miss('split-chars <texte>'); });
  T('rot13', 'Code le texte en ROT13', ctx => { const s = get(ctx); return s ? rot13(s) : miss('rot13 <texte>'); });
  T('rot47', 'Code le texte en ROT47', ctx => { const s = get(ctx); return s ? rot47(s) : miss('rot47 <texte>'); });
  T('base64', 'Encode le texte en base64', ctx => { const s = get(ctx); return s ? Buffer.from(s, 'utf8').toString('base64') : miss('base64 <texte>'); });
  T('base64-decode', 'Decode un texte base64', ctx => {
    const s = get(ctx);
    if (!s) return miss('base64-decode <texte>');
    if (!/^[A-Za-z0-9+/=\s]+$/.test(s)) return 'Base64 invalide.';
    try {
      const out = Buffer.from(s.replace(/\s+/g, ''), 'base64').toString('utf8');
      return out || '(vide)';
    } catch { return 'Base64 invalide.'; }
  });
  T('hex-encode', 'Encode le texte en hexadecimal', ctx => { const s = get(ctx); return s ? Buffer.from(s, 'utf8').toString('hex') : miss('hex-encode <texte>'); });
  T('hex-decode', 'Decode un texte hexadecimal', ctx => {
    const s = get(ctx);
    if (!s) return miss('hex-decode <texte>');
    const clean = s.replace(/\s+/g, '');
    if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) return 'Hexadecimal invalide.';
    return Buffer.from(clean, 'hex').toString('utf8') || '(vide)';
  });
  T('url-encode', 'Encode le texte pour une URL', ctx => { const s = get(ctx); return s ? encodeURIComponent(s) : miss('url-encode <texte>'); });
  T('url-decode', 'Decode un texte encode pour URL', ctx => {
    const s = get(ctx);
    if (!s) return miss('url-decode <texte>');
    try { return decodeURIComponent(s); } catch { return 'Encodage URL invalide.'; }
  });
  T('binary-encode', 'Encode le texte en binaire (8 bits par octet)', ctx => {
    const s = get(ctx);
    if (!s) return miss('binary-encode <texte>');
    return [...Buffer.from(s, 'utf8')].map(b => b.toString(2).padStart(8, '0')).join(' ');
  });
  T('binary-decode', 'Decode du binaire 8 bits en texte', ctx => {
    const s = get(ctx);
    if (!s) return miss('binary-decode <binaire>');
    const parts = s.trim().split(/\s+/);
    if (!parts.every(p => /^[01]{8}$/.test(p))) return 'Binaire invalide: groupes de 8 bits attendus.';
    return Buffer.from(parts.map(p => parseInt(p, 2))).toString('utf8') || '(vide)';
  });
  T('morse', 'Encode le texte en morse', ctx => {
    const s = get(ctx);
    if (!s) return miss('morse <texte>');
    return s.toUpperCase().split(/\s+/).map(word => [...word].map(ch => MORSE[ch] || '').filter(Boolean).join(' ')).filter(Boolean).join(' / ');
  });
  T('morse-decode', 'Decode du morse en texte', ctx => {
    const s = get(ctx);
    if (!s) return miss('morse-decode <morse>');
    return s.trim().split(/\s*\/\s*/).map(word => word.trim().split(/\s+/).map(code => MORSE_REV[code] || '?').join('')).join(' ');
  });
  T('ascii-codes', 'Affiche les codes Unicode de chaque caractere', ctx => { const s = get(ctx); return s ? [...s].map(c => c.codePointAt(0)).join(' ') : miss('ascii-codes <texte>'); });
  T('from-codes', 'Convertit des codes Unicode en texte', ctx => {
    if (!ctx.args.length) return miss('from-codes <code1> <code2> ...');
    const nums = ctx.args.map(Number);
    if (nums.some(n => !Number.isInteger(n) || n < 0 || n > 0x10FFFF)) return 'Codes invalides.';
    try { return String.fromCodePoint(...nums); } catch { return 'Codes invalides.'; }
  });
  T('charcode', 'Affiche le code du premier caractere', ctx => {
    const s = get(ctx);
    if (!s) return miss('charcode <texte>');
    return String(s.codePointAt(0));
  });
  T('sha256', 'Calcule le hash SHA-256 du texte', ctx => { const s = get(ctx); return s ? crypto.createHash('sha256').update(s).digest('hex') : miss('sha256 <texte>'); });
  T('sha1', 'Calcule le hash SHA-1 du texte', ctx => { const s = get(ctx); return s ? crypto.createHash('sha1').update(s).digest('hex') : miss('sha1 <texte>'); });
  T('md5', 'Calcule le hash MD5 du texte', ctx => { const s = get(ctx); return s ? crypto.createHash('md5').update(s).digest('hex') : miss('md5 <texte>'); });
  T('sha512', 'Calcule le hash SHA-512 du texte', ctx => { const s = get(ctx); return s ? crypto.createHash('sha512').update(s).digest('hex') : miss('sha512 <texte>'); });
  T('crc32', 'Calcule le CRC32 du texte', ctx => { const s = get(ctx); return s ? crc32(s) : miss('crc32 <texte>'); });
  T('djb2', 'Calcule le hash djb2 du texte', ctx => { const s = get(ctx); return s ? djb2(s) : miss('djb2 <texte>'); });
  T('html-escape', 'Echappe les caracteres HTML', ctx => {
    const s = get(ctx);
    if (!s) return miss('html-escape <texte>');
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  });
  T('html-unescape', 'Retablit les entites HTML', ctx => {
    const s = get(ctx);
    if (!s) return miss('html-unescape <texte>');
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  });
  T('json-escape', 'Echappe le texte en chaine JSON', ctx => { const s = get(ctx); return s ? JSON.stringify(s) : miss('json-escape <texte>'); });
  T('json-unescape', 'Decode une chaine JSON', ctx => {
    const s = get(ctx);
    if (!s) return miss('json-unescape <texte>');
    try {
      const v = JSON.parse(s);
      return typeof v === 'string' ? v : JSON.stringify(v);
    } catch { return 'JSON invalide.'; }
  });
  T('unicode-escape', 'Echappe les caracteres non ASCII en \\uXXXX', ctx => {
    const s = get(ctx);
    if (!s) return miss('unicode-escape <texte>');
    return [...s].map(ch => {
      const cp = ch.codePointAt(0);
      if (cp > 0x7e) return '\\u' + cp.toString(16).padStart(4, '0');
      return ch;
    }).join('');
  });
  T('unicode-unescape', 'Decode les sequences \\uXXXX', ctx => {
    const s = get(ctx);
    if (!s) return miss('unicode-unescape <texte>');
    return s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  });
  T('reverse-each-word', 'Inverse les lettres de chaque mot', ctx => { const s = get(ctx); return s ? s.split(/\s+/).map(w => [...w].reverse().join('')).join(' ') : miss('reverse-each-word <texte>'); });
  T('bold', 'Met le texte en gras Discord', ctx => { const s = get(ctx); return s ? '**' + s + '**' : miss('bold <texte>'); });
  T('italic', 'Met le texte en italique Discord', ctx => { const s = get(ctx); return s ? '*' + s + '*' : miss('italic <texte>'); });
  T('underline', 'Souligne le texte Discord', ctx => { const s = get(ctx); return s ? '__' + s + '__' : miss('underline <texte>'); });
  T('strike', 'Barre le texte Discord', ctx => { const s = get(ctx); return s ? '~~' + s + '~~' : miss('strike <texte>'); });
  T('spoiler', 'Met le texte en spoiler Discord', ctx => { const s = get(ctx); return s ? '||' + s + '||' : miss('spoiler <texte>'); });
  T('inline-code', 'Met le texte en code inline Discord', ctx => { const s = get(ctx); return s ? '\`' + s + '\`' : miss('inline-code <texte>'); });
  T('code-block', 'Met le texte dans un bloc de code Discord', ctx => { const s = get(ctx); return s ? '\`\`\`\n' + s + '\n\`\`\`' : miss('code-block <texte>'); });
  T('blockquote', 'Met le texte en citation Discord', ctx => { const s = get(ctx); return s ? '> ' + s.split('\n').join('\n> ') : miss('blockquote <texte>'); });
  T('escape-md', 'Echappe le markdown Discord dans le texte', ctx => { const s = get(ctx); return s ? s.replace(/([*_\`~|\\>])/g, '\\$1') : miss('escape-md <texte>'); });
  T('prefix-text', 'Ajoute un prefixe au texte', ctx => {
    const p = ctx.args[0];
    const s = ctx.args.slice(1).join(' ');
    if (!p || !s) return miss('prefix-text <prefixe> <texte>');
    return p + s;
  });
  T('suffix-text', 'Ajoute un suffixe au texte', ctx => {
    const p = ctx.args[0];
    const s = ctx.args.slice(1).join(' ');
    if (!p || !s) return miss('suffix-text <suffixe> <texte>');
    return s + p;
  });
  T('join-space', 'Joint les mots avec des espaces', ctx => ctx.args.length ? ctx.args.join(' ') : miss('join-space <mot1> <mot2> ...'));
  T('join-pipe', 'Joint les elements avec |', ctx => ctx.args.length ? ctx.args.join(' | ') : miss('join-pipe <a> <b> ...'));
  T('join-comma', 'Joint les elements avec des virgules', ctx => ctx.args.length ? ctx.args.join(', ') : miss('join-comma <a> <b> ...'));
  T('join-newline', 'Joint les elements avec des retours a la ligne', ctx => ctx.args.length ? ctx.args.join('\n') : miss('join-newline <a> <b> ...'));
  T('join-dash', 'Joint les elements avec un tiret', ctx => ctx.args.length ? ctx.args.join(' - ') : miss('join-dash <a> <b> ...'));
  T('join-plus', 'Joint les elements avec un plus', ctx => ctx.args.length ? ctx.args.join(' + ') : miss('join-plus <a> <b> ...'));
  T('join-custom', 'Joint les elements avec un separateur personnalise', ctx => {
    if (ctx.args.length < 2) return miss('join-custom <separateur> <a> <b> ...');
    const sep = ctx.args[0].replace(/\\n/g, '\n').replace(/\\t/g, '\t');
    return ctx.args.slice(1).join(sep);
  });
  T('contains', 'Verifie si un texte contient un motif', ctx => {
    const needle = ctx.args[0];
    const text = ctx.args.slice(1).join(' ');
    if (!needle || !text) return miss('contains <motif> <texte>');
    const count = text.split(needle).length - 1;
    return count > 0 ? 'Oui, ' + count + ' occurrence(s).' : 'Non, 0 occurrence.';
  });
  T('startswith', 'Verifie si un texte commence par un motif', ctx => {
    const needle = ctx.args[0];
    const text = ctx.args.slice(1).join(' ');
    if (!needle || !text) return miss('startswith <debut> <texte>');
    return text.startsWith(needle) ? 'Oui.' : 'Non.';
  });
  T('endswith', 'Verifie si un texte se termine par un motif', ctx => {
    const needle = ctx.args[0];
    const text = ctx.args.slice(1).join(' ');
    if (!needle || !text) return miss('endswith <fin> <texte>');
    return text.endsWith(needle) ? 'Oui.' : 'Non.';
  });
  T('indexof', 'Retourne la position d un motif dans le texte', ctx => {
    const needle = ctx.args[0];
    const text = ctx.args.slice(1).join(' ');
    if (!needle || !text) return miss('indexof <motif> <texte>');
    const idx = text.indexOf(needle);
    return idx === -1 ? 'Introuvable (-1).' : 'Position: ' + idx;
  });
  T('count-char', 'Compte les occurrences d un caractere', ctx => {
    const ch = ctx.args[0] ? ctx.args[0].charAt(0) : '';
    const text = ctx.args.slice(1).join(' ');
    if (!ch || !text) return miss('count-char <caractere> <texte>');
    return String(text.split(ch).length - 1);
  });
  T('count-sub', 'Compte les occurrences d un motif', ctx => {
    const needle = ctx.args[0];
    const text = ctx.args.slice(1).join(' ');
    if (!needle || !text) return miss('count-sub <motif> <texte>');
    return String(text.split(needle).length - 1);
  });
  T('compare-text', 'Compare deux mots (identiques ou non)', ctx => {
    if (ctx.args.length < 2) return miss('compare-text <mot1> <mot2>');
    const [a, b] = ctx.args;
    return a === b ? 'Identiques.' : 'Differents (' + a.length + ' vs ' + b.length + ' caracteres).';
  });
  T('palindrome', 'Verifie si le texte est un palindrome', ctx => {
    const s = get(ctx);
    if (!s) return miss('palindrome <texte>');
    const norm = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    return norm && norm === [...norm].reverse().join('') ? 'Oui, c est un palindrome.' : 'Non, ce n est pas un palindrome.';
  });
  T('anagram', 'Verifie si deux mots sont des anagrammes', ctx => {
    if (ctx.args.length < 2) return miss('anagram <mot1> <mot2>');
    const norm = (w) => [...w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')].sort().join('');
    return norm(ctx.args[0]) === norm(ctx.args[1]) ? 'Oui, ce sont des anagrammes.' : 'Non.';
  });
  T('isogram', 'Verifie si le texte est un isogramme (lettres uniques)', ctx => {
    const s = get(ctx);
    if (!s) return miss('isogram <texte>');
    const letters = [...s.toLowerCase().replace(/[^a-z]/g, '')];
    return letters.length > 0 && new Set(letters).size === letters.length ? 'Oui, isogramme.' : 'Non, des lettres se repetent.';
  });
  T('pangram', 'Verifie si le texte contient tout l alphabet', ctx => {
    const s = get(ctx);
    if (!s) return miss('pangram <texte>');
    const letters = new Set([...s.toLowerCase().replace(/[^a-z]/g, '')]);
    return letters.size === 26 ? 'Oui, pangramme.' : 'Non (' + letters.size + '/26 lettres).';
  });
  T('vowel-count', 'Compte les voyelles du texte', ctx => { const s = get(ctx); return s ? String((s.match(/[aeiouyAEIOUY]/g) || []).length) : miss('vowel-count <texte>'); });
  T('consonant-count', 'Compte les consonnes du texte', ctx => { const s = get(ctx); return s ? String((s.match(/[bcdfghjklmnpqrstvwxzBCDFGHJKLMNPQRSTVWXZ]/g) || []).length) : miss('consonant-count <texte>'); });
  T('digit-count', 'Compte les chiffres du texte', ctx => { const s = get(ctx); return s ? String((s.match(/[0-9]/g) || []).length) : miss('digit-count <texte>'); });
  T('space-count', 'Compte les espaces du texte', ctx => { const s = get(ctx); return s ? String((s.match(/\s/g) || []).length) : miss('space-count <texte>'); });
  T('word-frequency', 'Affiche les mots les plus frequents du texte', ctx => {
    const s = get(ctx);
    if (!s) return miss('word-frequency <texte>');
    const words = s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);
    const freq = new Map();
    for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
    const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    return top.length ? top.map(([w, n]) => w + ': ' + n).join('\n') : 'Aucun mot.';
  });
  T('char-frequency', 'Affiche les caracteres les plus frequents du texte', ctx => {
    const s = get(ctx);
    if (!s) return miss('char-frequency <texte>');
    const chars = [...s.replace(/\s/g, '')];
    const freq = new Map();
    for (const c of chars) freq.set(c, (freq.get(c) || 0) + 1);
    const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    return top.length ? top.map(([c, n]) => c + ': ' + n).join('\n') : 'Aucun caractere.';
  });
};

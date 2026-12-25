const { emoji } = require('../commands/_emojis');
const osint = require('./osint');

const UNSEARCHABLE = 'Recherche momentanément indisponible. Réessaie dans quelques instants.';

const KEYS = {
  nom: 'lastName', nom_famille: 'lastName', lastname: 'lastName', last_name: 'lastName',
  prenom: 'firstName', firstname: 'firstName', first_name: 'firstName',
  nomnaissance: 'nomNaissance', nom_naissance: 'nomNaissance', nomnaissance2: 'birthName', birthname: 'birthName',
  annee: 'birthYear', annee_naissance: 'birthYear', birthyear: 'birthYear', birth_year: 'birthYear',
  date: 'birthDate', date_naissance: 'birthDate', naissance: 'birthDate', birthdate: 'birthDate', birth_date: 'birthDate',
  ville: 'city', city: 'city',
  ville_naissance: 'birthCity', birthcity: 'birthCity', birth_city: 'birthCity',
  cp: 'postalCode', postal: 'postalCode', codepostal: 'postalCode', postal_code: 'postalCode',
  adresse: 'street', rue: 'street', voie: 'street', street: 'street',
  tel: 'phone', telephone: 'phone', phone: 'phone',
  mail: 'email', email: 'email',
  pseudo: 'nomUtilisateur', username: 'nomUtilisateur', nomutilisateur: 'nomUtilisateur',
  nir: 'nir', iban: 'iban', bic: 'bic', vin: 'vin',
  genre: 'gender', sexe: 'gender', gender: 'gender',
  profession: 'profession', metier: 'profession',
  profondeur: 'depth', depth: 'depth', max: 'maxMembers', maxmembers: 'maxMembers',
  page: 'offset', offset: 'offset', limite: 'limit', limit: 'limit',
  q: 'q', plaque: 'q', immatriculation: 'q', immat: 'q',
};

function stripAccents(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function parseKv(text) {
  const out = {};
  const tokens = String(text || '').trim().split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    const m = /^([^=]+)=(.*)$/.exec(token);
    if (!m) continue;
    const key = stripAccents(m[1]).toLowerCase().replace(/[^a-z_]/g, '');
    let val = m[2];
    try { val = decodeURIComponent(val); } catch (e) { /* brut */ }
    if (val !== '') out[key] = val;
  }
  return out;
}

function clampInt(value, min, max, fallback) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function pickVal(obj, keys, fallback) {
  for (const k of keys) {
    const v = obj && obj[k];
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
  }
  return fallback || '';
}

function avatarOf(ctx) {
  try {
    if (ctx && ctx.client && ctx.client.user && typeof ctx.client.user.displayAvatarURL === 'function') return ctx.client.user.displayAvatarURL();
  } catch (e) { /* pas d'avatar */ }
  return undefined;
}

function errorEmbed(title, err) {
  if (err) console.error('[OSINT] ' + title + ': ' + (err && err.message ? err.message : err));
  return { embed: { color: 0xEF4444, title: emoji.error + '  ' + title, description: '> ' + UNSEARCHABLE } };
}

function fillExtras(values, map) {
  const extra = parseKv(values.extras);
  for (const [k, v] of Object.entries(extra)) {
    const mapped = map[k];
    if (mapped) map[mapped] = v;
  }
}

function personParams(values) {
  const map = {};
  if (values.prenom) map.firstName = values.prenom;
  if (values.nom) map.lastName = values.nom;
  if (values.naissance) {
    if (/^\d{4}$/.test(values.naissance)) map.birthYear = values.naissance;
    else map.birthDate = values.naissance;
  }
  if (values.ville) map.city = values.ville;
  const extra = parseKv(values.extras);
  for (const [k, v] of Object.entries(extra)) {
    if (k === 'naissance' && !map.birthDate && !map.birthYear) {
      if (/^\d{4}$/.test(v)) map.birthYear = v;
      else map.birthDate = v;
      continue;
    }
    const mapped = KEYS[k];
    if (mapped && !['lastName', 'firstName', 'city'].includes(mapped)) map[mapped] = v;
  }
  map.limit = String(clampInt(map.limit, 1, 25, 8));
  map.offset = String(clampInt(map.offset, 0, 1000, 0));
  return map;
}

function personLine(r, index) {
  const first = pickVal(r, ['first_name', 'firstName', 'prenom']);
  const last = pickVal(r, ['last_name', 'lastName', 'nom']);
  const name = pickVal(r, ['display_name', 'displayName', 'nom_complet', 'full_name'], [first, last].filter(Boolean).join(' ') || 'Inconnu');
  const bits = [];
  const dob = pickVal(r, ['birth_date', 'birthDate', 'date_naissance', 'dateNaissance']);
  const yob = pickVal(r, ['birth_year', 'birthYear', 'annee_naissance']);
  if (dob) bits.push('né(e) ' + dob);
  else if (yob) bits.push('né(e) ' + yob);
  const birthCity = pickVal(r, ['birth_city', 'birthCity', 'ville_naissance']);
  if (birthCity) bits.push('à ' + birthCity);
  const city = pickVal(r, ['city', 'ville']);
  const cp = pickVal(r, ['postal_code', 'postalCode', 'code_postal', 'cp']);
  if (city || cp) bits.push('Lieu: ' + [cp, city].filter(Boolean).join(' '));
  const address = pickVal(r, ['address', 'adresse', 'street']);
  if (address) bits.push('Adresse: ' + address);
  const phone = pickVal(r, ['phone', 'telephone', 'tel']);
  if (phone) bits.push('Tel: ' + phone);
  const email = pickVal(r, ['email', 'mail']);
  if (email) bits.push('Mail: ' + email);
  const header = '**' + (index + 1) + '. ' + name + '**';
  return header + (bits.length ? '\n> ' + bits.join(' · ') : '');
}

async function searchPerson(values, ctx) {
  const params = personParams(values || {});
  let result;
  try {
    result = await osint.multisearchRequest('search', params, { timeoutMs: 45000 });
  } catch (err) {
    return errorEmbed('Recherche impossible', err);
  }
  const rows = Array.isArray(result && result.results) ? result.results : [];
  const total = result && result.total != null ? result.total : rows.length;
  const pages = result && result.pages != null ? result.pages : 1;
  const page = result && result.page != null ? result.page : 1;
  if (!rows.length) {
    return { embed: { color: 0xF59E0B, title: emoji.info + '  Aucun résultat', description: '> Aucune fiche ne correspond à ces critères.' } };
  }
  const lines = rows.slice(0, 10).map(personLine);
  const criteria = Object.entries(params).filter(([k]) => !['limit', 'offset'].includes(k)).map(([k, v]) => k + '=' + v).join(', ').slice(0, 300);
  return {
    embed: {
      color: 0x0EA5E9,
      author: { name: 'OSINT  •  Recherche personne', iconURL: avatarOf(ctx) },
      title: emoji.info + '  ' + rows.length + ' fiche(s) affichée(s) sur ' + total,
      description: lines.join('\n\n').slice(0, 4000),
      fields: [
        { name: emoji.stats + '  Page', value: page + ' / ' + Math.max(1, pages), inline: true },
        { name: emoji.ping + '  Durée', value: result && result.took_ms != null ? result.took_ms + ' ms' : '—', inline: true },
        { name: emoji.folder + '  Critères', value: criteria || '—', inline: true },
      ],
      footer: { text: 'Recherche OSINT' },
    },
  };
}

async function searchSocial(values, ctx) {
  const params = {};
  if (values.prenom) params.firstName = values.prenom;
  if (values.nom) params.lastName = values.nom;
  if (values.naissance) {
    if (/^\d{4}$/.test(values.naissance)) params.birthYear = values.naissance;
    else params.birthDate = values.naissance;
  }
  if (values.ville) params.city = values.ville;
  const extra = parseKv(values.extras);
  for (const [k, v] of Object.entries(extra)) {
    if (k === 'profession' || k === 'metier') params.profession = v;
    else if (k === 'nomnaissance' || k === 'birthname' || k === 'nom_naissance') params.birthName = v;
    else if (k === 'annee' || k === 'birthyear' || k === 'birth_year') params.birthYear = v;
    else if (k === 'date' || k === 'birthdate' || k === 'birth_date') params.birthDate = v;
    else if (k === 'ville' || k === 'city') params.city = v;
  }
  let r;
  try {
    r = await osint.multisearchRequest('social', params, { timeoutMs: 35000 });
  } catch (err) {
    return errorEmbed('Recherche sociale impossible', err);
  }
  if (!r || !r.found || !r.profile) {
    return { embed: { color: 0xF59E0B, title: emoji.info + '  Aucun profil public trouvé', description: '> Aucun profil social correspondant pour ' + [values.prenom, values.nom].filter(Boolean).join(' ') + '.' } };
  }
  const p = r.profile || {};
  const fields = [];
  if (p.birth_date || p.birth_year) fields.push({ name: emoji.info + '  Naissance', value: [p.birth_date, p.birth_year ? '(' + p.birth_year + ')' : ''].filter(Boolean).join(' '), inline: true });
  if (p.city) fields.push({ name: emoji.members + '  Ville', value: String(p.city), inline: true });
  if (p.profession) fields.push({ name: emoji.folder + '  Profession', value: String(p.profession).slice(0, 200), inline: true });
  if (p.description) fields.push({ name: emoji.clipboard + '  Description', value: String(p.description).slice(0, 500), inline: false });
  const url = (r.picked && r.picked.url) || p.url || null;
  return {
    embed: {
      color: 0x8B5CF6,
      author: { name: 'OSINT  •  Profils sociaux', iconURL: avatarOf(ctx) },
      title: emoji.info + '  ' + (p.name || [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Profil trouvé'),
      url: url || undefined,
      description: '> Profil public trouvé' + (r.picked && r.picked.confidence != null ? ' — confiance **' + r.picked.confidence + '%**' : ''),
      thumbnail: p.photo || undefined,
      fields: fields.slice(0, 12),
      footer: { text: url ? 'Lien : ' + url : 'Recherche OSINT' },
    },
  };
}

async function searchFamily(values, ctx) {
  const params = {};
  if (values.nom) params.lastName = values.nom;
  if (values.prenom) params.firstName = values.prenom;
  if (values.naissance) params.birthDate = values.naissance;
  if (values.ville) params.city = values.ville;
  const extra = parseKv(values.extras);
  const map = {
    date: 'birthDate', date_naissance: 'birthDate', birthdate: 'birthDate', naissance: 'birthDate',
    ville_naissance: 'birthCity', birthcity: 'birthCity',
    ville: 'city', city: 'city',
    cp: 'postalCode', postal: 'postalCode', codepostal: 'postalCode',
    profondeur: 'depth', depth: 'depth',
    max: 'maxMembers', maxmembers: 'maxMembers',
  };
  for (const [k, v] of Object.entries(extra)) {
    if (map[k]) params[map[k]] = v;
  }
  params.depth = params.depth || '2';
  params.maxMembers = params.maxMembers || '60';
  let r;
  try {
    r = await osint.multisearchRequest('family', params, { timeoutMs: 45000 });
  } catch (err) {
    return errorEmbed('Recherche famille impossible', err);
  }
  if (!r || !r.found || !Array.isArray(r.members) || !r.members.length) {
    return { embed: { color: 0xF59E0B, title: emoji.info + '  Aucun entourage trouvé', description: '> Aucun membre de la famille ou du foyer trouvé pour cette personne.' } };
  }
  const lines = r.members.slice(0, 10).map((m, idx) => {
    const person = m.person || m;
    const name = pickVal(person, ['display_name', 'displayName']) || [pickVal(person, ['first_name', 'prenom']), pickVal(person, ['last_name', 'nom'])].filter(Boolean).join(' ') || 'Inconnu';
    const rel = m.relation_label || m.relationLabel || m.relation || 'Contact';
    const bits = [];
    const dob = pickVal(person, ['birth_date', 'birthDate', 'date_naissance']);
    if (dob) bits.push(dob);
    const city = pickVal(person, ['city', 'ville']);
    if (city) bits.push(city);
    const phone = pickVal(person, ['phone', 'telephone']);
    if (phone) bits.push('Tel: ' + phone);
    const email = pickVal(person, ['email']);
    if (email) bits.push('Mail: ' + email);
    return '**' + (idx + 1) + '. ' + name + '**  ·  *' + rel + '*' + (bits.length ? '\n> ' + bits.join(' · ') : '');
  });
  const fields = [];
  if (r.household && (r.household.address || r.household.city)) {
    fields.push({ name: emoji.home + '  Foyer', value: [r.household.address, [r.household.postal_code, r.household.city].filter(Boolean).join(' ')].filter(Boolean).join('\n').slice(0, 400), inline: false });
  }
  return {
    embed: {
      color: 0x14B8A6,
      author: { name: 'OSINT  •  Entourage familial', iconURL: avatarOf(ctx) },
      title: emoji.members + '  Entourage de ' + [values.prenom, values.nom].filter(Boolean).join(' '),
      description: lines.join('\n\n').slice(0, 4000),
      fields: fields.slice(0, 6),
      footer: { text: (r.count != null ? r.count + ' membre(s)' : 'Recherche OSINT') + (r.took_ms != null ? '  •  ' + r.took_ms + ' ms' : '') },
    },
  };
}

module.exports = { searchPerson, searchSocial, searchFamily };

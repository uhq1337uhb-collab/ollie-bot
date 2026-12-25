const { emoji } = require('../commands/_emojis');
const osint = require('./osint');

const UNSEARCHABLE = 'Recherche momentanément indisponible. Réessaie dans quelques instants.';
const PERSON_PER_PAGE = 8;
const FAMILY_PER_PAGE = 5;
const SOCIAL_PER_PAGE = 5;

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

function safeName(name) {
  const cleaned = String(name || '').replace(/[*_`~\[\]()]/g, '').replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, 90) || 'Inconnu';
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

function criteriaLine(params) {
  return Object.entries(params || {})
    .filter(([k]) => !['limit', 'offset', 'depth', 'maxMembers'].includes(k))
    .map(([k, v]) => k + '=' + v)
    .join(', ')
    .slice(0, 300);
}

function personParams(values, page) {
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
  const limit = clampInt(map.limit, 1, 25, PERSON_PER_PAGE);
  const curPage = clampInt(page, 1, 500, 1);
  map.limit = String(limit);
  map.offset = String((curPage - 1) * limit);
  return { map, limit, page: curPage };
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
  const header = '**' + (index + 1) + '. ' + safeName(name) + '**';
  return header + (bits.length ? '\n> ' + bits.join(' · ') : '');
}

async function searchPerson(values, ctx, options) {
  const opts = options || {};
  const built = personParams(values || {}, opts.page);
  const params = built.map;
  let result;
  try {
    result = await osint.multisearchRequest('search', params, { timeoutMs: 45000 });
  } catch (err) {
    return errorEmbed('Recherche impossible', err);
  }
  const rows = Array.isArray(result && result.results) ? result.results : [];
  const total = result && result.total != null ? Number(result.total) : rows.length;
  const apiPages = result && result.pages != null ? Number(result.pages) : 0;
  const pages = Math.max(1, apiPages, Math.ceil((Number.isFinite(total) ? total : rows.length) / built.limit));
  const page = result && result.page != null ? clampInt(result.page, 1, pages, built.page) : built.page;
  if (!rows.length) {
    return {
      embed: { color: 0xF59E0B, title: emoji.info + '  Aucun résultat', description: '> Aucune fiche ne correspond à ces critères.' },
      pagination: { type: 'person', page: 1, pages: 1, total: 0 },
    };
  }
  const baseIndex = (built.page - 1) * built.limit;
  const lines = rows.slice(0, built.limit).map((row, i) => personLine(row, baseIndex + i));
  const criteria = criteriaLine(params);
  return {
    embed: {
      color: 0x0EA5E9,
      author: { name: 'OSINT  •  Recherche personne', iconURL: avatarOf(ctx) },
      title: emoji.info + '  ' + rows.length + ' fiche(s) affichée(s) sur ' + total,
      description: lines.join('\n\n').slice(0, 4000),
      fields: [
        { name: emoji.stats + '  Page', value: page + ' / ' + pages, inline: true },
        { name: emoji.ping + '  Durée', value: result && result.took_ms != null ? result.took_ms + ' ms' : '—', inline: true },
        { name: emoji.folder + '  Critères', value: criteria || '—', inline: true },
      ],
      footer: { text: 'Recherche OSINT' },
    },
    pagination: { type: 'person', page, pages, total },
  };
}

function socialEntry(source, fallback) {
  const src = source || {};
  const fb = fallback || {};
  const name = pickVal(src, ['name', 'display_name', 'displayName'])
    || [pickVal(src, ['first_name', 'firstName', 'prenom']), pickVal(src, ['last_name', 'lastName', 'nom'])].filter(Boolean).join(' ');
  return {
    id: pickVal(src, ['id']),
    url: pickVal(src, ['url']) || pickVal(fb, ['url']),
    name: name || 'Profil sans nom',
    birthDate: pickVal(src, ['birth_date', 'birthDate']),
    birthYear: pickVal(src, ['birth_year', 'birthYear', 'annee']),
    city: pickVal(src, ['city', 'ville']),
    profession: pickVal(src, ['profession', 'pro', 'job']),
    description: pickVal(src, ['description', 'bio']),
    photo: pickVal(src, ['photo', 'photo_hd', 'img', 'avatar']),
    confidence: src.confidence != null ? src.confidence : (fb.confidence != null ? fb.confidence : null),
    kind: pickVal(src, ['kind']) || 'profil',
  };
}

function collectSocialProfiles(r) {
  const list = [];
  const seen = new Set();
  const push = (entry) => {
    if (!entry || (!entry.name && !entry.url)) return;
    const key = entry.id || entry.url || [entry.name, entry.birthDate || entry.birthYear, entry.city].join('|').toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    list.push(entry);
  };
  push(socialEntry(r.profile, r.picked));
  for (const p of (Array.isArray(r.alternates) ? r.alternates : [])) push(socialEntry(p));
  for (const p of (Array.isArray(r.others) ? r.others : [])) push(socialEntry(p));
  for (const p of (Array.isArray(r.candidates) ? r.candidates : [])) push(socialEntry(p));
  return list;
}

async function searchSocial(values, ctx, options) {
  const opts = options || {};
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
  const profiles = r && r.found ? collectSocialProfiles(r) : [];
  if (!profiles.length) {
    return {
      embed: { color: 0xF59E0B, title: emoji.info + '  Aucun profil public trouvé', description: '> Aucun profil social correspondant pour ' + [values.prenom, values.nom].filter(Boolean).join(' ') + '.' },
      pagination: { type: 'social', page: 1, pages: 1, total: 0 },
    };
  }
  const total = profiles.length;
  const pages = Math.max(1, Math.ceil(total / SOCIAL_PER_PAGE));
  const cur = clampInt(opts.page, 1, pages, 1);
  const slice = profiles.slice((cur - 1) * SOCIAL_PER_PAGE, cur * SOCIAL_PER_PAGE);
  const lines = slice.map((p, i) => {
    const num = (cur - 1) * SOCIAL_PER_PAGE + i + 1;
    const head = '**' + num + '. ' + safeName(p.name) + '**' + (p.url ? '  —  [voir le profil](' + p.url + ')' : '');
    const bits = [];
    if (p.birthDate) bits.push('né(e) le ' + p.birthDate);
    else if (p.birthYear) bits.push('né(e) en ' + p.birthYear);
    if (p.city) bits.push(p.city);
    if (p.profession) bits.push(p.profession);
    if (p.confidence != null) bits.push('confiance **' + p.confidence + '%**');
    const desc = p.description ? '\n> ' + p.description.replace(/\s+/g, ' ').slice(0, 180) : '';
    return head + (bits.length ? '\n> ' + bits.join(' · ') : '') + desc;
  });
  const criteria = criteriaLine(params);
  const fields = [
    { name: emoji.stats + '  Page', value: cur + ' / ' + pages, inline: true },
    { name: emoji.members + '  Profils', value: total + ' trouvé(s)', inline: true },
  ];
  if (criteria) fields.push({ name: emoji.folder + '  Critères', value: criteria, inline: true });
  return {
    embed: {
      color: 0x8B5CF6,
      author: { name: 'OSINT  •  Profils sociaux', iconURL: avatarOf(ctx) },
      title: emoji.members + '  ' + total + ' profil(s) public(s)',
      description: lines.join('\n\n').slice(0, 4000),
      fields,
      footer: { text: 'Recherche OSINT' },
    },
    pagination: { type: 'social', page: cur, pages, total },
  };
}

async function searchFamily(values, ctx, options) {
  const opts = options || {};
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
  const members = r && r.found && Array.isArray(r.members) ? r.members : [];
  if (!members.length) {
    return {
      embed: { color: 0xF59E0B, title: emoji.info + '  Aucun entourage trouvé', description: '> Aucun membre de la famille ou du foyer trouvé pour cette personne.' },
      pagination: { type: 'family', page: 1, pages: 1, total: 0 },
    };
  }
  const total = members.length;
  const pages = Math.max(1, Math.ceil(total / FAMILY_PER_PAGE));
  const cur = clampInt(opts.page, 1, pages, 1);
  const slice = members.slice((cur - 1) * FAMILY_PER_PAGE, cur * FAMILY_PER_PAGE);
  const lines = slice.map((m, idx) => {
    const num = (cur - 1) * FAMILY_PER_PAGE + idx + 1;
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
    return '**' + num + '. ' + safeName(name) + '**  ·  *' + rel + '*' + (bits.length ? '\n> ' + bits.join(' · ') : '');
  });
  const fields = [
    { name: emoji.stats + '  Page', value: cur + ' / ' + pages, inline: true },
    { name: emoji.members + '  Membres', value: total + ' trouvé(s)', inline: true },
  ];
  if (r.took_ms != null) fields.push({ name: emoji.ping + '  Durée', value: r.took_ms + ' ms', inline: true });
  if (r.household && (r.household.address || r.household.city)) {
    fields.push({ name: emoji.home + '  Foyer', value: [r.household.address, [r.household.postal_code, r.household.city].filter(Boolean).join(' ')].filter(Boolean).join('\n').slice(0, 400), inline: false });
  }
  return {
    embed: {
      color: 0x14B8A6,
      author: { name: 'OSINT  •  Entourage familial', iconURL: avatarOf(ctx) },
      title: emoji.members + '  Entourage de ' + [values.prenom, values.nom].filter(Boolean).join(' '),
      description: lines.join('\n\n').slice(0, 4000),
      fields,
      footer: { text: 'Recherche OSINT' },
    },
    pagination: { type: 'family', page: cur, pages, total },
  };
}

module.exports = { searchPerson, searchSocial, searchFamily, PERSON_PER_PAGE, FAMILY_PER_PAGE, SOCIAL_PER_PAGE };

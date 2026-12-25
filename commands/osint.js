const { emoji } = require('./_emojis');
const osint = require('../lib/osint');
const osintPanel = require('./_osint_panel');

const SEARCH_KEYS = {
  nom: 'lastName', nom_famille: 'lastName', lastname: 'lastName', last_name: 'lastName',
  prenom: 'firstName', firstname: 'firstName', first_name: 'firstName',
  nomnaissance: 'nomNaissance', nom_naissance: 'nomNaissance',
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
  provider: 'provider', source: 'provider',
  page: 'offset', offset: 'offset',
  limite: 'limit', limit: 'limit',
  q: 'q',
  plaque: 'q', immatriculation: 'q', immat: 'q',
};

function stripAccents(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function parseKv(argString) {
  const tokens = String(argString || '').trim().split(/\s+/).filter(Boolean);
  const out = {};
  const loose = [];
  for (const token of tokens) {
    const m = /^([^=]+)=(.*)$/.exec(token);
    if (m) {
      const key = stripAccents(m[1]).toLowerCase().replace(/[^a-z_]/g, '');
      let val = m[2];
      try { val = decodeURIComponent(val); } catch (e) { /* brut */ }
      if (val !== '') out[key] = val;
    } else {
      loose.push(token);
    }
  }
  return { kv: out, loose };
}

function clampInt(value, min, max, fallback) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function buildSearchParams(argString) {
  const { kv, loose } = parseKv(argString);
  const params = {};
  for (const [rawKey, val] of Object.entries(kv)) {
    const mapped = SEARCH_KEYS[rawKey];
    if (!mapped) continue;
    params[mapped] = val;
  }
  if (!Object.keys(params).length && loose.length) {
    if (/^\d{4}$/.test(loose[0])) {
      params.birthYear = loose.shift();
    } else {
      params.lastName = loose.shift();
    }
    if (loose.length && !/^\d{4}$/.test(loose[0])) params.firstName = loose.shift();
    if (loose.length && /^\d{4}$/.test(loose[0])) params.birthYear = loose.shift();
    if (loose.length) params.city = loose.join(' ');
  } else if (loose.length && !params.q) {
    if (!params.lastName && !params.firstName) {
      if (/^\d{4}$/.test(loose[0])) params.birthYear = loose.shift();
      else params.lastName = loose.shift();
      if (loose.length && !/^\d{4}$/.test(loose[0])) params.firstName = loose.shift();
      if (loose.length && /^\d{4}$/.test(loose[0])) params.birthYear = loose.shift();
      if (loose.length) params.city = loose.join(' ');
    }
  }
  params.limit = String(clampInt(params.limit, 1, 25, 8));
  params.offset = String(clampInt(params.offset, 0, 1000, 0));
  return params;
}

function pickVal(obj, keys, fallback) {
  for (const k of keys) {
    const v = obj && obj[k];
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
  }
  return fallback || '';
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
  const sources = Array.isArray(r && r._sources) ? r._sources : (r && r.provider ? [r.provider] : []);
  const srcTxt = sources.length ? '  ·  *' + sources.slice(0, 4).join(', ') + '*' : '';
  const header = '**' + (index + 1) + '. ' + name + '**' + srcTxt;
  return header + (bits.length ? '\n> ' + bits.join(' · ') : '');
}

function usageEmbed(title, lines) {
  return {
    embed: {
      color: 0xF59E0B,
      title: emoji.info + '  ' + title,
      description: lines.map(l => '> ' + l).join('\n'),
    },
  };
}

function catExtractResults(payload) {
  const found = [];
  function pushAll(value) {
    if (!value) return;
    if (Array.isArray(value)) {
      for (const item of value) if (item && typeof item === 'object') found.push(item);
      return;
    }
    if (typeof value === 'object') {
      for (const key of ['results', 'items', 'rows', 'hits', 'data', 'records']) {
        if (Array.isArray(value[key])) { pushAll(value[key]); return; }
        if (value[key] && typeof value[key] === 'object') { pushAll(value[key]); return; }
      }
    }
  }
  pushAll(payload);
  if (!found.length && payload && typeof payload === 'object' && !Array.isArray(payload)) {
    for (const [k, v] of Object.entries(payload)) {
      if (Array.isArray(v)) {
        const items = v.filter(x => x && typeof x === 'object');
        if (items.length) return items.map(x => Object.assign({ _sourceKey: k }, x));
      }
    }
  }
  return found;
}

function catLine(r, index) {
  const first = pickVal(r, ['prenom', 'firstName', 'first_name', 'prenoms']);
  const last = pickVal(r, ['nom', 'lastName', 'last_name', 'nomFamille']);
  const name = pickVal(r, ['nom_complet', 'nomComplet', 'full_name', 'display_name'], [first, last].filter(Boolean).join(' ') || 'Fiche ' + (index + 1));
  const bits = [];
  const dob = pickVal(r, ['date_naissance', 'dateNaissance', 'birthDate', 'birth_date', 'dob']);
  if (dob) bits.push('né(e) ' + dob);
  const city = pickVal(r, ['ville', 'city']);
  const cp = pickVal(r, ['code_postal', 'codePostal', 'cp', 'postal']);
  if (city || cp) bits.push('Lieu: ' + [cp, city].filter(Boolean).join(' '));
  const addr = pickVal(r, ['adresse', 'address', 'voie']);
  if (addr) bits.push('Adresse: ' + addr);
  const phone = pickVal(r, ['telephone', 'phone', 'tel']);
  if (phone) bits.push('Tel: ' + phone);
  const email = pickVal(r, ['email', 'mail']);
  if (email) bits.push('Mail: ' + email);
  const pseudo = pickVal(r, ['pseudo', 'username']);
  if (pseudo) bits.push('Pseudo: ' + pseudo);
  const src = pickVal(r, ['source', 'provider', '_sourceKey', 'fichier', 'file']);
  const srcTxt = src ? '  ·  *' + src + '*' : '';
  return '**' + (index + 1) + '. ' + name + '**' + srcTxt + (bits.length ? '\n> ' + bits.join(' · ') : '');
}

module.exports = (api) => {
  const O = (name, desc, fn, opts) => api.add(name, 'osint', desc, fn, opts || {});

  O('osint', 'Panneau OSINT interactif avec sélecteur de recherches (personne, social, famille, multifiltre, état)', async (ctx) => {
    return osintPanel.panelData(ctx, null, null);
  }, { aliases: ['osint-panel', 'osint-menu'] });

  O('osint-person', 'Recherche une personne (nom, prénom, naissance, ville, email, téléphone...)', async (ctx) => {
    const params = buildSearchParams(ctx.argString);
    const hasCriteria = Object.keys(params).some(k => !['limit', 'offset'].includes(k));
    if (!hasCriteria) {
      return usageEmbed('Recherche personne — multisearch.st', [
        'Utilisation : ' + ctx.prefix + 'osint-person <nom> [prénom] [année] [ville]',
        'Ou en clé=valeur : ' + ctx.prefix + 'osint-person nom=DUPONT prenom=JEAN annee=1985 ville=Paris',
        'Critères : nom, prenom, date_naissance, ville, code_postal, adresse, telephone, email, pseudo, nir, iban, vin, genre, limite, page',
      ]);
    }
    let result;
    try {
      result = await osint.multisearchRequest('search', params, { timeoutMs: 45000 });
    } catch (err) {
      return { embed: { color: 0xEF4444, title: emoji.error + '  Recherche impossible', description: '> ' + String(err && err.message || err) } };
    }
    const rows = Array.isArray(result && result.results) ? result.results : [];
    const count = Number(result && result.count) || rows.length;
    const total = result && result.total != null ? result.total : count;
    const pages = result && result.pages != null ? result.pages : 1;
    const page = result && result.page != null ? result.page : 1;
    if (!rows.length) {
      return { embed: { color: 0xF59E0B, title: emoji.info + '  Aucun résultat', description: '> Aucune fiche pour ces critères sur multisearch.st.' + (result && result.relaxed ? '\n> Recherche élargie : ' + String(result.relaxed) : '') } };
    }
    const lines = rows.slice(0, 10).map(personLine);
    return {
      embed: {
        color: 0x0EA5E9,
        author: { name: 'OSINT  •  multisearch.st', iconURL: ctx.client && ctx.client.user ? ctx.client.user.displayAvatarURL() : undefined },
        title: emoji.info + '  ' + rows.length + ' fiche(s) affichée(s) sur ' + total,
        description: lines.join('\n\n').slice(0, 4000),
        fields: [
          { name: emoji.stats + '  Page', value: page + ' / ' + Math.max(1, pages), inline: true },
          { name: emoji.ping + '  Durée', value: result && result.took_ms != null ? result.took_ms + ' ms' : '—', inline: true },
          { name: emoji.folder + '  Critères', value: Object.entries(params).filter(([k]) => !['limit', 'offset'].includes(k)).map(([k, v]) => k + '=' + v).join(', ').slice(0, 300), inline: true },
        ],
        footer: { text: 'Données publiques agrégées par multisearch.st  •  ' + (result && result.backend ? 'moteur ' + result.backend : 'recherche en direct') },
      },
    };
  }, { usage: '<nom> [prénom] [année] [ville] ou clé=valeur', aliases: ['osint-search', 'ms-search', 'personne'] });

  O('osint-social', 'Recherche les profils sociaux d\'une personne (Copains d\'avant, etc.)', async (ctx) => {
    const parsed = parseKv(ctx.argString);
    const kv = parsed.kv;
    const loose = parsed.loose;
    const params = {};
    if (kv.prenom || kv.firstname || kv.first_name) params.firstName = kv.prenom || kv.firstname || kv.first_name;
    if (kv.nom || kv.lastname || kv.last_name) params.lastName = kv.nom || kv.lastname || kv.last_name;
    if (kv.annee || kv.birthyear || kv.birth_year) params.birthYear = kv.annee || kv.birthyear || kv.birth_year;
    if (kv.ville || kv.city) params.city = kv.ville || kv.city;
    if (kv.profession || kv.metier) params.profession = kv.profession || kv.metier;
    if (kv.date || kv.birthdate || kv.birth_date) params.birthDate = kv.date || kv.birthdate || kv.birth_date;
    if (kv.nomnaissance || kv.birthname) params.birthName = kv.nomnaissance || kv.birthname;
    if (!params.firstName && !params.lastName && loose.length) {
      params.firstName = loose.shift();
      if (loose.length) params.lastName = loose.join(' ');
    }
    if (!params.firstName && !params.lastName) {
      return usageEmbed('Recherche réseaux sociaux — multisearch.st', [
        'Utilisation : ' + ctx.prefix + 'osint-social <prénom> <nom> [année] [ville]',
        'Ou : ' + ctx.prefix + 'osint-social prenom=JEAN nom=DUPONT ville=Paris',
      ]);
    }
    let r;
    try {
      r = await osint.multisearchRequest('social', params, { timeoutMs: 35000 });
    } catch (err) {
      return { embed: { color: 0xEF4444, title: emoji.error + '  Recherche sociale impossible', description: '> ' + String(err && err.message || err) } };
    }
    if (!r || !r.found || !r.profile) {
      return { embed: { color: 0xF59E0B, title: emoji.info + '  Aucun profil public trouvé', description: '> Aucun profil social correspondant pour ' + [params.firstName, params.lastName].filter(Boolean).join(' ') + '.' } };
    }
    const p = r.profile || {};
    const fields = [];
    if (p.birth_date || p.birth_year) fields.push({ name: emoji.info + '  Naissance', value: [p.birth_date, p.birth_year ? '(' + p.birth_year + ')' : ''].filter(Boolean).join(' '), inline: true });
    if (p.city) fields.push({ name: emoji.members + '  Ville', value: String(p.city), inline: true });
    if (p.profession) fields.push({ name: emoji.folder + '  Profession', value: String(p.profession).slice(0, 200), inline: true });
    if (p.description) fields.push({ name: emoji.clipboard + '  Description', value: String(p.description).slice(0, 500), inline: false });
    const url = (r.picked && r.picked.url) || p.url || null;
    const reasons = r.picked && Array.isArray(r.picked.reasons) ? r.picked.reasons.join(' · ') : '';
    return {
      embed: {
        color: 0x8B5CF6,
        author: { name: 'OSINT  •  ' + (r.source || 'recherche sociale') },
        title: emoji.info + '  ' + (p.name || [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Profil trouvé'),
        url: url || undefined,
        description: '> Profil public trouvé' + (r.picked && r.picked.confidence != null ? ' — confiance **' + r.picked.confidence + '%**' : '') + (reasons ? '\n> ' + reasons : ''),
        thumbnail: p.photo || undefined,
        fields: fields.slice(0, 12),
        footer: { text: url ? 'Lien : ' + url : 'multisearch.st' },
      },
    };
  }, { usage: '<prénom> <nom> [année] [ville]', aliases: ['ms-social'] });

  O('osint-family', 'Construit l\'entourage familial et le foyer d\'une personne', async (ctx) => {
    const parsed = parseKv(ctx.argString);
    const kv = parsed.kv;
    const loose = parsed.loose;
    const pick = (...keys) => { for (const k of keys) if (kv[k]) return kv[k]; return ''; };
    let nom = pick('nom', 'lastname', 'last_name');
    let prenom = pick('prenom', 'firstname', 'first_name');
    if (!nom && !prenom && loose.length) {
      prenom = loose.shift();
      if (loose.length) nom = loose.shift();
    }
    if (!nom && !prenom) {
      return usageEmbed('Recherche famille — multisearch.st', [
        'Utilisation : ' + ctx.prefix + 'osint-family <prénom> <nom>',
        'Options : date=AAAA-MM-JJ, ville_naissance=..., ville=..., cp=..., profondeur=2, max=60',
      ]);
    }
    const params = {};
    if (nom) params.lastName = nom;
    if (prenom) params.firstName = prenom;
    const map = {
      date: 'birthDate', date_naissance: 'birthDate', birthdate: 'birthDate',
      ville_naissance: 'birthCity', birthcity: 'birthCity',
      ville: 'city', city: 'city',
      cp: 'postalCode', postal: 'postalCode',
      profondeur: 'depth', depth: 'depth',
      max: 'maxMembers', maxmembers: 'maxMembers',
    };
    for (const [k, v] of Object.entries(kv)) if (map[k]) params[map[k]] = v;
    params.depth = params.depth || '2';
    params.maxMembers = params.maxMembers || '60';
    let r;
    try {
      r = await osint.multisearchRequest('family', params, { timeoutMs: 45000 });
    } catch (err) {
      return { embed: { color: 0xEF4444, title: emoji.error + '  Recherche famille impossible', description: '> ' + String(err && err.message || err) } };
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
        author: { name: 'OSINT  •  multisearch.st', iconURL: ctx.client && ctx.client.user ? ctx.client.user.displayAvatarURL() : undefined },
        title: emoji.members + '  Entourage de ' + [prenom, nom].filter(Boolean).join(' '),
        description: lines.join('\n\n').slice(0, 4000),
        fields: fields.slice(0, 6),
        footer: { text: r.count + ' membre(s)  •  ' + (r.took_ms != null ? r.took_ms + ' ms' : 'recherche famille') },
      },
    };
  }, { usage: '<prénom> <nom> [date=...] [ville=...]', aliases: ['ms-family'] });

  O('osint-cat', 'Recherche multifiltre (nom, prénom, date, adresse, téléphone, email, NIR, IBAN, etc.) via multisearch.st', async (ctx) => {
    const params = buildSearchParams(ctx.argString);
    const parsed = parseKv(ctx.argString);
    const plaque = parsed.kv.plaque || parsed.kv.immatriculation || parsed.kv.immat;
    if (plaque && !params.q) params.q = plaque;
    const hasCriteria = Object.keys(params).some(k => !['limit', 'offset'].includes(k));
    if (!hasCriteria) {
      return usageEmbed('Recherche multifiltre — multisearch.st', [
        'Utilisation : ' + ctx.prefix + 'osint-cat nom=DUPONT prenom=JEAN date_naissance=1985-05-12',
        'Ou : ' + ctx.prefix + 'osint-cat nom=DUPONT prenom=JEAN ville=Paris cp=75001',
        'Critères : nom, prenom, date_naissance, adresse, ville, cp, telephone, email, pseudo, nir, iban, bic, vin, plaque, limite, page',
      ]);
    }
    let result;
    try {
      result = await osint.multisearchRequest('search', params, { timeoutMs: 45000 });
    } catch (err) {
      return { embed: { color: 0xEF4444, title: emoji.error + '  Recherche multifiltre impossible', description: '> ' + String(err && err.message || err) } };
    }
    const rows = Array.isArray(result && result.results) ? result.results : [];
    const total = result && result.total != null ? result.total : rows.length;
    const pages = result && result.pages != null ? result.pages : 1;
    const page = result && result.page != null ? result.page : 1;
    if (!rows.length) {
      return { embed: { color: 0xF59E0B, title: emoji.info + '  Aucun résultat', description: '> Aucune fiche pour ces critères sur multisearch.st.' + (result && result.relaxed ? '\n> Recherche élargie : ' + String(result.relaxed) : '') } };
    }
    const lines = rows.slice(0, 10).map(personLine);
    const criteria = Object.entries(params).filter(([k]) => !['limit', 'offset'].includes(k)).map(([k, v]) => k + '=' + v).join(', ').slice(0, 300);
    return {
      embed: {
        color: 0xF43F5E,
        author: { name: 'OSINT  •  multisearch.st', iconURL: ctx.client && ctx.client.user ? ctx.client.user.displayAvatarURL() : undefined },
        title: emoji.info + '  ' + rows.length + ' fiche(s) affichée(s) sur ' + total,
        description: lines.join('\n\n').slice(0, 4000),
        fields: [
          { name: emoji.stats + '  Page', value: page + ' / ' + Math.max(1, pages), inline: true },
          { name: emoji.ping + '  Durée', value: result && result.took_ms != null ? result.took_ms + ' ms' : '—', inline: true },
          { name: emoji.folder + '  Critères', value: criteria || '—', inline: true },
        ],
        footer: { text: 'Données publiques agrégées par multisearch.st' },
      },
    };
  }, { usage: 'nom=... prenom=... [date_naissance=...] [ville=...] [telephone=...] [email=...]', aliases: ['cat-search', 'catsearch', 'ms-cat'] });

  O('osint-cat-status', 'État public de catsearcher.st (santé, cache, en ligne)', async (ctx) => {
    let st;
    try {
      st = await osint.catsearcherStatus();
    } catch (err) {
      return { embed: { color: 0xEF4444, title: emoji.error + '  catsearcher.st injoignable', description: '> ' + String(err && err.message || err) } };
    }
    const health = st.health || {};
    const search = health.search || {};
    const cache = health.cache || {};
    const fields = [
      { name: emoji.online + '  En ligne', value: st.online != null ? '**' + st.online + '**' : 'Inconnu', inline: true },
      { name: emoji.ping + '  API', value: health.status ? '**' + health.status + '**' : 'Injoignable', inline: true },
      { name: emoji.folder + '  Cache', value: cache.size != null ? cache.size + ' / ' + (cache.maxSize || '?') + '  ·  ' + (cache.hitRate || '0%') + ' hit' : '—', inline: true },
    ];
    if (search.esSize != null || search.minCharsPerField != null) {
      fields.push({ name: emoji.stats + '  Moteur', value: 'min ' + (search.minCharsPerField != null ? search.minCharsPerField : '?') + ' car.  ·  taille ' + (search.esSize != null ? search.esSize : '?'), inline: true });
    }
    if (st.network && typeof st.network === 'object') {
      fields.push({ name: emoji.server + '  Boutique', value: st.network.maintenance ? 'Maintenance' : 'OK', inline: true });
    }
    return {
      embed: {
        color: 0x22C55E,
        title: emoji.server + '  catsearcher.st — état',
        description: '> Santé publique de l\'API catsearcher.st' + (st.errors && st.errors.length ? '\n> ' + emoji.warning + ' ' + st.errors.join(' · ').slice(0, 300) : ''),
        fields,
        footer: { text: health.timestamp || new Date().toISOString() },
      },
    };
  }, { aliases: ['cat-status'] });
};

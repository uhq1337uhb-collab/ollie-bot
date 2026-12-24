const fs = require('fs');
const path = require('path');

const APP_EMOJIS = require('../emojis/_application_emojis.json');
const EMOJI_DIR = path.join(__dirname, '..', 'emojis');
const API_BASE = 'https://discord.com/api/v10';
const UPLOAD_CONCURRENCY = 2;
const UPLOAD_MAX_ATTEMPTS = 6;

let cachedAssets = null;

function loadAssets() {
  if (cachedAssets) return cachedAssets;
  const assets = [];
  for (const [key, info] of Object.entries(APP_EMOJIS.emojis || {})) {
    let file = null;
    for (const ext of ['.png', '.gif']) {
      const candidate = path.join(EMOJI_DIR, key + ext);
      if (fs.existsSync(candidate)) { file = candidate; break; }
    }
    if (!file) continue;
    const buf = fs.readFileSync(file);
    const ext = path.extname(file).toLowerCase();
    const mime = ext === '.gif' ? 'image/gif' : 'image/png';
    assets.push({
      key,
      name: String(info.name || key),
      animated: !!info.animated,
      dataUri: 'data:' + mime + ';base64,' + buf.toString('base64'),
    });
  }
  cachedAssets = assets;
  return assets;
}

function markupOf(emoji) {
  const name = String(emoji.name || '');
  const id = String(emoji.id || '');
  if (!name || !id) return '';
  return (emoji.animated ? '<a:' : '<:') + name + ':' + id + '>';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function apiRequest(token, method, urlPath, body) {
  const res = await fetch(API_BASE + urlPath, {
    method,
    headers: {
      Authorization: 'Bot ' + token,
      'Content-Type': 'application/json',
      'User-Agent': 'DiscordBot (Supermacy, 1.0)',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
  return { status: res.status, ok: res.ok, data, headers: res.headers };
}

async function listApplicationEmojis(token, appId) {
  const res = await apiRequest(token, 'GET', '/applications/' + appId + '/emojis');
  if (!res.ok) return { ok: false, error: 'HTTP ' + res.status, status: res.status, items: [] };
  const raw = res.data;
  const items = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.items) ? raw.items : []);
  return { ok: true, items };
}

async function createApplicationEmoji(token, appId, asset) {
  let attempt = 0;
  while (attempt < UPLOAD_MAX_ATTEMPTS) {
    attempt++;
    const res = await apiRequest(token, 'POST', '/applications/' + appId + '/emojis', { name: asset.name, image: asset.dataUri });
    if (res.ok && res.data && res.data.id) return { ok: true, emoji: res.data };
    if (res.status === 429) {
      const retryAfter = Number(res.data && res.data.retry_after) || 1;
      await sleep(Math.min(15000, Math.max(500, retryAfter * 1000)));
      continue;
    }
    // 5xx passager : on retente avec un petit backoff, une 4xx (image/nom invalide) ne se retente pas.
    if (res.status >= 500 && attempt < UPLOAD_MAX_ATTEMPTS) {
      await sleep(1000 * attempt);
      continue;
    }
    return { ok: false, status: res.status, error: (res.data && res.data.message) ? String(res.data.message) : ('HTTP ' + res.status) };
  }
  return { ok: false, status: 429, error: 'Rate limit persistant' };
}

/**
 * Synchronise les emojis applicatifs sur l'application du bot client.
 * Les emojis deja presents (memes noms) sont reutilises ; les manquants sont uploades.
 * Renseigne client.__emojiMap (nom API -> markup <:nom:id>) et client.__emojiSync.
 */
async function ensureApplicationEmojis(client, options) {
  const opts = options || {};
  const log = typeof opts.log === 'function' ? opts.log : () => {};
  const appId = (client && client.user && client.user.id) || (client && client.application && client.application.id) || null;
  const token = opts.token || (client && client.token) || null;
  if (!appId || !token) {
    const res = { ok: false, total: 0, uploaded: 0, existing: 0, failed: 0, error: 'Client Discord incomplet', at: new Date().toISOString() };
    if (client) client.__emojiSync = res;
    return res;
  }
  const assets = loadAssets();
  let listed = await listApplicationEmojis(token, appId);
  for (let attempt = 0; !listed.ok && attempt < 2 && (listed.status === 429 || listed.status >= 500); attempt++) {
    await sleep(1000 * (attempt + 1));
    listed = await listApplicationEmojis(token, appId);
  }
  if (!listed.ok) {
    const res = { ok: false, total: assets.length, uploaded: 0, existing: 0, failed: assets.length, error: listed.error, at: new Date().toISOString() };
    if (client) client.__emojiSync = res;
    log('[EMOJI] liste impossible pour ' + appId + ': ' + listed.error);
    return res;
  }
  const byName = new Map();
  for (const emoji of listed.items) {
    if (emoji && emoji.name) byName.set(String(emoji.name).toLowerCase(), emoji);
  }
  // Carte partielle disponible immediatement : les commandes deja en ligne
  // peuvent utiliser les emojis presents sans attendre la fin des uploads.
  const partialMap = {};
  for (const emoji of byName.values()) {
    const markup = markupOf(emoji);
    if (markup) partialMap[String(emoji.name).toLowerCase()] = markup;
  }
  if (client) client.__emojiMap = partialMap;
  const existingCount = assets.filter((a) => byName.has(a.name.toLowerCase())).length;
  const missing = assets.filter((a) => !byName.has(a.name.toLowerCase()));
  const failures = [];
  let uploaded = 0;
  let cursor = 0;
  async function worker() {
    while (cursor < missing.length) {
      const asset = missing[cursor++];
      try {
        const created = await createApplicationEmoji(token, appId, asset);
        if (created.ok) {
          uploaded++;
          byName.set(asset.name.toLowerCase(), created.emoji);
          const createdMarkup = markupOf(created.emoji);
          if (createdMarkup && client) client.__emojiMap[asset.name.toLowerCase()] = createdMarkup;
        } else {
          failures.push({ name: asset.name, status: created.status || 0, error: created.error || 'erreur' });
        }
      } catch (err) {
        failures.push({ name: asset.name, status: 0, error: err && err.message ? err.message : String(err) });
      }
    }
  }
  const workers = [];
  for (let i = 0; i < Math.min(UPLOAD_CONCURRENCY, missing.length); i++) workers.push(worker());
  await Promise.all(workers);

  const map = {};
  for (const emoji of byName.values()) {
    if (!emoji || !emoji.name) continue;
    const markup = markupOf(emoji);
    if (markup) map[String(emoji.name).toLowerCase()] = markup;
  }
  if (client) {
    client.__emojiMap = map;
    client.__emojiSync = {
      ok: failures.length === 0,
      total: assets.length,
      uploaded,
      existing: existingCount,
      failed: failures.length,
      error: failures.length ? (failures.length + ' emoji(s) en echec') : null,
      at: new Date().toISOString(),
    };
  }
  log('[EMOJI] ' + appId + ' : ' + existingCount + ' deja presents, ' + uploaded + ' ajoutes' + (failures.length ? ', ' + failures.length + ' echec(s) (' + failures.slice(0, 3).map((f) => f.name + ':' + f.error).join(', ') + ')' : ''));
  return client ? client.__emojiSync : { ok: failures.length === 0, total: assets.length, uploaded, existing: existingCount, failed: failures.length, at: new Date().toISOString() };
}

module.exports = { ensureApplicationEmojis, loadAssets, markupOf, listApplicationEmojis };

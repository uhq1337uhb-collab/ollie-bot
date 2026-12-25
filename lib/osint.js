const crypto = require('crypto');
const WebSocket = require('ws');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const MS_WS_URL = 'wss://multisearch.st/ws';
const MS_ORIGIN = 'https://multisearch.st';

function leadingZeroBits(buf) {
  let bits = 0;
  for (const b of buf) {
    if (b === 0) { bits += 8; continue; }
    bits += Math.clz32(b) - 24;
    break;
  }
  return bits;
}

function solvePow(challenge, difficulty) {
  const diff = Math.max(1, Math.min(28, Number(difficulty) || 16));
  const prefix = Buffer.from(String(challenge) + ':', 'utf8');
  for (let nonce = 0; nonce < 50000000; nonce++) {
    const hash = crypto.createHash('sha256').update(prefix).update(String(nonce)).digest();
    if (leadingZeroBits(hash) >= diff) return nonce;
  }
  throw new Error('PoW introuvable');
}

/* Requete unique sur le WebSocket Multisearch (PoW SHA-256 + token). */
function multisearchRequest(method, params, options) {
  const opts = options || {};
  const timeoutMs = Math.max(5000, opts.timeoutMs || 45000);
  return new Promise((resolve, reject) => {
    let settled = false;
    let seq = 0;
    let verified = false;
    const sid = 'd_' + crypto.randomBytes(10).toString('hex');
    const ws = new WebSocket(MS_WS_URL, { headers: { 'User-Agent': UA, Origin: MS_ORIGIN } });
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch (e) { /* deja ferme */ }
      if (err) reject(err); else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error('Délai dépassé (multisearch.st)')), timeoutMs);
    ws.on('open', () => {});
    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(String(raw)); } catch (e) { return; }
      if (msg.type === 'challenge') {
        try { ws.send(JSON.stringify({ type: 'solve', nonce: solvePow(msg.challenge, msg.difficulty) })); }
        catch (err) { finish(err); }
        return;
      }
      if (msg.type === 'verified') {
        verified = true;
        seq += 1;
        ws.send(JSON.stringify({ id: seq, method, params: params || {}, sid }));
        return;
      }
      if (msg.type === 'error' && !verified) { finish(new Error(msg.message || msg.error || 'Erreur multisearch')); return; }
      if (msg.id != null && verified) {
        if (msg.ok === false) {
          const err = msg.error || {};
          const e = new Error(err.message || err.error || 'Requête refusée par multisearch');
          e.code = err.error || 'ms_error';
          finish(e);
          return;
        }
        finish(null, msg.result !== undefined ? msg.result : msg);
      }
    });
    ws.on('error', (err) => finish(new Error('Connexion multisearch impossible: ' + (err && err.message ? err.message : err))));
    ws.on('close', (code) => {
      if (!settled) finish(new Error('Connexion multisearch fermée (' + code + ')'));
    });
  });
}

async function multisearchHealth() {
  const res = await fetch(MS_ORIGIN + '/api/health', {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error('multisearch.st health HTTP ' + res.status);
  return res.json();
}

module.exports = {
  multisearchRequest,
  multisearchHealth,
  solvePow,
};

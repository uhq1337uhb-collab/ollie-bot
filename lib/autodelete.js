const AUTO_DELETE_MS = 2000;

/* Messages de refus / usage / erreur : on les laisse visibles. */
const FAILURE_PATTERNS = [
  /^Permission\b/i,
  /^Utilisation\s*:/i,
  /^Erreur\b/i,
  /^Membre introuvable\b/i,
  /^R[oô]le introuvable\b/i,
  /^Commande serveur uniquement\b/i,
  /^Tu ne peux pas\b/i,
  /^Je ne peux pas\b/i,
  /^Cette cible\b/i,
  /^Mon r[oô]le est trop bas\b/i,
  /^Ce membre\b/i,
  /^Ce r[oô]le\b/i,
  /^Cet utilisateur\b/i,
  /^Ce type de salon\b/i,
  /^Aucun message\b/i,
  /^Impossible\b/i,
  /^Dur[ée]e maximale\b/i,
  /^Seul le propri[ée]taire\b/i,
];

function isAutoDeleteSuccess(result) {
  if (result === null || result === undefined) return false;
  if (typeof result === 'string') {
    const text = result.trim();
    if (!text) return false;
    return !FAILURE_PATTERNS.some((re) => re.test(text));
  }
  if (typeof result === 'object') {
    if (typeof result.content === 'string' && !result.embed && !Array.isArray(result.embeds)) {
      return isAutoDeleteSuccess(result.content);
    }
    return true;
  }
  return false;
}

function scheduleMessageDelete(message, delayMs) {
  if (!message || typeof message.delete !== 'function') return null;
  const wait = Number.isFinite(Number(delayMs)) ? Math.max(0, Number(delayMs)) : AUTO_DELETE_MS;
  const timer = setTimeout(() => {
    try {
      Promise.resolve(message.delete()).catch(() => {});
    } catch (err) { /* message deja supprime */ }
  }, wait);
  if (timer && typeof timer.unref === 'function') timer.unref();
  return timer;
}

module.exports = { AUTO_DELETE_MS, isAutoDeleteSuccess, scheduleMessageDelete };

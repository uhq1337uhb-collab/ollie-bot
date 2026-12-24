const { AsyncLocalStorage } = require('async_hooks');

const storage = new AsyncLocalStorage();

function currentEmojiMap() {
  return storage.getStore() || null;
}

function runWithEmojiMap(map, fn) {
  return storage.run(map || null, fn);
}

function runWithClientEmojis(client, fn) {
  const map = client && client.__emojiMap ? client.__emojiMap : null;
  return storage.run(map, fn);
}

/** Retourne le markup propre au bot courant, sinon le markup par defaut. */
function resolveEmojiMarkup(defaultMarkup, name) {
  const map = storage.getStore();
  if (!map || !name) return defaultMarkup;
  const exact = map[name];
  if (typeof exact === 'string') return exact;
  const lower = map[String(name).toLowerCase()];
  return typeof lower === 'string' ? lower : defaultMarkup;
}

module.exports = { currentEmojiMap, runWithEmojiMap, runWithClientEmojis, resolveEmojiMarkup };

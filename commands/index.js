const registry = new Map();
const aliases = new Map();
const categoryCounts = new Map();

const api = {
  add(name, category, description, execute, opts = {}) {
    const key = String(name).toLowerCase();
    if (registry.has(key)) throw new Error('Commande en double: ' + key);
    if (aliases.has(key)) throw new Error('Alias en double: ' + key);
    registry.set(key, {
      name: key,
      category,
      description,
      execute,
      aliases: opts.aliases || [],
      usage: opts.usage || '',
      admin: !!opts.admin,
      autoDeleteMs: Number(opts.autoDeleteMs) || 0,
    });
    for (const a of (opts.aliases || [])) {
      const al = String(a).toLowerCase();
      if (registry.has(al) || aliases.has(al)) throw new Error('Alias en double: ' + al);
      aliases.set(al, key);
    }
    categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);
  },
  has(name) { return registry.has(name) || aliases.has(name); },
  list() { return [...registry.values()]; },
  categories() { return [...categoryCounts.entries()]; },
  total() { return registry.size; },
};

const MODULES = ['text', 'math', 'fun', 'utility', 'moderation', 'tickets', 'roles', 'economy', 'antiraid', 'lockurl', 'perms', 'owner', 'buyer', 'osint', 'misc'];

for (const file of MODULES) {
  const mod = require('./' + file + '.js');
  if (typeof mod !== 'function') throw new Error('Module invalide: ' + file);
  mod(api);
}

module.exports = {
  commands: registry,
  aliases,
  categories: categoryCounts,
  total: registry.size,
  list: () => [...registry.values()],
};

if (require.main === module) {
  console.log('Total commandes: ' + registry.size);
  for (const [cat, count] of categoryCounts) console.log(' - ' + cat + ': ' + count);
}

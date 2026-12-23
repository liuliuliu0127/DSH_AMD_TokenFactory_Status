// Copy this plugin folder into a dsh profile's node_modules (idempotent).
// Usage:  node install.cjs [profile] [destDir]
// Defaults: profile 'desktop', dest $DSH_HOME/profiles/<profile>/node_modules/dsh-amd-tokenfactory-status
// ($DSH_HOME defaults to ~/.dsh). Prefer the link install described in README.md.
const fs = require('fs'), os = require('os'), path = require('path');

const SRC = __dirname;
const profile = process.argv[2] || process.env.DSH_PROFILE || 'desktop';
const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
const DST = process.argv[3] || path.join(home, 'profiles', profile, 'node_modules', 'dsh-amd-tokenfactory-status');

// The repository root doubles as the plugin package; skip checkout-only dirs.
const SKIP = new Set(['.git', '.workbuddy', 'research']);
fs.mkdirSync(path.dirname(DST), { recursive: true });
fs.cpSync(SRC, DST, {
  recursive: true,
  filter: (src) => {
    const rel = path.relative(SRC, src);
    return !rel || !SKIP.has(rel.split(path.sep)[0]);
  },
});

for (const f of ['package.json', 'lib/index.js', 'lib/client.js']) {
  if (!fs.existsSync(path.join(DST, f))) throw new Error('missing after copy: ' + f);
}
console.log('installed to', DST);
console.log('files:', (function walk(d, p) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name), p + e.name + '/') : [p + e.name]);
})(DST, '').join(', '));

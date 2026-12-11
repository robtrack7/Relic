// The reference worlds for development: Ironshore (eleven sessions deep) and
// Blank (a first evening). Writes through the same repository port the app uses.
//
//   pnpm world:seed            seed every reference world that is still empty
//   pnpm world:reset ironshore delete that world and seed it again
//   pnpm world:reset all
//   pnpm world:reset ironshore --stage   Session 12 live, as Stage draws it
//
// Development only. Refuses to run with NODE_ENV=production, and never touches
// a world other than the two reference ids.
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

if (process.env.NODE_ENV === 'production') {
  console.error('world: refusing to seed or reset in production.');
  process.exit(1);
}

const root = path.resolve(__dirname, '..');
const appRequire = createRequire(path.join(root, 'package.json'));
const ts = appRequire('typescript');
const cache = new Map();
function load(filename) {
  filename = path.resolve(filename);
  if (!fs.existsSync(filename) || fs.statSync(filename).isDirectory()) {
    const candidates = ['.ts', '.tsx', '.js', '/index.ts'].map(ext => `${filename}${ext}`);
    const found = candidates.find(candidate => fs.existsSync(candidate));
    if (found) filename = found;
  }
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} };
  cache.set(filename, module);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const localRequire = name => name.startsWith('@/') ? load(path.join(root, name.slice(2))) : name.startsWith('.') ? load(path.resolve(path.dirname(filename), name)) : appRequire(name);
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return module.exports;
}

async function main() {
  const args = process.argv.slice(2);
  const stage = args.includes('--stage');
  const [command = 'seed', target = 'all'] = args.filter(arg => !arg.startsWith('--'));
  const { REFERENCE_WORLD_IDS, REFERENCE_WORLD_KEYS } = load(path.join(root, 'lib/fixtures/worlds/ids.ts'));
  const { seedWorld } = load(path.join(root, 'lib/fixtures/worlds/seed.ts'));
  const { IRONSHORE_WORLD } = load(path.join(root, 'lib/fixtures/worlds/ironshore/index.ts'));
  const { BLANK_WORLD } = load(path.join(root, 'lib/fixtures/worlds/blank.ts'));
  const { PostgresDeskRepository } = load(path.join(root, 'lib/world/postgres-store.ts'));
  const { db, closeDb } = load(path.join(root, 'lib/world/db.ts'));
  const { playIronshoreToStage } = load(path.join(root, 'lib/fixtures/worlds/ironshore/live.ts'));
  const fixtures = { ironshore: IRONSHORE_WORLD, blank: BLANK_WORLD };

  if (!['seed', 'reset'].includes(command)) throw new Error(`Unknown command "${command}". Use seed or reset.`);
  const keys = target === 'all' ? REFERENCE_WORLD_KEYS : [target];
  for (const key of keys) if (!REFERENCE_WORLD_KEYS.includes(key)) throw new Error(`Unknown world "${key}". Use ${REFERENCE_WORLD_KEYS.join(', ')} or all.`);

  const sql = db();
  const repo = PostgresDeskRepository.open(sql);
  try {
    for (const key of keys) {
      const world = REFERENCE_WORLD_IDS[key];
      if (command === 'reset') {
        await sql`delete from worlds where id = ${world}`;
      } else {
        const [{ count }] = await sql`select count(*)::int as count from world_objects where world_id = ${world}`;
        if (count > 0) { console.log(`${fixtures[key].name}: already seeded (${count} objects). Use world:reset ${key} to start again.`); continue; }
        await sql`delete from worlds where id = ${world}`;
      }
      const started = Date.now();
      const report = await seedWorld(repo, world, fixtures[key]);
      // --stage: Session 12 live at round 2 (Figma 65:509) instead of planned (64:69).
      if (stage && key === 'ironshore') await playIronshoreToStage(repo, world);
      console.log(`${fixtures[key].name}: ${report.entities} entities, ${report.fragments} fragments, ${report.relationships} relationships, ${report.cards} cards on the Desk, ${report.sessions} session(s), ${report.beats} beats · ${((Date.now() - started) / 1000).toFixed(1)}s`);
    }
  } finally {
    await closeDb();
  }
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exit(1); });

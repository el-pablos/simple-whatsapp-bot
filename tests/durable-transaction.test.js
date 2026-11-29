const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, writeFile, readFile, rm, mkdir, rename, readdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const database = require('../src/lib/database');
const cache = require('../src/lib/cache');
const tx = require('../src/lib/rpg-transaction');

async function fixture(t) {
  const base = database.basePath;
  const dir = await mkdtemp(path.join(tmpdir(), 'moonveil-tx-'));
  database.basePath = dir;
  const file = database.getFilePath('rpgUser');
  const read = () => readFile(file, 'utf8').then(JSON.parse);
  await writeFile(file, JSON.stringify({ alice: { money: 100 }, bob: { money: 100 } }), { mode: 0o600 });
  t.after(async () => {
    cache.invalidate(file);
    cache.writeQueue.delete(file);
    require('node:fs').unwatchFile(file);
    cache.fileWatchers.delete(file);
    database.basePath = base;
    await rm(dir, { recursive: true, force: true });
  });
  return { dir, file, read };
}

function deposit(name, amount) {
  return state => { state[name].money += amount; return state[name].money; };
}

test('durable transaction: disjoint player writes serialize on the same file', async t => {
  const f = await fixture(t);
  const results = await Promise.all([
    tx.atomic('rpgUser', ['alice'], 'disjoint-a', deposit('alice', 7)),
    tx.atomic('rpgUser', ['bob'], 'disjoint-b', deposit('bob', 19))
  ]);
  assert.deepEqual(results, [107, 119]);
  const persisted = await f.read();
  assert.deepEqual([persisted.alice.money, persisted.bob.money], [107, 119]);
});

test('durable transaction: concurrent duplicate and replay in a fresh process apply once', async t => {
  const f = await fixture(t);
  let calls = 0;
  const apply = state => { calls++; return deposit('alice', 7)(state); };
  const request = () => tx.atomic('rpgUser', ['alice'], 'restart-a', apply);
  assert.deepEqual(await Promise.all([request(), request()]), [107, 107]);
  assert.equal(calls, 1);
  assert.equal((await f.read()).alice.money, 107);
  const script = `
    const db = require('./src/lib/database');
    const tx = require('./src/lib/rpg-transaction');
    db.basePath = process.argv[1];
    tx.atomic('rpgUser', ['alice'], 'restart-a', () => { throw new Error('replayed body'); })
      .then(value => process.stdout.write(JSON.stringify(value)))
      .catch(error => { console.error(error); process.exitCode = 1; });`;
  const child = await promisify(execFile)(process.execPath, ['-e', script, f.dir], { cwd: path.join(__dirname, '..') });
  assert.equal(JSON.parse(child.stdout), 107);
  assert.equal((await f.read()).alice.money, 107);
});

test('durable transaction: real failed rename rejects, leaves prior snapshot, permits retry', async t => {
  const f = await fixture(t);
  const backup = `${f.file}.original`;
  const before = await f.read();
  const request = () => tx.atomic('rpgUser', ['alice'], 'rename-a', (state) => {
    if (state.alice.money === 100) {
      // Force a real kernel EISDIR/ENOTDIR at publish; leave original bytes intact.
      const sync = require('node:fs');
      if (!sync.existsSync(backup)) {
        sync.renameSync(f.file, backup);
        sync.mkdirSync(f.file);
      }
    }
    return deposit('alice', 7)(state);
  });
  await assert.rejects(request(), { code: /^(EISDIR|ENOTDIR|EEXIST)$/ });
  assert.deepEqual(JSON.parse(await readFile(backup, 'utf8')), before);
  assert.deepEqual((await readdir(f.dir)).sort(), [path.basename(f.file), path.basename(backup)].sort());
  await rm(f.file, { recursive: true });
  await rename(backup, f.file);
  assert.equal((await f.read()).alice.money, 100);
  assert.equal(await tx.atomic('rpgUser', ['alice'], 'rename-a', deposit('alice', 7)), 107);
  assert.equal((await f.read()).alice.money, 107);
});

test('durable transaction: mutator failure publishes neither draft nor receipt', async t => {
  const f = await fixture(t);
  const before = await readFile(f.file, 'utf8');
  const failure = new Error('invalid draft');
  await assert.rejects(tx.atomic('rpgUser', ['alice'], 'draft-a', state => {
    state.alice.money = 0;
    throw failure;
  }), error => error === failure);
  assert.equal(await readFile(f.file, 'utf8'), before);
  assert.equal(await tx.atomic('rpgUser', ['alice'], 'draft-a', deposit('alice', 5)), 105);
  assert.equal((await f.read()).alice.money, 105);
});

test('durable transaction: unreadable state is never replaced with defaults', async t => {
  const f = await fixture(t);
  await rm(f.file);
  await mkdir(f.file);
  await assert.rejects(tx.atomic('rpgUser', ['alice'], 'read-a', () => assert.fail('must not run mutation')), { code: 'EISDIR' });
  assert.deepEqual(await readdir(f.file), []);
});

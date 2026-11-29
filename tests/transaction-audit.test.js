const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, writeFile, readFile, rm, readdir } = require('node:fs/promises');
const fsSync = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const database = require('../src/lib/database');
const cache = require('../src/lib/cache');
const tx = require('../src/lib/rpg-transaction');
const rpg = require('../src/lib/rpg-engine');

const execFileAsync = promisify(execFile);
const NODE = process.execPath;

async function fixture(t) {
  const base = database.basePath;
  const dir = await mkdtemp(path.join(tmpdir(), 'moonveil-audit-'));
  database.basePath = dir;
  const file = database.getFilePath('rpgUser');
  const read = () => readFile(file, 'utf8').then(JSON.parse);
  await writeFile(file, JSON.stringify({ alice: { money: 100 }, bob: { money: 100 } }), { mode: 0o600 });
  t.after(async () => {
    for (const f of [file, database.getFilePath('rpgGuilds')]) {
      cache.invalidate(f);
      cache.writeQueue.delete(f);
      fsSync.unwatchFile(f);
      cache.fileWatchers.delete(f);
    }
    database.basePath = base;
    await rm(dir, { recursive: true, force: true });
  });
  return { dir, file, read };
}

function deposit(name, amount) {
  return state => { state[name].money += amount; return state[name].money; };
}

// 1. Crash mid-write: the temp draft is created and partially written, then the
//    write aborts (EIO). publish must reject, clean up the stranded partial
//    temp, and leave the committed snapshot byte-for-byte intact.
test('audit: crash mid-write — partial temp file rejected, original intact', async t => {
  const f = await fixture(t);
  const before = await readFile(f.file, 'utf8');
  const fsp = require('node:fs/promises');
  const realOpen = fsp.open;
  fsp.open = async function patchedOpen(target, flags, mode) {
    const handle = await realOpen.call(this, target, flags, mode);
    if (typeof target === 'string' && target.endsWith('.tmp') && flags === 'wx') {
      const realWriteFile = handle.writeFile.bind(handle);
      handle.writeFile = async (data) => {
        await realWriteFile(String(data).slice(0, 12), 'utf8'); // partial draft
        const err = new Error('simulated crash mid-write');
        err.code = 'EIO';
        throw err;
      };
    }
    return handle;
  };
  try {
    await assert.rejects(
      tx.atomic('rpgUser', ['alice'], 'crash-a', deposit('alice', 7)),
      err => err.code === 'EIO'
    );
  } finally {
    fsp.open = realOpen;
  }
  assert.equal(await readFile(f.file, 'utf8'), before, 'committed snapshot untouched');
  const entries = await readdir(f.dir);
  assert.ok(entries.every(e => !e.endsWith('.tmp')), 'stranded partial temp cleaned up');
});

// 2. Commit uncertain: the temp is written and rename succeeds, but the post-
//    rename directory fsync (durability gate) fails. The engine must surface
//    COMMIT_UNCERTAIN OR preserve the original — never a blind success.
test('audit: commit uncertain — dir sync failure after rename yields COMMIT_UNCERTAIN', async t => {
  const f = await fixture(t);
  const before = await readFile(f.file, 'utf8');
  const fsp = require('node:fs/promises');
  const realOpen = fsp.open;
  let sabotagedDir = false;
  fsp.open = async function patchedOpen(target, flags, mode) {
    const handle = await realOpen.call(this, target, flags, mode);
    if (typeof target === 'string' && target === path.dirname(f.file)) {
      const realSync = handle.sync ? handle.sync.bind(handle) : null;
      handle.sync = async () => {
        if (sabotagedDir) {
          const err = new Error('simulated fsync failure (disk full)');
          err.code = 'EIO';
          throw err;
        }
        return realSync ? realSync() : undefined;
      };
    }
    return handle;
  };
  let errCode = null;
  try {
    sabotagedDir = true;
    await tx.atomic('rpgUser', ['alice'], 'uncertain-a', deposit('alice', 7));
  } catch (err) {
    errCode = err.code;
  } finally {
    fsp.open = realOpen;
    sabotagedDir = false;
  }
  const afterRaw = await readFile(f.file, 'utf8');
  const uncertain = errCode === 'COMMIT_UNCERTAIN';
  const originalPreserved = afterRaw === before;
  assert.ok(errCode !== null, 'commit failure must surface an error');
  assert.ok(uncertain || originalPreserved,
    'must report COMMIT_UNCERTAIN or preserve original data');
});

// 3. Receipt persistence across restart: tx.atomic with a txId records a receipt
//    on disk; a FRESH node process calling tx.atomic with the SAME txId returns
//    the cached result WITHOUT executing fn.
test('audit: receipt survives restart — fresh process returns cached result, fn not run', async t => {
  const f = await fixture(t);
  const txId = 'restart-receipt-a';
  let calls = 0;
  const result = await tx.atomic('rpgUser', ['alice'], txId, state => {
    calls++;
    return deposit('alice', 42)(state);
  });
  assert.equal(result, 142);
  assert.equal(calls, 1);
  assert.equal((await f.read()).alice.money, 142);
  const script = `
    const db = require('./src/lib/database');
    const tx = require('./src/lib/rpg-transaction');
    db.basePath = process.argv[1];
    tx.atomic('rpgUser', ['alice'], ${JSON.stringify(txId)}, () => {
      throw new Error('receipt replayed body — should be cached');
    })
      .then(value => process.stdout.write(JSON.stringify(value)))
      .catch(error => { console.error(error); process.exitCode = 1; });
  `;
  const child = await execFileAsync(NODE, ['-e', script, f.dir], { cwd: path.join(__dirname, '..') });
  assert.equal(JSON.parse(child.stdout), 142, 'fresh process returned cached receipt result');
  assert.equal((await f.read()).alice.money, 142, 'money unchanged after replay');
});

// 4. Concurrent same-player: three concurrent tx.atomic calls mutating the SAME
//    player's money serialize with no lost update — final = initial + sum(deltas).
test('audit: concurrent same-player writes — no lost update', async t => {
  const f = await fixture(t);
  const initial = 100;
  const deltas = [7, 13, 29];
  const expected = initial + deltas.reduce((a, b) => a + b, 0);
  const results = await Promise.all(
    deltas.map((d, i) => tx.atomic('rpgUser', ['alice'], `concurrent-${i}`, deposit('alice', d)))
  );
  assert.equal(results.length, deltas.length, 'all concurrent calls settled');
  assert.ok(results.every(r => typeof r === 'number'), 'every call returned a balance');
  assert.equal((await f.read()).alice.money, expected, 'final balance = initial + sum(deltas)');
});

// 5. Guild mutation via rpg.mutate: creating a guild inside mutate() persists it
//    into meta.guilds within the single rpg-user snapshot.
test('audit: guild mutation persists into meta.guilds', async t => {
  const f = await fixture(t);
  const guildId = 'guild-moonveil';
  await rpg.mutate('guild-create-a', (state, meta) => {
    const guilds = meta.guilds ||= {};
    guilds[guildId] = {
      name: 'Moonveil Knights',
      leader: 'alice',
      members: ['alice', 'bob'],
      treasury: 0,
      createdAt: Date.now(),
    };
    return { ok: true, guildId };
  });
  const persisted = await f.read();
  assert.ok(persisted[tx.META], 'meta block exists');
  assert.equal(persisted[tx.META].schema, 1, 'schema version persisted');
  assert.ok(persisted[tx.META].guilds, 'guilds map persisted');
  assert.deepEqual(persisted[tx.META].guilds[guildId].name, 'Moonveil Knights');
  assert.deepEqual(persisted[tx.META].guilds[guildId].members, ['alice', 'bob']);
});

// 6. Marketplace listing via rpg.mutate: selling an item creates a listing
//    persisted into meta.listings within the single rpg-user snapshot.
test('audit: marketplace listing persists into meta.listings', async t => {
  const f = await fixture(t);
  await rpg.mutate('inv-seed-a', state => {
    state.alice.inventory.sword = 2;
    return { ok: true };
  });
  const listingId = 'listing-001';
  await rpg.mutate('market-sell-a', (state, meta) => {
    const player = state.alice;
    if (!player.inventory?.sword || player.inventory.sword < 1) {
      return tx.unchanged({ ok: false, reason: 'no-item' });
    }
    player.inventory.sword -= 1;
    if (player.inventory.sword <= 0) delete player.inventory.sword;
    const listings = meta.listings ||= {};
    listings[listingId] = {
      seller: 'alice',
      item: 'sword',
      qty: 1,
      price: 2500,
      status: 'open',
      createdAt: Date.now(),
    };
    return { ok: true, listingId, price: 2500 };
  });
  const persisted = await f.read();
  assert.ok(persisted[tx.META].listings, 'listings map persisted');
  assert.equal(persisted[tx.META].listings[listingId].seller, 'alice');
  assert.equal(persisted[tx.META].listings[listingId].item, 'sword');
  assert.equal(persisted[tx.META].listings[listingId].price, 2500);
  assert.equal(persisted[tx.META].listings[listingId].status, 'open');
  assert.equal(persisted.alice.inventory.sword, 1, 'seller inventory decremented');
});

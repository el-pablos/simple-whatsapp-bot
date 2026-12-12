const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const { bundle, message, stop } = require('./support/jadibot-jail');
const { acquireLock } = require('../src/lib/rental-lock');
const { hash } = require('../src/lib/rental-orders');
const phones = ['12025550121@s.whatsapp.net', '12025550122@s.whatsapp.net'];
function ctxFor(base, i) {
  return { dir: path.join(base, hash(phones[i])), generation: String(i + 1).repeat(32), phoneJid: phones[i] };
}
const control = (child, ctx, type, extra = {}) => child.send({ type, generation: ctx.generation, ...extra });

async function bringUp(launch, ctx) {
  const lock = await acquireLock(ctx.dir, '0');
  let child;
  try { child = await launch(ctx, lock.fd); }
  finally { await lock.close(); }
  const code = message(child, 'code');
  control(child, ctx, 'start', { phoneJid: ctx.phoneJid, allowPairing: true });
  assert.equal((await code).code, 'TESTPAIR');
  const ready = message(child, 'ready');
  control(child, ctx, 'fixture-link', { phoneJid: ctx.phoneJid });
  assert.equal((await ready).phoneJid, ctx.phoneJid);
  const serving = message(child, 'serving');
  control(child, ctx, 'serve'); await serving;
  const enabled = message(child, 'enabled');
  control(child, ctx, 'enable', { expiresAt: Date.now() + 60000 }); await enabled;
  return child;
}

test('two genuine jailed processes cannot read each other or main, but serve commands with private paths', async t => {
  const modulePath = path.resolve(__dirname, '../src/lib/jadibot-sandbox.js');
  assert.ok(require('node:fs').existsSync(modulePath), 'OS worker isolation belum ada');
  const { createLauncher } = require(modulePath);
  const { dir, root } = await bundle(t);
  const main = path.join(dir, 'main-only.txt');
  await fs.writeFile(main, 'synthetic main data', { mode: 0o600 });
  const ctx = [0, 1].map(i => ctxFor(dir, i));
  const launch = createLauncher(root);
  const live = [];
  t.after(async () => { await Promise.all(live.map((child, i) => stop(child, ctx[i]))); });
  for (let i = 0; i < 2; i++) live.push(await bringUp(launch, ctx[i]));
  for (let i = 0; i < 2; i++) {
    const lockPath = ctx[i].dir;
    await assert.rejects(acquireLock(lockPath, '0'), { code: 'RENTAL_LOCK_UNAVAILABLE' });
    await fs.writeFile(path.join(ctx[i].dir, '.env'), 'RENTAL_GOPAY=synthetic-do-not-load\n', { mode: 0o644 });
    const out = message(live[i], 'fixture-report');
    control(live[i], ctx[i], 'fixture-check', { value: `tenant-only-${i}`, paths: [main, path.join(ctx[1-i].dir, 'auth/auth.json'), '/proc/1/root/state/auth/auth.json'] });
    const { report } = await out;
    assert.deepEqual(report.isolation, [true, true, true]);
    assert.equal(report.immutable, true);
    assert.equal(report.leased, true);
    assert.equal(report.tenant, true);
    assert.notEqual(report.uid, 0);
    assert.equal(report.envClean, true);
    assert.equal(report.dataPath, '/state/data');
    assert.equal(report.media, `tenant-only-${i}`);
    assert.equal(report.tmp, true);
    assert.equal(report.reports.filter(x => /pong/i.test(x || '')).length, 1);
    assert.equal(report.reports.length, 2); // ping + denial from .help; no hidden command or fromMe dispatch
    assert.match(report.reports.join('\n'), /Tidak ada bantuan/);
    const schedules = await fs.readFile(path.join(ctx[i].dir, 'data/schedules.json'), 'utf8');
    assert.deepEqual(JSON.parse(schedules), { fixture: `tenant-only-${i}` });
    const auth = await fs.readFile(path.join(ctx[i].dir, 'auth/auth.json'), 'utf8');
    assert.doesNotMatch(auth, /TESTPAIR|FIXTURE-QR/);
    assert.match(auth, new RegExp(phones[i]));
  }
  await stop(live[0], ctx[0]);
  assert.equal(live[1].exitCode, null);
  assert.equal(await fs.readFile(main, 'utf8'), 'synthetic main data');

  // Reuse the authenticated synthetic session from the first tenant, but
  // put it under a different actual parent so parent death is not simulated.
  const host = fork(path.join(__dirname, 'support/jadibot-parent.js'), [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  const dead = once(host, 'exit');
  t.after(async () => { if (host.exitCode === null && host.signalCode === null) host.kill('SIGKILL'); await dead; });
  const ready = message(host, 'host-ready');
  host.send({ root, ctx: ctx[0] });
  await ready;
  await assert.rejects(acquireLock(ctx[0].dir, '0'), { code: 'RENTAL_LOCK_UNAVAILABLE' });
  host.kill('SIGKILL');
  assert.deepEqual(await dead, [null, 'SIGKILL']);
  const deadline = Date.now() + 4000;
  for (;;) {
    try { const lock = await acquireLock(ctx[0].dir, '0'); await lock.close(); break; }
    catch (error) { if (error.code !== 'RENTAL_LOCK_UNAVAILABLE' || Date.now() >= deadline) throw error; await sleep(25); }
  }
  assert.equal(live[1].exitCode, null);
  const lease = await acquireLock(ctx[0].dir, '0');
  const recovered = await launch(ctx[0], lease.fd);
  await lease.close();
  try {
    const ready = message(recovered, 'ready');
    control(recovered, ctx[0], 'start', { phoneJid: ctx[0].phoneJid, allowPairing: false });
    await ready;
    const serving = message(recovered, 'serving');
    control(recovered, ctx[0], 'serve'); await serving;
    const enabled = message(recovered, 'enabled');
    control(recovered, ctx[0], 'enable', { expiresAt: Date.now() + 700 }); await enabled;
    const closed = message(recovered, 'closed');
    const exit = once(recovered, 'exit');
    assert.equal((await closed).reason, 'EXPIRED');
    assert.deepEqual(await exit, [0, null]);
  } finally { await stop(recovered, ctx[0]); }
  const freed = await acquireLock(ctx[0].dir, '0');
  await freed.close();
  assert.equal(live[1].exitCode, null);
  assert.equal(await fs.readFile(main, 'utf8'), 'synthetic main data');
});

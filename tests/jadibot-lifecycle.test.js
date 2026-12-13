const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter, once } = require('node:events');
const { createOrders, hash } = require('../src/lib/rental-orders');

const buyer = '12025550121@s.whatsapp.net', second = '12025550122@s.whatsapp.net', reviewer = '12025550123@s.whatsapp.net';
const now = 1797030000000;
const day = 86400000;
async function make(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mv-lifecycle-'));
  const db = createOrders({ dir, approverJid: reviewer, capacity: 2 });
  const mod = path.join(__dirname, '../src/lib/jadibot-supervisor.js');
  assert.ok(require('node:fs').existsSync(mod), 'supervisor JadiBot belum ada');
  const { createSupervisor } = require(mod);
  const events = [], children = [];
  let time = now;
  const create = () => createSupervisor({ storage: db, dir, clock: () => time,
    launch(ctx, fd) {
      const worker = new EventEmitter();
      Object.assign(worker, { ctx, fd, messages: [], connected: true,
        send(message, cb) { worker.messages.push(message); cb?.(); if (message.type === 'stop') worker.kill(); },
        kill() { if (worker.connected) { worker.connected = false; worker.emit('exit', null, 'SIGKILL'); } }
      });
      children.push(worker);
      return worker;
    },
    sendCode: async (row, code) => events.push(['code', row.buyerJid, code]),
    onActive: async row => events.push(['active', row.id]),
    now: () => time
  });
  const supervisor = create();
  t.after(async () => { await supervisor.stopAll(); await fs.rm(dir, { recursive: true, force: true }); });
  async function paid(who = buyer, refs = 'TEST-TRX-001', aliases = [who]) {
    const order = await db.createOrder({ kind: 'jadibot', buyerJid: who, buyerIds: aliases, packageId: '01', accountId: hash('fixture-account'), now });
    await db.recordProof({ id: order.id, buyerJid: who, media: Buffer.from('fixture'), mime: 'image/png', sourceId: 'm', now });
    await db.confirmOrder({ id: order.id, buyerJid: who, now });
    return (await db.reviewOrder({ id: order.id, approverJid: reviewer, decision: 'approve', verifiedRef: refs, now })).order;
  }
  async function emit(c, type, fields = {}) {
    c.emit('message', { type, generation: c.ctx.generation, ...fields });
    await supervisor.idle();
  }
  return { supervisor, db, events, children, paid, emit, dir, time(n) { time = n; } };
}

test('only one launch per lease; stale/duplicate IPC cannot publish a code or restart the term', async t => {
  const f = await make(t), o = await f.paid();
  await Promise.all([f.supervisor.start(o.id, { allowPairing: true }), f.supervisor.start(o.id, { allowPairing: true })]);
  assert.equal(f.children.length, 1);
  const [c] = f.children;
  await f.emit(c, 'code', { code: 'FAKECODE', generation: 'old' });
  assert.deepEqual(f.events, []);
  await f.emit(c, 'code', { code: 'FAKECODE' });
  await f.emit(c, 'code', { code: 'TOOMANY!' });
  assert.deepEqual(f.events, [['code', buyer, 'FAKECODE']]);
  assert.equal((await f.db.getOrder(o.id)).activatedAt, undefined);
  await f.emit(c, 'ready', { phoneJid: buyer });
  await f.emit(c, 'ready', { phoneJid: buyer });
  await f.emit(c, 'serving');
  await f.emit(c, 'serving');
  await f.emit(c, 'enabled');
  await f.emit(c, 'enabled');
  assert.equal((await f.db.getOrder(o.id)).expiresAt, now + 7 * day);
  assert.deepEqual(f.events.at(-1), ['active', o.id]);
  assert.equal(f.events.filter(e => e[0] === 'active').length, 1);
});

test('foreign identity is denied; LID-only never opens a worker without trusted PN', async t => {
  const f = await make(t), o = await f.paid();
  const lid = await f.paid('12025550122@lid', 'TEST-TRX-002');
  assert.equal(await f.supervisor.start(lid.id, { allowPairing: true }), 'IDENTITY_REQUIRED');
  await f.supervisor.start(o.id, { allowPairing: true });
  await f.emit(f.children[0], 'ready', { phoneJid: second });
  assert.equal((await f.db.getOrder(o.id)).fulfillment, 'needs_retry');
  assert.equal((await f.db.getOrder(o.id)).activatedAt, undefined);
  assert.deepEqual(f.events, []);
});

test('worker logout racing exit keeps the terminal reason and never schedules a reconnect', async t => {
  const f = await make(t), o = await f.paid();
  await f.supervisor.start(o.id, { allowPairing: true });
  const [child] = f.children;
  await f.emit(child, 'ready', { phoneJid: buyer });
  await f.emit(child, 'serving');
  await f.emit(child, 'enabled');
  child.emit('message', { type: 'closed', generation: child.ctx.generation, reason: 'LOGGED_OUT' });
  child.kill();
  await f.supervisor.idle();
  const stored = await f.db.getOrder(o.id);
  assert.equal(stored.serviceReason, 'LOGGED_OUT');
  assert.equal(stored.fulfillment, 'needs_retry');
  assert.equal(stored.expiresAt, now + 7 * day);
  await f.supervisor.recover();
  assert.equal(f.children.length, 1);
  assert.equal(await f.supervisor.start(o.id), 'MANUAL_RETRY');
});

test('transient connection loss relaunches the saved session without re-pairing or resetting its term', async t => {
  const f = await make(t), order = await f.paid();
  await f.supervisor.start(order.id, { allowPairing: true });
  const before = f.children[0];
  for (const [type, fields] of [['ready', { phoneJid: buyer }], ['serving'], ['enabled']]) await f.emit(before, type, fields);
  const active = await f.db.getOrder(order.id);
  assert.equal(active.fulfillment, 'active');
  assert.equal(active.expiresAt, now + 7 * day);
  f.time(now + day);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await f.emit(before, 'closed', { reason: 'CONNECTION_LOST' });
  await f.supervisor.idle();
  assert.equal(before.connected, false);
  assert.equal(f.children.length, 1);
  assert.equal((await f.db.getOrder(order.id)).fulfillment, 'needs_retry');
  t.mock.timers.tick(1000);
  await f.supervisor.idle();
  assert.equal(f.children.length, 2);
  const after = f.children[1];
  assert.equal(after.ctx.dir, before.ctx.dir);
  assert.notEqual(after.ctx.generation, before.ctx.generation);
  assert.equal(after.messages[0].allowPairing, false);
  await f.emit(after, 'code', { code: 'TESTCODE' });
  assert.deepEqual(f.events, [['active', order.id]]);
  for (const [type, fields] of [['ready', { phoneJid: buyer }], ['serving'], ['enabled']]) await f.emit(after, type, fields);
  const resumed = await f.db.getOrder(order.id);
  assert.equal(resumed.fulfillment, 'active');
  assert.equal(resumed.activatedAt, active.activatedAt);
  assert.equal(resumed.expiresAt, active.expiresAt);
});

test('logout/relink retains expiry; revocation and expiry stop their worker without reconnect', async t => {
  const f = await make(t), a = await f.paid(), b = await f.paid(second, 'TEST-TRX-002');
  await f.supervisor.start(a.id, { allowPairing: true });
  const first = f.children[0];
  await f.emit(first, 'ready', { phoneJid: buyer });
  await f.emit(first, 'serving');
  await f.emit(first, 'enabled');
  await f.emit(first, 'closed', { reason: 'LOGGED_OUT' });
  first.kill();
  await f.supervisor.idle();
  assert.equal((await f.db.getOrder(a.id)).fulfillment, 'needs_retry');
  assert.equal((await f.db.getOrder(a.id)).expiresAt, now + 7 * day);
  await f.supervisor.recover();
  assert.equal(f.children.length, 1);
  f.time(now + day);
  await f.supervisor.retry(a.id, [buyer], buyer);
  await f.emit(f.children.at(-1), 'ready', { phoneJid: buyer });
  await f.emit(f.children.at(-1), 'serving');
  await f.emit(f.children.at(-1), 'enabled');
  assert.equal((await f.db.getOrder(a.id)).expiresAt, now + 7 * day);
  await f.supervisor.start(b.id, { allowPairing: true });
  await f.emit(f.children.at(-1), 'ready', { phoneJid: second });
  await f.emit(f.children.at(-1), 'serving');
  await f.supervisor.revoke(b.id);
  assert.equal((await f.db.getOrder(b.id)).fulfillment, 'revoked');
  assert.equal(f.children.at(-1).messages.at(-1).type, 'stop');
  f.time(now + 8 * day);
  await f.supervisor.tick();
  assert.equal((await f.db.getOrder(a.id)).fulfillment, 'expired');
  const count = f.children.length;
  await f.supervisor.recover();
  assert.equal(f.children.length, count);
});

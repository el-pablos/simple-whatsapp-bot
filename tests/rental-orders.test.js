const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const alice = '12025550101@s.whatsapp.net';
const bob = '12025550102@s.whatsapp.net';
const reviewer = '12025550103@s.whatsapp.net';
const group = '120363000000000001@g.us';
const accountId = 'a'.repeat(64);
const now = 1750294800000;
const day = 86400000;

async function fixture(t, capacity = 2) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mv-orders-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const modulePath = path.resolve(__dirname, '../src/lib/rental-orders.js');
  assert.ok(require('node:fs').existsSync(modulePath), 'durable order store belum ada');
  const { createOrders } = require(modulePath);
  const open = () => createOrders({ dir, capacity, approverJid: reviewer });
  const input = { kind: 'sewa', buyerJid: alice, buyerIds: [alice], groupJid: group, packageId: '7', accountId, now };
  return { dir, open, order: open(), input, modulePath };
}
const proof = { media: Buffer.from('synthetic proof already validated by the boundary'), mime: 'image/png', sourceId: 'fixture-upload-1' };
async function submitted(store, input) {
  const o = await store.createOrder(input);
  await store.recordProof({ id: o.id, buyerJid: o.buyerJid, ...proof, now });
  return store.confirmOrder({ id: o.id, buyerJid: o.buyerJid, now });
}
const review = (store, id, verifiedRef, approverJid = reviewer) => store.reviewOrder({ id, decision: 'approve', verifiedRef, approverJid, now });

test('single file writer across processes reserves only one Sewa for a group', async t => {
  const f = await fixture(t);
  const program = 'const [module,dir,raw]=process.argv.slice(1); require(module).createOrders({dir}).createOrder(JSON.parse(raw)).then(x=>console.log(x.id),e=>{console.log(e.code); process.exitCode=2})';
  const run = input => promisify(execFile)(process.execPath, ['-e', program, f.modulePath, f.dir, JSON.stringify(input)]).then(r => r.stdout.trim(), e => e.stdout.trim());
  const rows = await Promise.all([run(f.input), run({ ...f.input, buyerJid: bob, buyerIds: [bob] })]);
  assert.equal(rows.filter(x => /^MV-SW-/.test(x)).length, 1);
  assert.equal(rows.filter(x => x === 'GROUP_CHECKOUT_PENDING').length, 1);
  const [o] = await f.open().list();
  assert.equal(o.price, 5000);
  assert.equal(o.days, 7);
  assert.equal(o.accountId, accountId);
  assert.equal(o.groupJid, group);
  assert.equal((await f.open().list()).length, 1);
});

test('proof/confirm is actor bound; replay reserves only one owner notice and cannot replace proof', async t => {
  const { order, input, open } = await fixture(t);
  const o = await order.createOrder(input);
  await assert.rejects(order.confirmOrder({ id: o.id, buyerJid: alice, now }), { code: 'PROOF_REQUIRED' });
  await assert.rejects(order.recordProof({ id: o.id, buyerJid: bob, ...proof, now }), { code: 'ORDER_NOT_FOUND' });
  await order.recordProof({ id: o.id, buyerJid: alice, ...proof, now });
  const clicks = await Promise.all([order, open(), open()].map(s => s.confirmOrder({ id: o.id, buyerJid: alice, now })));
  assert.deepEqual(clicks.map(x => x.payment), ['review', 'review', 'review']);
  await assert.rejects(order.recordProof({ id: o.id, buyerJid: alice, ...proof, sourceId: 'second', now }), { code: 'PROOF_LOCKED' });
  const persisted = await open().getOrder(o.id);
  assert.equal(persisted.proof.sourceId, proof.sourceId);
  assert.equal(persisted.notice.status, 'queued');
  assert.deepEqual(await order.readProof(persisted.proof), proof.media);
});

test('review cannot be overridden, and verified refs are one-use per account, even after expiry', async t => {
  const f = await fixture(t);
  const a = await submitted(f.order, f.input);
  await assert.rejects(review(f.order, a.id, 'TRX-0001', bob), { code: 'FORBIDDEN' });
  await assert.rejects(review(f.order, a.id, ''), { code: 'INVALID_REFERENCE' });
  const outcomes = await Promise.all([review(f.order, a.id, 'TRX-0001'), review(f.open(), a.id, 'TRX-0001')]);
  assert.equal(outcomes.filter(x => x.changed).length, 1);
  await assert.rejects(f.order.reviewOrder({ id: a.id, approverJid: reviewer, decision: 'reject', now }), { code: 'ALREADY_DECIDED' });
  await f.order.markActive({ id: a.id, activationKey: a.id, activatedAt: now, expiresAt: now + 7 * day, now: now + 8 * day });
  assert.equal((await f.open().getOrder(a.id)).fulfillment, 'expired');
  const b = await submitted(f.order, { ...f.input, buyerJid: bob, buyerIds: [bob], groupJid: '120363000000000002@g.us' });
  await assert.rejects(review(f.order, b.id, 'trx-0001'), { code: 'REFERENCE_USED' });
  await f.order.reviewOrder({ id: b.id, approverJid: reviewer, decision: 'reject', now });
  const c = await submitted(f.order, { ...f.input, buyerJid: bob, buyerIds: [bob], groupJid: '120363000000000003@g.us', accountId: 'b'.repeat(64) });
  assert.equal((await review(f.order, c.id, 'TRX-0001')).order.payment, 'verified');
});

test('a mismatched alias does not open a second payable checkout for the same known phone', async t => {
  const { order, input } = await fixture(t);
  const phone = alice;
  const first = await order.createOrder({ ...input, kind: 'jadibot', packageId: '01', buyerIds: [phone, '1500061@lid'] });
  await assert.rejects(order.createOrder({ ...input, kind: 'jadibot', packageId: '02', buyerIds: [phone, '1500062@lid'] }),
    { code: 'IDENTITY_CONFLICT' });
  assert.deepEqual((await order.list()).map(x => x.id), [first.id]);
  assert.equal((await order.getOrder(first.id)).price, 5000);
});

test('JadiBot reservation happens before payment details; only empty drafts release at TTL', async t => {
  const f = await fixture(t, 1);
  const input = { ...f.input, kind: 'jadibot', groupJid: undefined, packageId: '02' };
  const a = await f.order.createOrder(input);
  assert.equal(a.price, 20000);
  assert.equal(a.days, 30);
  const b = { ...input, buyerJid: bob, buyerIds: [bob] };
  await assert.rejects(f.open().createOrder(b), { code: 'CAPACITY_FULL' });
  const next = await f.open().createOrder({ ...b, now: a.draftExpiresAt + 1 });
  await assert.rejects(f.order.recordProof({ id: a.id, buyerJid: alice, ...proof, now: a.draftExpiresAt + 1 }), { code: 'DRAFT_EXPIRED' });
  await f.order.recordProof({ id: next.id, buyerJid: bob, ...proof, now: next.createdAt });
  await assert.rejects(f.open().createOrder({ ...input, now: next.draftExpiresAt + day }), { code: 'CAPACITY_FULL' });
  assert.equal((await f.open().getOrder(next.id)).proof.sourceId, proof.sourceId);
});

test('durable send intent survives restart; ambiguous claim never automatically sends again', async t => {
  const f = await fixture(t);
  const o = await submitted(f.order, f.input);
  const [a, b] = await Promise.all([f.order.claimSend(o.id, 'notice', reviewer), f.open().claimSend(o.id, 'notice', reviewer)]);
  assert.equal([a, b].filter(Boolean).length, 1);
  await f.open().recoverSends();
  assert.equal((await f.open().getOrder(o.id)).notice.status, 'uncertain');
  assert.equal(await f.open().claimSend(o.id, 'notice', reviewer), null);
  await f.order.finishSend(o.id, 'notice', 'fixture-relay');
  let latest = await f.open().getOrder(o.id);
  assert.equal(latest.notice.status, 'relayed');
  assert.equal(latest.notice.deliveredAt, undefined);
  await f.order.noteDelivery(bob, 'fixture-relay', now);
  assert.equal((await f.open().getOrder(o.id)).notice.deliveredAt, undefined);
  await f.order.noteDelivery(reviewer, 'fixture-relay', now);
  latest = await f.open().getOrder(o.id);
  assert.equal(latest.notice.deliveredAt, now);
  assert.equal(await f.open().claimSend(o.id, 'notice', reviewer), null);
});

test('corrupt order state fails closed without replacing bytes', async t => {
  const f = await fixture(t);
  const file = path.join(f.dir, 'orders.json');
  await fs.writeFile(file, '{ damaged');
  await assert.rejects(f.order.createOrder(f.input), { code: 'INVALID_ORDER_STORE' });
  assert.equal(await fs.readFile(file, 'utf8'), '{ damaged');
});

test('orphan and replaced images are swept, but confirmed proof is preserved after restart', async t => {
  const f = await fixture(t);
  const o = await f.order.createOrder(f.input);
  await f.order.recordProof({ id: o.id, buyerJid: alice, ...proof, now });
  const initial = (await f.order.getOrder(o.id)).proof;
  await f.order.recordProof({ id: o.id, buyerJid: alice, ...proof, sourceId: 'second', now });
  const ready = await f.order.confirmOrder({ id: o.id, buyerJid: alice, now });
  const filename = 'b'.repeat(32) + '.proof';
  await fs.writeFile(path.join(f.dir, filename), 'interrupted publish', { mode: 0o600 });
  await f.open().collectProofs();
  await assert.rejects(f.open().readProof(initial), { code: 'ENOENT' });
  await assert.rejects(fs.stat(path.join(f.dir, filename)), { code: 'ENOENT' });
  assert.deepEqual(await f.open().readProof(ready.proof), proof.media);
  assert.equal((await fs.stat(path.join(f.dir, ready.proof.handle))).mode & 0o777, 0o600);
});

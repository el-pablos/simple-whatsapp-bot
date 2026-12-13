const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const { execFile } = require('node:child_process');
const { setup } = require('./support/rental-fixture');
const sewa = require('../src/lib/sewa');
const config = require('../config');
const { hash } = require('../src/lib/rental-orders');
const day = 86400000;
const run = promisify(execFile);
function allowLeave(t) {
  const before = config.sewaAutoLeave;
  config.sewaAutoLeave = true;
  t.after(() => { config.sewaAutoLeave = before; });
}
const orderInput = (f, actor = f.member, group = f.group) => ({
  kind: 'sewa', buyerJid: actor, buyerIds: [actor], groupJid: group, packageId: '7', accountId: hash('test-account')
});
async function verified(f, input = orderInput(f), ref = 'TEST-TXN-0001') {
  const o = await f.store.createOrder(input);
  await f.store.recordProof({ id: o.id, buyerJid: o.buyerJid, media: Buffer.from('synthetic'), mime: 'image/png', sourceId: 'test-image' });
  await f.store.confirmOrder({ id: o.id, buyerJid: o.buyerJid });
  return (await f.store.reviewOrder({ id: o.id, approverJid: f.owner, decision: 'approve', verifiedRef: ref })).order;
}
const sewaProgram = `const [dir, method, args]=process.argv.slice(1); require('./src/lib/database').basePath=dir;
require('./src/lib/sewa')[method](...JSON.parse(args)).then(x=>{console.log(JSON.stringify(x));process.exit(0)},e=>{console.error(e.code);process.exit(1)})`;
const child = (f, method, ...args) => run(process.execPath, ['-e', sewaProgram, f.dir, method, JSON.stringify(args)], { cwd: path.join(__dirname, '..') });

test('manual Sewa mutations in different processes preserve both rows durably, including stacked expiry', async t => {
  const f = await setup(t);
  const second = '120363000000000002@g.us';
  const calls = await Promise.all([child(f, 'add', f.group, 7), child(f, 'add', second, 30), child(f, 'add', f.group, 7)]);
  assert.equal(calls.length, 3);
  const state = await f.read('sewa'); // no cache flush; all writers exited
  assert.equal(Object.keys(state).length, 2);
  assert.equal(state[f.group].expired - state[f.group].addedAt, 14 * day);
  assert.equal(state[second].expired - state[second].addedAt, 30 * day);
});

test('write-behind cannot overwrite a Sewa entitlement, and a failed publish leaves the old bytes', async t => {
  const f = await setup(t);
  const file = path.join(f.dir, 'sewa.json');
  const original = JSON.stringify({ [f.group]: { expired: Date.now() + day, addedAt: Date.now() } });
  await fs.writeFile(file, original, { mode: 0o600 });
  const db = require('../src/lib/database');
  assert.throws(() => db.save('sewa', {}), /durable/i);
  const rename = fs.rename;
  t.mock.method(fs, 'rename', async (from, to) => {
    if (to === file) throw Object.assign(Error('simulated EIO'), { code: 'EIO' });
    return rename(from, to);
  });
  await assert.rejects(sewa.add(f.group, 7), { code: 'EIO' });
  await f.flush();
  assert.equal(await fs.readFile(file, 'utf8'), original);
});

test('fresh process committed entitlement before markActive; reconnect recovers the exact persisted term once', async t => {
  const f = await setup(t);
  const o = await verified(f);
  const start = Date.now();
  const program = sewaProgram.replace('console.log(JSON.stringify(x));process.exit(0)', "process.kill(process.pid, 'SIGKILL')");
  await assert.rejects(run(process.execPath, ['-e', program, f.dir, 'activateOrder', JSON.stringify([f.group, { orderId: o.id, days: o.days, now: start }])],
    { cwd: path.join(__dirname, '..') }), { signal: 'SIGKILL' });
  assert.deepEqual((await f.read('sewa'))[f.group].orderReceipts[o.id], { activatedAt: start, expiresAt: start + 7 * day });
  assert.equal((await f.store.getOrder(o.id)).fulfillment, 'needs_retry');
  await f.event('connection.update', { connection: 'open' });
  await f.event('connection.update', { connection: 'open' });
  const ent = (await f.read('sewa'))[f.group];
  assert.equal(ent.expired, start + 7 * day);
  assert.deepEqual(ent.orderReceipts[o.id], { activatedAt: start, expiresAt: start + 7 * day });
  assert.equal((await f.store.getOrder(o.id)).fulfillment, 'active');
  const slips = f.sent.filter(m => m.text?.includes('𝗣𝗔𝗬𝗠𝗘𝗡𝗧  𝗦𝗟𝗜𝗣'));
  assert.equal(slips.length, 1);
  assert.equal(slips[0].jid, f.member);
});

test('boot relays a durably activated checkout invoice when the buyer has left, without releasing their slip', async t => {
  const f = await setup(t);
  const previous = { sewaBillingOwnerJid: config.sewaBillingOwnerJid, sewaInvoiceAdmins: config.sewaInvoiceAdmins };
  Object.assign(config, { sewaBillingOwnerJid: f.owner, sewaInvoiceAdmins: [`${f.group}=${f.admin}`] });
  t.after(() => Object.assign(config, previous));
  const o = await verified(f);
  const start = Date.now();
  const crash = sewaProgram.replace('console.log(JSON.stringify(x));process.exit(0)', "process.kill(process.pid, 'SIGKILL')");
  await assert.rejects(run(process.execPath, ['-e', crash, f.dir, 'activateOrder', JSON.stringify([f.group, {
    orderId: o.id, days: o.days, now: start, invoice: true
  }])], { cwd: path.join(__dirname, '..') }), { signal: 'SIGKILL' });
  const term = { activatedAt: start, expiresAt: start + 7 * day };
  const pending = (await f.read('sewa'))[f.group];
  assert.deepEqual(pending.orderReceipts[o.id], term);
  assert.equal(pending.activationInvoices[o.id].recipients, null);
  const original = f.sock.groupMetadata;
  let present = false;
  t.mock.method(f.sock, 'groupMetadata', async jid => {
    const m = await original.call(f.sock, jid);
    if (!present) m.participants = m.participants.filter(p => p.id !== f.member);
    return m;
  });
  const invoices = () => f.sent.filter(m => m.text?.startsWith('Invoice Aktivasi Sewa\n'));
  const slips = () => f.sent.filter(m => m.text?.includes('𝗣𝗔𝗬𝗠𝗘𝗡𝗧  𝗦𝗟𝗜𝗣'));
  // An invoice draft by itself, or one with a different expiry than the receipt, is not activation evidence.
  for (const orderReceipts of [{}, { [o.id]: { ...term, expiresAt: term.expiresAt + 1 } }]) {
    await f.seed('sewa', { [f.group]: { ...pending, orderReceipts } });
    await f.event('connection.update', { connection: 'open' });
    assert.equal(invoices().length, 0);
    assert.equal((await f.read('sewa'))[f.group].activationInvoices[o.id].recipients, null);
  }
  await f.seed('sewa', { [f.group]: pending });
  await f.event('connection.update', { connection: 'open' });
  await f.event('connection.update', { connection: 'open' });
  assert.deepEqual(invoices().map(m => m.jid).sort(), [f.owner, f.admin].sort());
  assert.ok(invoices().every(m => m.text.includes(pending.activationInvoices[o.id].ref) && m.text.endsWith('Status: AKTIF')));
  assert.equal(slips().length, 0);
  assert.equal((await f.store.getOrder(o.id)).fulfillment, 'needs_retry');
  const active = (await f.read('sewa'))[f.group];
  assert.deepEqual(active.orderReceipts[o.id], term);
  assert.equal(active.expired, term.expiresAt);
  assert.deepEqual(Object.values(active.activationInvoices[o.id].recipients).map(x => x.status), ['relayed', 'relayed']);
  present = true;
  await f.event('connection.update', { connection: 'open' });
  assert.equal((await f.store.getOrder(o.id)).fulfillment, 'active');
  assert.deepEqual(slips().map(m => m.jid), [f.member]);
  assert.equal(invoices().length, 2);
  assert.deepEqual((await f.read('sewa'))[f.group], active);
});

test('expired recovery never re-adds days even if cleanup removes group row', async t => {
  const f = await setup(t);
  allowLeave(t);
  const o = await verified(f), start = Date.now() - 8 * day;
  await child(f, 'activateOrder', f.group, { orderId: o.id, days: o.days, now: start });
  await f.event('connection.update', { connection: 'open' });
  const latest = await f.store.getOrder(o.id);
  assert.equal(latest.fulfillment, 'expired');
  assert.equal(latest.expiresAt, start + 7 * day);
  assert.equal((await f.read('sewa'))[f.group], undefined);
  await f.send(`.sewa lanjut ${o.id}`, { chat: f.member });
  assert.equal((await f.read('sewa'))[f.group], undefined);
  assert.equal(f.sent.filter(m => m.text?.includes('𝗣𝗔𝗬𝗠𝗘𝗡𝗧  𝗦𝗟𝗜𝗣')).length, 0);
});

test('ambiguous groupLeave preserves record; later fresh membership proves leave or allows retry', async t => {
  const f = await setup(t);
  allowLeave(t);
  config.rental.sewa = false;
  config.rental.jadibot = false;
  const previous = { expired: Date.now() - day, addedAt: Date.now() - 8 * day };
  await f.seed('sewa', { [f.group]: previous });
  const groupMetadata = f.sock.groupMetadata;
  let present = true, attempts = 0;
  t.mock.method(f.sock, 'groupLeave', async () => { attempts++; throw Error('ambiguous leave'); });
  t.mock.method(f.sock, 'groupMetadata', async id => {
    const g = await groupMetadata(id);
    return present ? g : { ...g, participants: g.participants.filter(p => p.id !== f.bot) };
  });
  await f.event('connection.update', { connection: 'open' });
  assert.equal((await f.read('sewa'))[f.group].expired, previous.expired);
  assert.equal(attempts, 1);
  present = false;
  await f.event('connection.update', { connection: 'open' });
  assert.equal((await f.read('sewa'))[f.group], undefined);
  assert.equal(attempts, 1);
});

test('cleanup retains the expired row when fresh metadata cannot relate LIDs to the main PN', async t => {
  const f = await setup(t);
  allowLeave(t);
  const prior = { expired: Date.now() - day, addedAt: Date.now() - 8 * day };
  await f.seed('sewa', { [f.group]: prior });
  let proven = false;
  t.mock.method(f.sock, 'groupMetadata', async id => ({ id, announce: false, participants: [{ id: '1500007@lid', ...(proven && { jid: f.other }) }] }));
  await f.event('connection.update', { connection: 'open' });
  assert.deepEqual((await f.read('sewa'))[f.group], prior);
  assert.equal(f.calls.filter(c => c[0] === 'groupLeave').length, 0);
  proven = true;
  await f.event('connection.update', { connection: 'open' });
  assert.equal((await f.read('sewa'))[f.group], undefined);
});

test('fresh boot with checkout OFF preserves expired membership without explicit leave permission and recovers paid Sewa', async t => {
  const f = await setup(t, { open: false });
  const paid = await verified(f), start = Date.now();
  const expiredGroup = '120363000000000049@g.us';
  await child(f, 'activateOrder', f.group, { orderId: paid.id, days: paid.days, now: start });
  const before = await f.read('sewa');
  const expired = { expired: start - day, addedAt: start - 8 * day };
  await f.seed('sewa', { ...before, [expiredGroup]: expired });
  config.rental.sewa = false;
  config.rental.jadibot = false;
  await f.event('connection.update', { connection: 'open' });
  assert.deepEqual(f.calls.filter(c => c[0] === 'groupLeave'), []);
  assert.deepEqual((await f.read('sewa'))[expiredGroup], expired);
  assert.equal((await f.read('sewa'))[f.group].expired, start + paid.days * day);
  const o = await f.store.getOrder(paid.id);
  assert.equal(o.payment, 'verified');
  assert.equal(o.fulfillment, 'active');
  assert.equal(o.expiresAt, start + paid.days * day);
  assert.equal(o.slip.status, 'relayed');
  assert.equal(o.slip.deliveredAt, undefined);
  const slips = f.sent.filter(m => m.text?.includes('𝗣𝗔𝗬𝗠𝗘𝗡𝗧  𝗦𝗟𝗜𝗣'));
  assert.equal(slips.length, 1);
  assert.equal(slips[0].jid, f.member);
  await f.send('.sewa');
  assert.match(f.sent.at(-1).text, /Cara sewa/);
});

test('cleanup re-reads expiry after another process renews the same group', async t => {
  const f = await setup(t);
  await f.seed('sewa', { [f.group]: { expired: Date.now() - day, addedAt: Date.now() - 8 * day } });
  const [candidate] = await sewa.expired();
  await child(f, 'add', f.group, 30);
  let attempts = 0;
  await sewa.cleanupExpired(candidate.jid, async () => { attempts++; return true; });
  assert.equal(attempts, 0);
  assert.equal(sewa.daysLeft(await sewa.get(f.group)) >= 29, true);
});

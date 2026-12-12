const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { proto } = require('@whiskeysockets/baileys');
const fixture = require('./support/chat-fixture');
const config = require('../config');
const { createOrders } = require('../src/lib/rental-orders');

const account = { id: 'gopay', label: 'GoPay', number: '12025550114', holder: 'Nama Fixture' };
async function setup(t) {
  const launchTenant = Object.assign(() => assert.fail('Checkout selection must not start a worker'), { check: async () => {} });
  const f = await fixture(t, { launchTenant });
  f.sock.relayMessage = async (jid, message, { messageId }) => {
    f.sent.push({ jid, message: proto.Message.decode(proto.Message.encode(message).finish()), messageId });
  };
  const before = config.rental;
  config.rental = { sewa: true, jadibot: true, approverJid: f.owner, capacity: 2, accounts: [account, { ...account, id: 'bca', label: 'BCA', number: '0000000000' }] };
  t.after(() => { config.rental = before; });
  return { ...f, store: createOrders({ dir: path.join(f.dir, '.rental') }) };
}
const buttons = r => r.message?.viewOnceMessage?.message?.interactiveMessage?.nativeFlowMessage?.buttons || [];
const token = (out, label) => out.flatMap(buttons).map(b => JSON.parse(b.buttonParamsJson)).find(b => b.display_text === label)?.id;
const body = out => out.map(m => m.text || '').join('\n');
const tap = (f, id, chat = f.member) => f.send('', { chat, message: proto.Message.fromObject({ interactiveResponseMessage: { nativeFlowResponseMessage: { name: 'quick_reply', paramsJson: JSON.stringify({ id }) } } }) });

// The production dispatcher handles groups, DM, and decoding; only WA is fake.
test('Sewa group never gets a cross-chat quote or payment details; buyer selects product in DM', async t => {
  const f = await setup(t);
  const out = await f.send('.sewa');
  const group = out.filter(m => m.jid === f.group);
  assert.match(body(group), /Sewa Bot Moonveil/);
  assert.doesNotMatch(body(group), /12025550114|MV-SW|Nama Fixture/);
  const dm = out.filter(m => m.jid === f.member);
  assert.ok(dm.length);
  assert.ok(dm.every(m => !m.options?.quoted));
  const id = token(dm, '7 · 7 hari');
  assert.ok(id);
  await tap(f, id, f.other);
  assert.deepEqual(await f.store.list(), []);
  const methods = await tap(f, id);
  const method = token(methods, 'GoPay');
  assert.ok(method);
  const selected = await tap(f, method);
  assert.match(body(selected), /GoPay/);
  const rows = await f.store.list();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].buyerJid, f.member);
  assert.equal(rows[0].groupJid, f.group);
  assert.equal(rows[0].price, 5000);
  assert.match(body(selected), /12025550114/);
  assert.doesNotMatch(JSON.stringify(rows), /12025550114|Nama Fixture/);
  const pending = await f.send('.sewa ' + f.group, { chat: f.member });
  assert.match(body(pending), new RegExp(rows[0].id));
  await tap(f, id);
  assert.equal((await f.store.list()).length, 1);
});

test('JadiBot numeric fallback needs its own DM context; unknown and malformed actions fall through', async t => {
  const f = await setup(t);
  await f.send('02', { chat: f.member });
  await tap(f, '.acc other');
  await f.send('', { chat: f.member, message: { interactiveResponseMessage: { nativeFlowResponseMessage: { paramsJson: '{' } } } });
  assert.deepEqual(await f.store.list(), []);
  const out = await f.send('.jadibot', { chat: f.member });
  assert.match(body(out), /5\.000/);
  assert.match(body(out), /20\.000/);
  const quote = m => ({ stanzaId: `reply-${f.sent.indexOf(m) + 1}` });
  const methods = await f.send('02', { chat: f.member, quoted: quote(out.find(m => m.text)) });
  await f.send('1', { chat: f.member, quoted: quote(methods.find(m => m.text)) });
  const [o] = await f.store.list();
  assert.equal(o.kind, 'jadibot');
  assert.equal(o.days, 30);
  assert.equal(o.price, 20000);
});

test('DM Sewa requires exact group, buyer membership and main post permissions', async t => {
  const f = await setup(t);
  assert.match(body(await f.send('.sewa', { chat: f.member })), /ID grup/);
  let entries = [{ id: f.member }, { id: f.bot }];
  let announce = true, down = false;
  t.mock.method(f.sock, 'groupMetadata', async id => {
    if (down) throw Error('fixture offline');
    return { id, subject: 'Nama grup fixture', participants: entries, announce };
  });
  const cmd = '.sewa ' + f.group;
  assert.match(body(await f.send(cmd, { chat: f.member })), /belum bisa diverifikasi/i);
  entries = [{ id: f.bot, admin: 'admin' }];
  assert.match(body(await f.send(cmd, { chat: f.member })), /belum bisa diverifikasi/i);
  down = true;
  assert.match(body(await f.send(cmd, { chat: f.member })), /belum bisa diverifikasi/i);
  down = false;
  announce = false;
  entries = [{ id: '171@lid', jid: f.member }, { id: f.bot }];
  const allowed = await f.send(cmd, { chat: '171@lid', key: { senderPn: f.member } });
  assert.match(body(allowed), /Nama grup fixture/);
  assert.ok(allowed.every(m => m.jid === '171@lid'));
});

test('no configured separate approver and failed DM never expose a transfer instruction in the group', async t => {
  const f = await setup(t);
  config.rental.approverJid = f.bot;
  assert.match(body(await f.send('.sewa')), /Cara sewa/);
  config.rental.approverJid = f.owner;
  const original = f.sock.sendMessage;
  t.mock.method(f.sock, 'sendMessage', async (jid, ...args) => {
    if (!jid.endsWith('@g.us')) throw Error('fixture no DM');
    return original(jid, ...args);
  });
  const out = await f.send('.sewa');
  assert.ok(out.every(m => m.jid === f.group));
  assert.match(body(out), /DM Moonveil/);
  assert.doesNotMatch(body(out), /12025550114|Nama Fixture/);
});

test('canonical slip fills exactly six fields and sanitizes only the inserted name', async () => {
  const file = path.join(__dirname, '../src/lib/rental-copy.js');
  assert.ok(require('node:fs').existsSync(file), 'renderer slip belum ada');
  const { renderSlip } = require(file);
  const golden = (await fs.readFile(path.join(__dirname, 'fixtures/moonveil-payment-slip.txt'), 'utf8')).trimEnd();
  const order = { id: 'MV-JB-000000000001', buyerName: 'Fio\n\u202e', kind: 'jadibot', label: '1 minggu', price: 5000,
    fulfillment: 'active', activatedAt: Date.UTC(2026, 11, 12, 4, 29, 25) };
  assert.deepEqual(Buffer.from(renderSlip(order)), Buffer.from(golden));
  assert.deepEqual(Buffer.from(renderSlip({ ...order, id: 'MV-SW-000000000002', kind: 'sewa', label: '60 hari', price: 20000 })),
    Buffer.from(golden.replace('JadiBot · 1 minggu', 'Sewa Bot · 60 hari').replace('MV-JB-000000000001', 'MV-SW-000000000002').replace('Rp5.000','Rp20.000')));
  assert.throws(() => renderSlip({ ...order, fulfillment: 'needs_retry' }));
});

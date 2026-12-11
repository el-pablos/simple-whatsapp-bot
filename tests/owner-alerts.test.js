const test = require('node:test');
const assert = require('node:assert/strict');
const { setImmediate: tick } = require('node:timers/promises');
const fixture = require('./support/chat-fixture');

// The upsert listener, command loader and handler are real; only delivery fails.
test('a rejected command sends a plain owner DM and a safe unquoted user reply', async t => {
  const f = await fixture(t);
  const send = f.sock.sendMessage.bind(f.sock);
  t.mock.method(f.sock, 'sendMessage', async (jid, body, options) => {
    if (body.text.includes('pong')) throw new Error('fixture-error-detail');
    return send(jid, body, options);
  });
  const logs = [];
  for (const method of ['log', 'error']) t.mock.method(console, method, (...args) => logs.push(args.map(String).join(' ')));
  await f.send('.ping fixture-input');
  await tick();
  const dm = f.sent.filter(m => m.jid === f.owner);
  assert.deepEqual(dm, [{ jid: f.owner, text: 'Gangguan bot: perintah gagal (ping).', options: undefined }]);
  const publicReplies = f.sent.filter(m => m.jid !== f.owner);
  assert.deepEqual(publicReplies, [{ jid: f.group, text: '❌ Perintah gagal. Coba lagi nanti.', options: undefined }]);
  assert.doesNotMatch(logs.join('\n'), /fixture-input|fixture-error-detail/);
});

test('handled provider failures notify; ordinary usage and unknown commands do not', async t => {
  const f = await fixture(t);
  f.time(Date.now() + 600_000);
  await f.send('.unknown');
  await f.send('.coin');
  await f.send('.broadcast');
  await tick();
  assert.ok(!f.sent.some(m => m.jid === f.owner));
  t.mock.method(require('axios'), 'get', async () => { throw new Error('fixture-provider-detail'); });
  await f.send('.gempa');
  await tick();
  assert.ok(f.sent.some(m => m.jid === f.owner && m.text === 'Gangguan bot: perintah gagal (gempa).'));
  assert.doesNotMatch(JSON.stringify(f.sent), /fixture-provider-detail/);
});

test('process listeners ignore reasons and retain fatal exit semantics', async t => {
  const { EventEmitter } = require('node:events');
  const { installProcessErrorHandlers } = require('../index');
  const events = new EventEmitter(), stops = [], reports = [], logs = [];
  t.mock.method(console, 'error', (...args) => logs.push(args.join(' ')));
  installProcessErrorHandlers(events, kind => reports.push(kind), async code => stops.push(code));
  events.emit('unhandledRejection', { message: 'fixture-detail' });
  assert.deepEqual(stops, []);
  events.emit('uncaughtException', new Error('fixture-detail'));
  await tick();
  assert.deepEqual(reports, ['rejection', 'fatal']);
  assert.deepEqual(stops, [1]);
  assert.doesNotMatch(logs.join('\n'), /fixture-detail/);
});

test('only an explicitly configured private owner is eligible', async t => {
  const f = await fixture(t);
  const config = require('../config');
  const { ownerDestination } = require('../src/lib/owner-alerts');
  config.ownerJids = [f.group, 'status@broadcast', '12@newsletter', 'bad:1@lid'];
  assert.equal(ownerDestination(), null);
  config.ownerJids.push('201:2@lid', f.owner);
  assert.equal(ownerDestination(), '201@lid');
  config.ownerNumber = '203';
  assert.equal(ownerDestination(), '203@s.whatsapp.net');
});

test('throttle and dedup use failure class, not input or delivery success', async t => {
  const f = await fixture(t);
  const { createOwnerAlerts } = require('../src/lib/owner-alerts');
  let time = 1000;
  const alerts = createOwnerAlerts({ now: () => time });
  let attempts = 0;
  const sock = { sendMessage() { attempts++; throw new Error('fixture-detail'); } };
  alerts.open(sock);
  await alerts.report('command', 'ping');
  await alerts.report('fatal');
  assert.equal(attempts, 1);
  time += 10_000;
  await alerts.report('command', 'ping');
  assert.equal(attempts, 1);
  await alerts.report('rejection');
  assert.equal(attempts, 2);
  time += 300_000;
  await alerts.report('command', 'ping');
  assert.equal(attempts, 3);
  alerts.close(sock);
  time += 300_000;
  await alerts.report('fatal');
  assert.equal(attempts, 3);
  alerts.open(f.sock);
  await alerts.report('fatal', undefined, sock);
  assert.equal(f.sent.length, 0);
});

test('hung send has a deadline, no accumulating retries; new socket recovers', async t => {
  const f = await fixture(t);
  const { createOwnerAlerts } = require('../src/lib/owner-alerts');
  let time = 1000, attempts = 0, reject;
  const alerts = createOwnerAlerts({ now: () => time, timeoutMs: 10 });
  alerts.open({ sendMessage() { attempts++; return new Promise((_, r) => { reject = r; }); } });
  await alerts.report('fatal');
  assert.equal(attempts, 1);
  time += 600_000;
  for (let i = 0; i < 100; i++) alerts.report('command', `cmd${i}`);
  assert.equal(attempts, 1);
  alerts.open(f.sock);
  await alerts.report('rejection');
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].jid, f.owner);
  reject(new Error('late fixture failure'));
  await tick();
});

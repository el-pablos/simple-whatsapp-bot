const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');

const target = '120363000000000071@g.us';

test('invalid timezone degrades the banner date line, not the whole banner or origin reply', async t => {
  const f = await fixture(t);
  const config = require('../config');
  const previous = config.timezone;
  config.timezone = 'Asia/Jakarta';
  config.sewaBillingOwnerJid = f.owner;
  config.sewaInvoiceAdmins = [];
  t.after(() => { config.timezone = previous; });
  t.mock.method(f.sock, 'groupMetadata', async () => ({
    id: target, subject: 'Fixture', announce: false,
    participants: [{ id: f.bot, admin: 'admin' }, { id: f.owner, admin: 'admin' }]
  }));
  const out = await f.send(`.sewaadd ${target} 7`, { sender: f.owner, id: 'tz-test' });
  const banners = out.filter(m => m.jid === target && m.text?.includes('*Sewa Aktif*'));
  assert.equal(banners.length, 1);
  assert.match(banners[0].text, /Sewa Aktif/);
  assert.match(banners[0].text, /7 hari/);
  assert.ok(out.some(m => m.jid === f.group && m.text === '✅ Sewa aktif: paket 7 hari.'));
  config.timezone = 'Invalid/Zone';
  const out2 = await f.send(`.sewaadd ${target} 30`, { sender: f.owner, id: 'tz-invalid' });
  const banners2 = out2.filter(m => m.jid === target && m.text?.includes('*Sewa Aktif*'));
  assert.equal(banners2.length, 1);
  assert.match(banners2[0].text, /Sewa Aktif/);
  assert.match(banners2[0].text, /30 hari/);
  assert.ok(out2.some(m => m.jid === f.group && m.text === '✅ Sewa aktif: paket 30 hari.'));
  const state = await f.read('sewa');
  assert.ok(state[target].expired > Date.now());
});

test('origin reply is not blocked indefinitely by a hanging group banner send', async t => {
  const f = await fixture(t);
  const config = require('../config');
  config.sewaBillingOwnerJid = f.owner;
  config.sewaInvoiceAdmins = [];
  t.mock.method(f.sock, 'groupMetadata', async () => ({
    id: target, subject: 'Fixture', announce: false,
    participants: [{ id: f.bot, admin: 'admin' }, { id: f.owner, admin: 'admin' }]
  }));
  const original = f.sock.sendMessage.bind(f.sock);
  let bannerStarted = false;
  t.mock.method(f.sock, 'sendMessage', async (jid, body, opts) => {
    if (jid === target && body.text?.includes('*Sewa Aktif*')) {
      bannerStarted = true;
      return new Promise(() => {});
    }
    return original(jid, body, opts);
  });
  const start = Date.now();
  const out = await f.send(`.sewaadd ${target} 7`, { sender: f.owner, id: 'hang-test' });
  const elapsed = Date.now() - start;
  assert.ok(bannerStarted);
  assert.ok(elapsed < 8000, `origin reply took ${elapsed}ms`);
  assert.ok(out.some(m => m.jid === f.group && m.text === '✅ Sewa aktif: paket 7 hari.'));
  const state = await f.read('sewa');
  assert.ok(state[target].expired > Date.now());
});

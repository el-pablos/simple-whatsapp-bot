const test = require('node:test');
const assert = require('node:assert/strict');
const { proto } = require('@whiskeysockets/baileys');
const config = require('../config');
const { setup, output, quote } = require('./support/rental-fixture');

test('JadiBot OFF refuses new checkout and discards existing DM choices without reserving or pairing', async t => {
  let capacityChecks = 0, launches = 0;
  const launchTenant = Object.assign(() => { launches++; throw Error('fixture must not launch'); }, {
    async check() { capacityChecks++; }
  });
  const f = await setup(t, { launchTenant });
  const fromGroup = () => f.send('.jadibot', { sender: f.member });
  const fromDm = () => f.send('.jadibot', { chat: f.member });
  function assertClosed(out, chat) {
    assert.equal(out.length, 1);
    assert.equal(out[0].jid, chat);
    assert.match(out[0].text, /Checkout JadiBot belum dibuka/);
  }

  config.rental.jadibot = false;
  assertClosed(await fromGroup(), f.group);
  assertClosed(await fromDm(), f.member);
  assert.equal(capacityChecks, 0);
  assert.deepEqual(await f.store.list(), []);

  config.rental.jadibot = true;
  const menu = await fromDm();
  const fallback = output(menu, /Pilihan Paket/, f.member);
  assert.ok(fallback);
  const card = menu.find(m => m.jid === f.member && m.message);
  const [button] = card.message.viewOnceMessage.message.interactiveMessage.nativeFlowMessage.buttons;
  assert.ok(JSON.parse(button.buttonParamsJson).id.endsWith(':01'));
  assert.equal(capacityChecks, 1);

  config.rental.jadibot = false;
  const tap = await f.send('', { chat: f.member, message: proto.Message.fromObject({ interactiveResponseMessage: {
    nativeFlowResponseMessage: { name: 'quick_reply', paramsJson: button.buttonParamsJson }
  } }) });
  assert.deepEqual(tap, []);
  assert.deepEqual(await f.send('01', { chat: f.member, quoted: quote(fallback) }), []);
  assertClosed(await fromDm(), f.member);
  assert.deepEqual(await f.store.list(), []);
  assert.equal(capacityChecks, 1);
  assert.equal(launches, 0);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const chatFixture = require('./support/chat-fixture');

function first(replies) {
  assert.equal(replies.length, 1);
  return replies[0];
}

test('dispatcher: nested live message parses uppercase alias, skips history and self messages', async t => {
  const f = await chatFixture(t);
  for (const options of [{ type: 'append' }, { fromMe: true }, { chat: 'status@broadcast' }]) {
    assert.deepEqual(await f.send('.ping', options), []);
  }
  assert.deepEqual(await f.send('.tidakadaperintah'), []);
  assert.deepEqual(await f.send('.constructor'), []);
  assert.match(first(await f.send('.ping')).text, /Pong/i);
  const wrapped = { ephemeralMessage: { message: { extendedTextMessage: { text: '.  INV   ' } } } };
  assert.match(first(await f.send('', { message: wrapped })).text, /belum terdaftar/i);
  first(await f.send('.rpgdaftar'));
  assert.match(first(await f.send('', { message: wrapped })).text, /Inventory/i);
});

test('dispatcher: group-admin welcome writes one group and emits resolved name + mention', async t => {
  const f = await chatFixture(t);
  const otherGroup = '120363000000000002@g.us';
  const denied = first(await f.send('.setwelcome Jangan simpan'));
  assert.match(denied.text, /admin|owner/i);
  await f.flush();
  assert.deepEqual(await f.read('welcome'), {});
  await f.send('.setwelcome Halo @user di @group!', { sender: f.admin });
  await f.flush();
  assert.deepEqual(await f.read('welcome'), { [f.group]: { welcome: 'Halo @user di @group!' } });
  assert.deepEqual(await f.event('group-participants.update', { id: otherGroup, participants: [f.other], action: 'add' }), []);
  const reply = first(await f.event('group-participants.update', { id: f.group, participants: [f.other], action: 'add' }));
  assert.equal(reply.jid, f.group);
  assert.equal(reply.text, 'Halo @104 di Fixture Hub!');
  assert.deepEqual(reply.mentions, [f.other]);
});

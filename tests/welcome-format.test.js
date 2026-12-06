const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');

for (const [command, field, action, reset] of [
  ['setwelcome', 'welcome', 'add', 'reset'], ['setgoodbye', 'goodbye', 'remove', 'goodbye reset']
]) test(`${command} preserves long formatting through storage and member events`, async t => {
  const f = await fixture(t);
  const template = 'ㅤ *Halo @user*  di @group\n\n' +
    '  > 🐈‍⬛  https://example.test/order\n'.repeat(36) + '\n  Terima kasih!';
  assert.ok(template.length > 1000);
  const msg = `.${command.toUpperCase()}\r\n${template}`;
  assert.match((await f.send(msg))[0].text, /admins/i);
  assert.equal((await f.send(msg, { sender: f.admin }))[0].text, `${field[0].toUpperCase()}${field.slice(1)} message set.`);
  await f.flush();
  assert.deepEqual((await f.read('welcome'))[f.group], { [field]: template });
  const change = { id: f.group, participants: [f.other], action };
  const [event] = await f.event('group-participants.update', change);
  assert.equal(event.text, template.replace('@user', '@104').replace('@group', 'Fixture Hub'));
  assert.deepEqual(event.mentions, [f.other]);
  assert.match((await f.send(`.${command}\n${'x'.repeat(4001)}`, { sender: f.admin }))[0].text, /Maximum 4000/);
  assert.match((await f.send(`.${command}\n `, { sender: f.admin }))[0].text, /Usage/);
  await f.flush();
  assert.equal((await f.read('welcome'))[f.group][field], template);
  await f.send(`.welcome ${reset}`, { sender: f.admin });
  assert.deepEqual(await f.event('group-participants.update', change), []);
});

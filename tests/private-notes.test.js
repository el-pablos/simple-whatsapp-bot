const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');

test('group aliases deliver only to the author; DM ignores participant and mentions', async t => {
  const f = await fixture(t);
  const [added] = await f.send('.catatan tambah fixture-private', { chat: f.member });
  assert.match(added.text, /disimpan/);
  const [listed] = await f.send('.notes list', { chat: '200@g.us', mentions: [f.other] });
  assert.equal(listed.jid, f.member);
  assert.equal(listed.options, undefined);
  assert.match(listed.text, /fixture-private/);
  const spoof = f.envelope('.catatan list', { chat: f.other });
  spoof.key.participant = f.member;
  const [empty] = await f.batch(spoof);
  assert.equal(empty.jid, f.other);
  assert.match(empty.text, /Belum ada/);
  const missing = f.envelope('.todo hapus 1');
  delete missing.key.participant;
  await f.batch(missing);
  assert.equal((await f.read('notes'))[f.member].notes[1].title, 'fixture-private');
  assert.ok(!f.sent.some(m => m.jid.endsWith('@g.us') && /fixture-private/.test(JSON.stringify(m))));
});

test('todo shorthand and strict IDs preserve per-user state and replay safety', async t => {
  const f = await fixture(t);
  const todo = f.envelope('.todo coba fixture');
  await f.batch(todo, todo);
  await f.send('.catatan tambah note');
  const state = async () => (await f.read('notes'))[f.member];
  assert.equal((await state()).nextId, 3);
  assert.equal((await state()).notes[1].type, 'todo');
  for (const arg of ['1junk', '-1', '0', '1.2', '1 extra', '9007199254740992']) {
    await f.send(`.todo del ${arg}`);
  }
  await f.send('.todo del 1', { sender: f.other });
  await f.send('.catatan selesai 2');
  assert.equal((await state()).notes[2].done, false);
  const done = f.envelope('.todo done 1');
  await f.batch(done, done);
  assert.equal((await state()).notes[1].done, true);
  await f.send('.catatan selesai 1');
  assert.equal((await state()).notes[1].done, false);
  await f.send('.todo hapus 1');
  assert.deepEqual(Object.keys((await state()).notes), ['2']);
});

test('legacy data survives concurrent chats, invalid inputs and private delivery failure', async t => {
  const f = await fixture(t);
  await f.seed('notes', { [f.member]: { notes: { 4: { type: 'note', title: 'legacy-private', done: false } }, nextId: 5 } });
  await f.batch(f.envelope('.catatan tambah alpha'), f.envelope('.todo tambah beta', { chat: '201@g.us' }));
  const saved = await f.read('notes');
  const user = saved[f.member];
  assert.equal(user.nextId, 7);
  assert.equal(user.notes[4].title, 'legacy-private');
  assert.deepEqual(Object.values(user.notes).map(n => [n.title, n.type]).sort(),
    [['alpha', 'note'], ['beta', 'todo'], ['legacy-private', 'note']]);
  await f.send('.catatan tambah');
  await f.send('.catatan tambah ' + 'a'.repeat(1001));
  assert.deepEqual(await f.read('notes'), saved);
  const send = f.sock.sendMessage.bind(f.sock);
  t.mock.method(f.sock, 'sendMessage', async (jid, ...rest) => {
    if (jid === f.member) throw new Error('fixture-detail');
    return send(jid, ...rest);
  });
  const failed = await f.send('.todo list');
  assert.ok(failed.some(m => m.jid === f.group));
  assert.doesNotMatch(JSON.stringify(failed), /legacy-private|fixture-detail|quoted/);
});

test('LID and phone accounts stay separate; unsupported chat cannot open notes', async t => {
  const f = await fixture(t);
  await f.send('.catatan tambah private-lid', { sender: '103:4@lid' });
  const [lid] = await f.send('.notes', { chat: '103@lid' });
  assert.match(lid.text, /private-lid/);
  assert.equal(lid.jid, '103@lid');
  const [phone] = await f.send('.notes', { chat: f.member });
  assert.match(phone.text, /Belum ada/);
  assert.deepEqual(await f.send('.todo list', { chat: '999@broadcast' }), []);
});

test('unreadable note data is neither overwritten nor acknowledged as saved', async t => {
  const f = await fixture(t);
  const fs = require('node:fs/promises');
  const file = require('../src/lib/database').getFilePath('notes');
  assert.equal(require('node:path').dirname(file), f.dir);
  await fs.writeFile(file, '{invalid fixture');
  const replies = await f.send('.catatan tambah example');
  assert.equal(await fs.readFile(file, 'utf8'), '{invalid fixture');
  assert.ok(replies.some(m => /gagal/i.test(m.text)));
  assert.doesNotMatch(JSON.stringify(replies), /invalid fixture|disimpan|example/i);
});

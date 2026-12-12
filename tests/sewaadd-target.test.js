const test = require('node:test');
const assert = require('node:assert/strict');
const { proto } = require('@whiskeysockets/baileys');
const fixture = require('./support/chat-fixture');

const target = '120363000000000071@g.us';
const subject = 'Grup 30';
function message(text, ...groups) {
  const payload = { extendedTextMessage: { text, contextInfo: {
    groupMentions: groups.map(groupJid => ({ groupJid, groupSubject: subject }))
  } } };
  return proto.Message.decode(proto.Message.encode(proto.Message.fromObject(payload)).finish());
}

test('native group mention renews only its target, not the source or a number in the tag', async t => {
  const f = await fixture(t);
  const start = Date.now();
  const group = await f.send('', { sender: f.owner, message: message('.sewaadd @Grup 30 7', target) });
  assert.match(group.at(-1).text, /Sewa aktif:.*7 hari/);
  const state = await f.read('sewa');
  assert.deepEqual(Object.keys(state), [target]);
  assert.equal(state[target].expired, start + 7 * 86400000);
  const dm = await f.send('', { chat: f.owner, message: message(`.sewaadd @${target} 30`, target) });
  assert.match(dm.at(-1).text, /Sewa aktif:.*30 hari/);
  assert.equal((await f.read('sewa'))[target].expired, start + 37 * 86400000);
});

test('missing or conflicting group targets and a tagged name without a package change no lease', async t => {
  const f = await fixture(t);
  for (const payload of [
    { conversation: '.sewaadd 7' },
    message(`.sewaadd ${f.group} 7`, target),
    message('.sewaadd @Grup 30 7', target, f.group),
    message('.sewaadd @Grup 30 7', '123@s.whatsapp.net'),
    message('.sewaadd @Grup 30', target),
    message(`.sewaadd ${target} 7`, f.group)
  ]) {
    await f.send('', { sender: f.owner, message: payload });
    assert.deepEqual(await f.read('sewa'), {});
  }
  assert.ok(f.sent.every(m => !/Sewa aktif:|Invoice Aktivasi Sewa/.test(m.text || '')));
});

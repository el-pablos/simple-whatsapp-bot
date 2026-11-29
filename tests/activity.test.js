const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const db = require('../src/lib/database');
const cache = require('../src/lib/cache');
const activity = require('../src/lib/group-activity');
const count = require('../src/commands/main/count');
const welcome = require('../src/commands/main/welcome');
const { getAllMetadata, formatMenu } = require('../src/lib/command-catalog');

const group = '120363000000001@g.us';
const other = '120363000000002@g.us';
const pn = '628110000001@s.whatsapp.net';
const lid = '100001@lid';
const member = '628110000002@s.whatsapp.net';
let dir;
test.before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'moonveil-activity-'));
  db.basePath = dir;
});
test.after(async () => {
  await db.flush();
  await cache.shutdown();
  await fs.rm(dir, { recursive: true, force: true });
});
function msg(id, { chat = group, sender = pn, key = {}, message = { conversation: 'halo' } } = {}) {
  return { key: { remoteJid: chat, participant: sender, id, ...key }, message };
}
const events = (m, type = 'notify') => activity.record(m, type);

// Use real JSON storage and stub only the WhatsApp send/metadata boundary.
test('activity counts supported new group messages, not commands, edits, own messages or backlog', async () => {
  for (const [i, message] of [
    { conversation: 'halo' }, { imageMessage: { caption: 'gambar' } },
    { ephemeralMessage: { message: { audioMessage: { ptt: true } } } },
    { stickerMessage: {} }, { documentWithCaptionMessage: { message: { documentMessage: {} } } },
    { videoMessage: {} }, { locationMessage: {} }
  ].entries()) assert.equal(await events(msg(`ok${i}`, { message })), true);
  for (const [i, message] of [
    { conversation: '.ping' }, { imageMessage: { caption: '.sticker' } }, { conversation: '   ' },
    { protocolMessage: { editedMessage: { conversation: 'edit' } } },
    { ephemeralMessage: { message: { editedMessage: { message: { conversation: 'edit' } } } } },
    { reactionMessage: { text: 'ok' } }, { senderKeyDistributionMessage: {} }
  ].entries()) assert.equal(await events(msg(`skip${i}`, { message })), false);
  assert.equal(await events(msg('self', { key: { fromMe: true } })), false);
  assert.equal(await events(msg('old'), 'append'), false);
  assert.equal(await activity.record(msg('unknown')), false);
  assert.equal(await events(msg('dm', { chat: pn })), false);
  assert.equal(await events(msg('', {})), false);
  assert.deepEqual(await activity.forGroup(group), [[pn, 7]]);
  assert.deepEqual(await activity.forGroup(other), []);
});

test('activity deduplicates simultaneous delivery and recent replay from disk', async () => {
  const batch = Array.from({ length: 30 }, (_, i) => msg(`parallel${i}`, { chat: other }));
  const results = await Promise.all([...batch, ...batch].map(m => events(m)));
  assert.equal(results.filter(Boolean).length, 30);
  await db.flush();
  const onDisk = JSON.parse(await fs.readFile(path.join(dir, 'message-counts.json'), 'utf8'));
  assert.equal(onDisk[other].counts[pn], 30);
  // Force a real read after flush, as on process restart.
  cache.cache.delete(`json:${path.join(dir, 'message-counts.json')}`);
  assert.equal(await events(batch[0]), false);
  assert.deepEqual(await activity.forGroup(other), [[pn, 30]]);
});

test('activity joins identities only when server message keys supply PN/LID mapping', async () => {
  await events(msg('lid-only', { sender: lid }));
  assert.deepEqual(await activity.forGroup(group), [[pn, 7], [lid, 1]]);
  await events(msg('mapped', { sender: lid, key: { participantPn: pn } }));
  await events(msg('pn-again'));
  await events(msg('lid-again', { sender: lid }));
  assert.deepEqual(await activity.forGroup(group), [[lid, 11]]);
  assert.equal(await activity.forMember(group, lid), 11);
  assert.equal(await activity.forMember(group, `628110000001@lid`), 0);
  assert.equal(await activity.forMember(other, lid), 0);
});

test('pending writes survive cache invalidation before a flush', async () => {
  const file = path.join(dir, 'message-counts.json');
  await events(msg('pending', { sender: member }));
  cache.cache.delete(`json:${file}`);
  await events(msg('pending-next', { sender: member }));
  assert.equal(await activity.forMember(group, member), 2);
});

test('count supports self, mention, bounded ranking and does not include game points', async () => {
  const out = [];
  const sock = { sendMessage: async (_, body) => out.push(body) };
  await db.save('points', { [group]: { [pn]: 1000 } });
  await count.execute(sock, msg('selfcount', { sender: lid }), []);
  assert.match(out.at(-1).text, /11 pesan/);
  await count.execute(sock, msg('tagcount', { sender: lid, message: { extendedTextMessage: { text: '.count @orang', contextInfo: { mentionedJid: [member] } } } }), ['@orang']);
  assert.match(out.at(-1).text, /2 pesan/);
  await count.execute(sock, msg('top'), ['top']);
  assert.match(out.at(-1).text, /1\. .*11 pesan[\s\S]*2\. .*2 pesan/);
  assert.doesNotMatch(out.at(-1).text, /: 1000 pesan/);
  assert.ok(out.at(-1).mentions.includes(lid));
  assert.doesNotMatch(out.at(-1).text, /628110000001/);
  await count.execute(sock, msg('bad'), ['top', '99']);
  assert.match(out.at(-1).text, /Cara pakai/);
  await count.execute(sock, msg('dmcount', { chat: pn }), []);
  assert.match(out.at(-1).text, /grup/i);
  assert.ok(getAllMetadata().has('count'));
  assert.match(formatMenu('.'), /\.count\b/);
});

test('only owner/admin can reset welcome or goodbye in the current group', async () => {
  const out = [];
  const sock = {
    groupMetadata: async () => ({ participants: [{ id: pn, admin: 'admin' }, { id: member, admin: null }] }),
    sendMessage: async (_, body) => out.push(body)
  };
  await welcome.setWelcome(group, 'Halo @user');
  await welcome.setGoodbye(group, 'Sampai nanti @user');
  await welcome.setWelcome(other, 'Grup lain aman');
  await welcome.execute(sock, msg('deny', { sender: member }), ['reset']);
  assert.match(out.at(-1).text, /Only admins/);
  assert.equal(await welcome.getWelcome(group), 'Halo @user');
  await welcome.execute(sock, msg('reset'), ['reset']);
  assert.equal(await welcome.getWelcome(group), null);
  assert.equal(await welcome.getGoodbye(group), 'Sampai nanti @user');
  await welcome.execute(sock, msg('bye'), ['goodbye', 'reset']);
  assert.equal(await welcome.getGoodbye(group), null);
  assert.equal(await welcome.getWelcome(other), 'Grup lain aman');
});

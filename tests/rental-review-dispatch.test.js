const test = require('node:test');
const assert = require('node:assert/strict');
const { proto } = require('@whiskeysockets/baileys');
const { setup, checkout, quote, output, transport, png } = require('./support/rental-fixture');
const content = replies => replies.map(x => x.text || x.caption || '').join('\n');
const doc = (f, media, chat = f.member) => f.send('', { chat, message: media });
const confirm = (f, id) => f.send(`.konfirmasi ${id}`, { chat: f.member });

async function submit(t) {
  const f = await setup(t), tx = transport(t);
  const { order, payment } = await checkout(f);
  await doc(f, tx.media(png, 'image', { contextInfo: quote(payment) }));
  await confirm(f, order.id);
  return { f, tx, order, payment };
}

test('proof is explicit, buyer/DM-bound; ordinary media and backlog do not upload', async t => {
  const f = await setup(t), tx = transport(t);
  const { order, payment } = await checkout(f);
  assert.match(content(await confirm(f, order.id)), /Bukti bayar belum masuk/);
  await doc(f, tx.media());
  await doc(f, tx.media(png, 'image', { contextInfo: { stanzaId: 'old' } }));
  const caption = `.bukti ${order.id}`;
  await doc(f, tx.media(png, 'image', { caption }), f.other);
  await doc(f, tx.media(png, 'image', { caption }), f.group);
  await f.send('', { chat: f.member, type: 'append', message: tx.media(png, 'image', { caption }) });
  await doc(f, { ephemeralMessage: { message: { viewOnceMessageV2: { message: tx.media(png, 'image', { caption }) } } } });
  await doc(f, tx.media(png, 'image', { caption, viewOnce: true }));
  assert.equal(tx.calls.length, 0);
  assert.equal((await f.store.getOrder(order.id)).proof, undefined);
  await f.flush();
  assert.equal((await f.read('points'))[f.member][f.member] > 0, true);
  const uploaded = await doc(f, tx.media(png, 'document', { contextInfo: quote(payment), fileName: '../../ignored.png' }));
  assert.match(content(uploaded), /Bukti bayar diterima/);
  assert.ok(uploaded.every(m => m.jid === f.member));
  const ready = await f.store.getOrder(order.id);
  assert.deepEqual(await f.store.readProof(ready.proof), png);
  assert.equal(ready.payment, 'waiting_proof');
  assert.equal(f.sent.filter(m => m.jid === f.owner).length, 0);
});

test('forged mime/structure, checksum, arbitrary location and real byte cap are rejected', async t => {
  const f = await setup(t), tx = transport(t);
  const { order } = await checkout(f);
  const caption = `.bukti ${order.id}`;
  const fakePng = Buffer.concat([png.subarray(0, 8), Buffer.alloc(16), png.subarray(-12)]);
  for (const item of [
    tx.media(fakePng, 'image', { caption }),
    tx.media(png, 'image', { caption, mimetype: 'image/jpeg' }),
    tx.media(png, 'image', { caption, fileSha256: Buffer.alloc(32) }),
    tx.media(png, 'image', { caption, directPath: '', url: 'https://example.invalid/fixture' }),
    tx.media(Buffer.alloc(5 * 1024 * 1024 + 1024), 'image', { caption, fileLength: 1 })
  ]) assert.match(content(await doc(f, item)), /Bukti bayar tidak valid/);
  assert.equal((await f.store.getOrder(order.id)).proof, undefined);
  assert.equal(tx.calls.length, 4);
  assert.ok(tx.calls.at(-1).aborted);
});

test('confirm tap and typed replay relay one attachment privately, then receipt updates separately', async t => {
  const f = await setup(t), tx = transport(t);
  const { order, out } = await checkout(f);
  const relay = out.find(m => m.messageId);
  assert.ok(relay, 'confirm button must have a relayed proto');
  const button = relay.message.viewOnceMessage.message.interactiveMessage.nativeFlowMessage.buttons[0];
  const id = JSON.parse(button.buttonParamsJson).id;
  const tap = chat => f.send('', { chat, message: { interactiveResponseMessage: { contextInfo: { stanzaId: relay.messageId }, nativeFlowResponseMessage: { name: 'quick_reply', paramsJson: JSON.stringify({ id }) } } } });
  await doc(f, tx.media(png, 'image', { caption: `.bukti ${order.id}` }));
  await tap(f.other);
  assert.equal((await f.store.getOrder(order.id)).payment, 'waiting_proof');
  assert.match(content(await tap(f.member)), /menunggu verifikasi/i);
  await confirm(f, order.id);
  const notice = f.sent.filter(m => m.image);
  assert.equal(notice.length, 1);
  assert.equal(notice[0].jid, f.owner);
  assert.match(notice[0].caption, new RegExp(order.id));
  assert.deepEqual(notice[0].image, png);
  assert.equal(notice[0].options?.quoted, undefined);
  const saved = await f.store.getOrder(order.id);
  assert.equal(saved.notice.status, 'relayed');
  assert.equal(saved.notice.deliveredAt, undefined);
  const receipt = (jid, status) => f.event('messages.update', [{ key: { remoteJid: jid, id: saved.notice.messageId, fromMe: true }, update: { status } }]);
  await receipt(f.other, proto.WebMessageInfo.Status.DELIVERY_ACK);
  await receipt(f.owner, proto.WebMessageInfo.Status.SERVER_ACK);
  assert.equal((await f.store.getOrder(order.id)).notice.deliveredAt, undefined);
  await receipt(f.owner, proto.WebMessageInfo.Status.DELIVERY_ACK);
  assert.ok((await f.store.getOrder(order.id)).notice.deliveredAt);
});

test('only explicit approver DM can issue and answer prompt using pinned PN/LID keys', async t => {
  const { f, order } = await submit(t);
  const cmd = `.acc ${order.id}`;
  await f.send(cmd, { sender: f.admin });
  await f.send(cmd, { chat: f.admin });
  await f.send(cmd, { chat: f.owner.replace('@s.whatsapp.net', '@lid') });
  await f.send(cmd, { chat: f.owner, fromMe: true });
  assert.equal((await f.store.getOrder(order.id)).reviewPrompt, undefined);
  const reviewer = '1551@lid';
  const viaAlias = { chat: reviewer, key: { senderPn: '101:8@s.whatsapp.net', senderLid: reviewer } };
  const out = await f.send(cmd, viaAlias);
  const prompt = output(out, /referensi/, reviewer);
  assert.ok(prompt);
  await f.send('TRX-ABC01', viaAlias);
  await f.send('TRX-ABC01', { chat: f.other, quoted: quote(prompt) });
  assert.equal((await f.store.getOrder(order.id)).payment, 'review');
  t.mock.method(f.sock, 'groupMetadata', async () => { throw Error('fixture group unavailable during approval'); });
  await f.send('TRX-ABC01', { ...viaAlias, quoted: quote(prompt) });
  const latest = await f.store.getOrder(order.id);
  assert.equal(latest.payment, 'verified');
  assert.equal(latest.fulfillment, 'needs_retry');
  assert.equal(f.sent.filter(m => /𝗣𝗔𝗬𝗠𝗘𝗡𝗧  𝗦𝗟𝗜𝗣/.test(m.text || '')).length, 0);
});

test('ambiguous send after emitting proof stays uncertain; confirmation and restart never resend', async t => {
  const f = await setup(t), tx = transport(t);
  const { order } = await checkout(f);
  await doc(f, tx.media(png, 'image', { caption: `.bukti ${order.id}` }));
  const send = f.sock.sendMessage;
  t.mock.method(f.sock, 'sendMessage', async (...args) => {
    const result = await send(...args);
    if (args[1].image) throw Error('relay boundary uncertain');
    return result;
  });
  const out = await confirm(f, order.id);
  assert.match(content(out), /pengiriman.*belum pasti/i);
  await confirm(f, order.id);
  await f.event('connection.update', { connection: 'open' });
  assert.equal((await f.store.getOrder(order.id)).notice.status, 'uncertain');
  assert.equal(f.sent.filter(m => m.image).length, 1);
});

test('approved still-image formats validate through real decoding; old uploads cannot overwrite the latest proof', async t => {
  const { spawnSync } = require('node:child_process');
  const ffmpeg = require('ffmpeg-static');
  const f = await setup(t), tx = transport(t);
  const { order } = await checkout(f);
  const caption = `.bukti ${order.id}`;
  for (const [i, codec, mimetype] of [[0, 'mjpeg', 'image/jpeg'], [1, 'libwebp', 'image/webp']]) {
    const result = spawnSync(ffmpeg, ['-v','error','-threads','1','-f','png_pipe','-i','pipe:0','-frames:v','1','-threads','1','-c:v',codec,'-f','image2pipe','pipe:1'], { input: png });
    assert.equal(result.status, 0);
    f.media = tx.media(result.stdout, 'document', { caption, mimetype });
    const input = { chat: f.member, id: `photo-${i}`, message: f.media };
    assert.match(content(await f.send('', input)), /Bukti bayar diterima/);
    const stored = await f.store.getOrder(order.id);
    assert.equal(stored.proof.mime, mimetype);
    assert.deepEqual(await f.store.readProof(stored.proof), result.stdout);
  }
  const seen = tx.calls.length;
  await f.send('', { chat: f.member, id: 'photo-0', message: tx.media(png, 'image', { caption }) });
  assert.equal(tx.calls.length, seen);
  assert.equal((await f.store.getOrder(order.id)).proof.mime, 'image/webp');
});

test('a hanging transfer is aborted by the deadline, not just detached from the handler', async t => {
  const file = require('node:path').join(__dirname, '../src/lib/rental-proof.js');
  assert.ok(require('node:fs').existsSync(file), 'validator bukti belum ada');
  const { readProofMedia } = require(file);
  const tx = transport(t);
  const m = tx.media(png, 'image', {}, { hang: true });
  await assert.rejects(readProofMedia(m.imageMessage, 'image', 50), { code: 'INVALID_PROOF' });
  assert.ok(tx.calls[0].aborted);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { createCipheriv, createHmac } = require('node:crypto');
const { PDFDocument } = require('pdf-lib');
const { proto, getMediaKeys } = require('@whiskeysockets/baileys');
const fixture = require('./support/chat-fixture');

async function sample(widths, title) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setAuthor('Fixture');
  for (const w of widths) pdf.addPage([w, 100]);
  return Buffer.from(await pdf.save());
}

// Intercept only the CDN transport. Baileys still resolves and decrypts each document.
async function setup(t) {
  const f = await fixture(t);
  const files = new Map(), calls = [], readBytes = new Map();
  t.mock.method(global, 'fetch', async (url, options) => {
    calls.push(url);
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'manual');
    assert.ok(options.signal instanceof AbortSignal);
    assert.ok(files.has(url), 'unknown fixture');
    return new Response(Readable.toWeb(Readable.from(files.get(url)(), { highWaterMark: 1 }), { strategy: { highWaterMark: 1 } }));
  });
  async function document(bytes, id) {
    const mediaKey = Buffer.alloc(32, 7);
    const { cipherKey, iv, macKey } = await getMediaKeys(mediaKey, 'document');
    const cipher = createCipheriv('aes-256-cbc', cipherKey, iv);
    const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
    const mac = createHmac('sha256', macKey).update(iv).update(encrypted).digest().subarray(0, 10);
    const url = `https://mmg.whatsapp.net/${id}`;
    const wire = Buffer.concat([encrypted, mac]);
    files.set(url, function* () {
      for (let i = 0; i < wire.length; i += 65536) {
        const chunk = wire.subarray(i, i + 65536);
        readBytes.set(url, i + chunk.length);
        yield chunk;
      }
    });
    return { url, mediaKey, fileLength: bytes.length, mimetype: 'application/pdf', fileName: `${id}.pdf` };
  }
  const wrap = doc => ({ documentWithCaptionMessage: { message: { documentMessage: doc } } });
  async function run(command, own, quoted) {
    const contextInfo = quoted ? { quotedMessage: wrap(quoted), stanzaId: 'first', participant: f.member } : {};
    const message = proto.Message.fromObject(own ? wrap({ ...own, caption: command, contextInfo }) : { extendedTextMessage: { text: command, contextInfo } });
    const replies = await f.send(command, { message });
    assert.equal(replies.length, 1);
    return replies[0];
  }
  return { calls, readBytes, run, document };
}

async function widths(reply) {
  assert.equal(reply.mimetype, 'application/pdf', reply.text);
  assert.ok(Buffer.isBuffer(reply.document));
  return (await PDFDocument.load(reply.document)).getPages().map(p => p.getWidth());
}

test('info: caption dan reply membaca metadata dari PDF yang tepat', async t => {
  const { run, document } = await setup(t);
  const a = await document(await sample([101], 'Satu'), 'a');
  const b = await document(await sample([201, 202], 'Dua'), 'b');
  assert.match((await run('.pdf info', b, a)).text, /Halaman: 2\nJudul: Dua\nPenulis: Fixture/);
  assert.match((await run('.pdf info', null, { ...a, url: undefined, directPath: '/a' })).text, /Halaman: 1\nJudul: Satu/);
});

test('extract: hasil satu halaman dan rentang inklusif bisa dibuka kembali', async t => {
  const { run, document } = await setup(t);
  const a = await document(await sample([101, 102, 103], 'Contoh'), 'a');
  assert.deepEqual(await widths(await run('.pdf extract 3', a)), [103]);
  assert.deepEqual(await widths(await run('.pdf extract 1-2', null, a)), [101, 102]);
  assert.match((await run('.pdf extract 4', a)).text, /range|rentang/i);
});

test('merge: semua halaman PDF kutipan, lalu semua halaman lampiran', async t => {
  const { run, document } = await setup(t);
  const a = await document(await sample([101, 102], 'Pertama'), 'a');
  const b = await document(await sample([201, 202], 'Kedua'), 'b');
  assert.deepEqual(await widths(await run('.pdf merge', b, a)), [101, 102, 201, 202]);
});

test('input tidak valid ditolak sebelum unduh', async t => {
  const { run, document, calls } = await setup(t);
  const a = await document(await sample([101], 'Pertama'), 'a');
  for (const range of ['0', '2-1', '1.5', '1-2-3', '-1', '1e2', '1 2', '9007199254740992']) {
    assert.match((await run(`.pdf extract ${range}`, a)).text, /range|rentang/i);
  }
  for (const [own, quote] of [[a, null], [null, a]]) assert.match((await run('.pdf merge', own, quote)).text, /dua|kedua/i);
  assert.match((await run('.pdf info', { ...a, mimetype: 'text/plain' })).text, /PDF/);
  assert.match((await run('.pdf merge', { ...a, fileLength: '4294967297' }, a)).text, /MiB/);
  assert.deepEqual(calls, []);
});

test('ukuran aktual dibatasi saat streaming walau ukuran di pesan salah', async t => {
  const { run, document, readBytes } = await setup(t);
  const size = 10 * 1024 * 1024;
  const a = await document(Buffer.alloc(size), 'besar');
  assert.match((await run('.pdf info', { ...a, fileLength: 1 })).text, /MiB/);
  assert.ok(readBytes.get(a.url) < size, 'jangan unduh sampai EOF');
});

test('PDF palsu, rusak, dan gabungan melewati batas halaman tidak dikirim', async t => {
  const { run, document } = await setup(t);
  for (const bytes of [Buffer.from('bukan PDF'), Buffer.from('%PDF-1.7\nbroken')]) {
    assert.match((await run('.pdf info', await document(bytes, 'rusak'))).text, /PDF.*(valid|rusak)/i);
  }
  const a = await document(await sample(Array(200).fill(101), 'Penuh'), 'a');
  const b = await document(await sample([201], 'Lain'), 'b');
  assert.match((await run('.pdf merge', b, a)).text, /200 halaman/);
});

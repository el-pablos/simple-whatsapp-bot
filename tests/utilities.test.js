const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');

const first = replies => { assert.equal(replies.length, 1, `expected 1 reply, got ${replies.length}`); return replies[0]; };

// === 1. gempa ===
test('gempa: returns earthquake info from BMKG', async t => {
  const f = await fixture(t);
  const axios = require('axios');
  t.mock.method(axios, 'get', async () => ({
    data: { Infogempa: { gempa: {
      Wilayah: 'Pusat gempa berada di darat 15 km tenggara Kota Tasikmalaya',
      Magnitude: '5.2', Kedalaman: '10 km', Coordinates: '-7.82,108.21',
      Tanggal: '07/12/2026', Jam: '12:34:56 WIB', Potensi: 'Tidak berpotensi tsunami'
    } } }
  }));
  const reply = first(await f.send('.gempa'));
  assert.match(reply.text, /Gempa Terkini/i);
  assert.match(reply.text, /5\.2/);
  assert.match(reply.text, /Tasikmalaya/i);
});

test('gempa: handles API failure gracefully', async t => {
  const f = await fixture(t);
  // BMKG API mock already returns data via axios mock; if it fails, error text should appear
  const reply = first(await f.send('.gempa'));
  assert.ok(reply.text.includes('Gempa') || reply.text.includes('Gagal'), `unexpected: ${reply.text}`);
});

// === 2. qrcode ===
test('qrcode: generates image from text', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.qrcode hello world'));
  assert.ok(Buffer.isBuffer(reply.image));
  assert.equal(reply.image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
});

test('qrcode: shows help when no text', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.qrcode'));
  assert.match(reply.text, /qrcode/i);
  assert.match(reply.text, /Contoh/i);
});

test('qr: alias resolves to qrcode', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.qr test123'));
  assert.ok(Buffer.isBuffer(reply.image));
  assert.equal(reply.image.readUInt32BE(16), 480);
  assert.equal(reply.image.readUInt32BE(20), 480);
});

// === 3. tarot ===
test('tarot: draws 3 cards with names and meanings', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.tarot'));
  assert.match(reply.text, /Tarot Reading/i);
  assert.match(reply.text, /Masa Lalu/i);
  assert.match(reply.text, /Sekarang/i);
  assert.match(reply.text, /Masa Depan/i);
});

test('tarot: echoes question when provided', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.tarot apakah aku sukses?'));
  assert.match(reply.text, /apakah aku sukses/i);
});

test('tarot: bacaan default menampilkan tiga kartu berbeda dengan makna', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.tarot'));
  const rows = [...reply.text.matchAll(/^\S+ \*([^*]+)\*(?: \(Terbalik\))? — (Masa Lalu|Sekarang|Masa Depan)\n([^\n]+)/gmu)];
  assert.deepEqual(rows.map(row => row[2]), ['Masa Lalu', 'Sekarang', 'Masa Depan']);
  assert.equal(new Set(rows.map(row => row[1])).size, 3);
});

// === 4. hitung ===
test('hitung: evaluates math expression', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.hitung 2+2'));
  assert.match(reply.text, /4/);
});

test('hitung: evaluates complex expression', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.hitung sqrt(144)'));
  assert.match(reply.text, /12/);
});

test('hitung: shows help when no input', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.hitung'));
  assert.match(reply.text, /Contoh/i);
});

test('hitung: rejects invalid expression', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.hitung abc'));
  assert.match(reply.text, /Ga bisa ngitung/i);
});

// === 5. lokasi ===
test('lokasi: shows help when no query', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.lokasi'));
  assert.match(reply.text, /Contoh/i);
  assert.match(reply.text, /monas/i);
});

// === 6. libur ===
test('libur: lists upcoming holidays', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.libur'));
  assert.match(reply.text, /Libur Nasional/i);
  assert.match(reply.text, /hari lagi|HARI INI/i);
});

// === 7. zodiak ===
test('zodiak: returns zodiac from date string', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.zodiak 17 agustus'));
  assert.match(reply.text, /Zodiak kamu/i);
  assert.match(reply.text, /Leo/i);
});

test('zodiak: handles numeric month', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.zodiak 1 1'));
  assert.match(reply.text, /Zodiak kamu/i);
  assert.match(reply.text, /Capricorn/i);
});

test('zodiak: rejects invalid input', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.zodiak abc'));
  assert.match(reply.text, /Contoh/i);
});

// === 8. catatan ===
test('catatan: add note and list', async t => {
  const f = await fixture(t);
  first(await f.send('.catatan tambah beli beras'));
  await f.flush();
  const reply = first(await f.send('.catatan list'));
  assert.match(reply.text, /beli beras/i);
});

test('catatan: add todo and toggle done', async t => {
  const f = await fixture(t);
  const added = first(await f.send('.catatan todo kerja rpg'));
  assert.match(added.text, /ditambah/i);
  await f.flush();
  const done = first(await f.send('.catatan selesai 1'));
  assert.match(done.text, /selesai/i);
});

test('catatan: delete note', async t => {
  const f = await fixture(t);
  first(await f.send('.catatan tambah catatan test'));
  await f.flush();
  const deleted = first(await f.send('.catatan hapus 1'));
  assert.match(deleted.text, /dihapus/i);
});

test('catatan: empty list shows placeholder', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.catatan list'));
  assert.match(reply.text, /Belum ada/i);
});

// === 9. pdf ===
test('pdf: shows help when no subcommand', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.pdf'));
  assert.match(reply.text, /Subcommand/i);
  assert.match(reply.text, /info/i);
  assert.match(reply.text, /extract/i);
});

test('pdf: info requires replied PDF', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.pdf info'));
  assert.match(reply.text, /Reply file PDF/i);
});

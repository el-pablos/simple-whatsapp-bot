const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');

const axios = require('axios');
const event = { Wilayah: 'Laut Banda', Magnitude: '5.3', Kedalaman: '43 km', Coordinates: '-4.36,125.86',
  Tanggal: '11 Des 2026', Jam: '23:24:55 WIB' };

test('gempa tidak menyimpulkan aman saat Potensi kosong atau rusak', async t => {
  const f = await fixture(t);
  let potensi;
  t.mock.method(axios, 'get', async () => ({ data: { Infogempa: { gempa: { ...event, Potensi: potensi } } } }));
  for (potensi of [undefined, null, '', '  ', {}, false]) {
    const [reply] = await f.send('.gempa');
    assert.match(reply.text, /Laut Banda/);
    assert.match(reply.text, /tsunami[^\n]*belum tersedia/i);
    assert.doesNotMatch(reply.text, /tidak (?:ada potensi|berpotensi) tsunami|undefined|null|\[object/i);
  }
  for (potensi of ['Berpotensi tsunami', 'Gempa ini dirasakan untuk diteruskan pada masyarakat']) {
    const [reply] = await f.send('.gempa');
    assert.ok(reply.text.includes(potensi));
    assert.match(reply.text, /BMKG/);
  }
});

test('gempa menandai kolom rusak tanpa membuang peringatan dari BMKG', async t => {
  const f = await fixture(t);
  const gempa = { Wilayah: {}, Magnitude: '5oops', Kedalaman: '-4 km', Coordinates: '91,181',
    Tanggal: '31 Feb 2026', Jam: '25:61:00 WIB', Potensi: 'Berpotensi tsunami' };
  t.mock.method(axios, 'get', async () => ({ data: { Infogempa: { gempa } } }));
  const [reply] = await f.send('.gempa');
  assert.match(reply.text, /Berpotensi tsunami/);
  assert.doesNotMatch(reply.text, /object|undefined|5oops|-4 km|91,181|31 Feb|25:61/);
  assert.match(reply.text, /tidak tersedia/i);
});

test('gempa: respons kosong dan gangguan jaringan tidak membuat laporan palsu', async t => {
  const f = await fixture(t);
  let data;
  t.mock.method(axios, 'get', async () => {
    if (data === null) throw new Error('test internal detail');
    return { data };
  });
  for (data of [undefined, '<html>', { Infogempa: { gempa: {} } }, { Infogempa: { gempa: [] } }]) {
    assert.match((await f.send('.gempa'))[0].text, /data gempa.*belum tersedia/i);
  }
  data = null;
  const [failure] = await f.send('.gempa');
  assert.match(failure.text, /Gagal.*BMKG/);
  assert.doesNotMatch(failure.text, /test internal detail/);
});

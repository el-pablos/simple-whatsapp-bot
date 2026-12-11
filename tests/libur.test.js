const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');

test('libur membedakan cuti bersama dan dua hari libur Idul Fitri', async t => {
  const f = await fixture(t, { now: Date.parse('2026-03-20T16:59:59Z') });
  const first = (await f.send('.libur'))[0].text;
  assert.match(first, /Idul Fitri[^\n]*\n Sabtu, 21 Maret 2026\n 1 hari lagi/i);
  assert.match(first, /Minggu, 22 Maret 2026\n 2 hari lagi/);
  assert.doesNotMatch(first, /HARI INI|20 Maret|23 Maret/);
  f.time(Date.parse('2026-03-20T17:00:00Z'));
  assert.match((await f.send('.libur'))[0].text, /Sabtu, 21 Maret 2026\n HARI INI!/);
});

test('libur mengurutkan lima tanggal lintas tahun sesuai SKB', async t => {
  const f = await fixture(t, { now: Date.parse('2026-12-25T16:59:59Z') });
  const text = (await f.send('.libur'))[0].text;
  assert.match(text, /25 Desember 2026\n HARI INI!/);
  assert.match(text, /1 Januari 2027\n 7 hari lagi/);
  assert.match(text, /5 Januari 2027\n 11 hari lagi/);
  assert.match(text, /6 Februari 2027\n 43 hari lagi/);
  assert.match(text, /8 Maret 2027\n 73 hari lagi/);
  assert.doesNotMatch(text, /10 Maret/);
});

test('libur menyebut batas data tanpa menerka libur 2028', async t => {
  const f = await fixture(t, { now: Date.parse('2027-12-25T17:00:00Z') });
  const last = (await f.send('.libur'))[0].text;
  assert.match(last, /Isra Mikraj[^\n]*\n Minggu, 26 Desember 2027\n HARI INI!/);
  for (const date of ['2027-12-26T17:00:00Z', '2030-01-01T00:00:00Z']) {
    f.time(Date.parse(date));
    const text = (await f.send('.libur'))[0].text;
    assert.match(text, /belum tersedia/i);
    assert.match(text, /2027/);
    assert.doesNotMatch(text, /HARI INI|hari lagi|Tahun Baru Masehi/i);
  }
});

test('tanggal nasional 2026 dan 2027 sesuai SKB, tanpa tanggal ganda atau cuti bersama', () => {
  const holidays = require('../src/lib/libur-nasional');
  const expected = {
    2026: '01-01 01-16 02-17 03-19 03-21 03-22 04-03 04-05 05-01 05-14 05-27 05-31 06-01 06-16 08-17 08-25 12-25',
    2027: '01-01 01-05 02-06 03-08 03-10 03-11 03-26 03-28 05-01 05-06 05-17 05-20 06-01 06-06 08-15 08-17 12-25 12-26'
  };
  for (const [year, dates] of Object.entries(expected)) {
    assert.deepEqual(Object.keys(holidays).filter(d => d.startsWith(year)).sort(), dates.split(' ').map(d => `${year}-${d}`));
  }
  assert.match(holidays['2026-01-16'], /Isra Mikraj/);
  assert.match(holidays['2026-02-17'], /Imlek/);
  assert.match(holidays['2026-08-25'], /Maulid/);
});

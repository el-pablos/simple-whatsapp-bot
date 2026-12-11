const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');

test('ultah pakai pergantian tanggal WIB, tanpa mengubah pengingat birthday', async t => {
  const f = await fixture(t, { now: Date.parse('2026-12-31T16:59:59Z') });
  await f.send('.birthday add 12-25');
  await f.flush();
  const before = await f.read('birthdays');
  assert.equal(before[f.member].date, '12-25');
  const next = (await f.send('.ultah 01-01-2000'))[0]?.text || '';
  assert.match(next, /1 Januari 2027.*1 hari lagi/s);
  assert.match(next, /26 tahun/);
  f.time(Date.parse('2026-12-31T17:00:00Z'));
  const today = (await f.send('.ultah 1 januari 2000'))[0].text;
  assert.match(today, /hari ini/i);
  assert.match(today, /27 tahun/);
  assert.match(today, /Capricorn/);
  await f.flush();
  assert.deepEqual(await f.read('birthdays'), before);
  assert.match((await f.send('.birthday list'))[0].text, /12-25/);
});

test('ultah 29 Februari tanpa tahun menghitung kemunculan tanggal sebenarnya', async t => {
  const f = await fixture(t, { now: Date.parse('2027-02-28T06:00:00Z') });
  const text = (await f.send('.ultah 29 2'))[0]?.text || '';
  assert.match(text, /29 Februari 2028.*366 hari lagi/s);
  assert.doesNotMatch(text, /usia/i);
});

test('ultah menolak tanggal mustahil, tanggal lahir masa depan dan argumen ekstra', async t => {
  const f = await fixture(t, { now: Date.parse('2026-08-16T16:59:59Z') });
  for (const date of ['', '31-04-2000', '17/08-2000', '29/02/1900', '17 8 2026', '1 2 2000 x']) {
    assert.match((await f.send(`.ultah ${date}`))[0]?.text || '', /Contoh: .ultah/, date);
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');

test('zodiak menolak tanggal mustahil dan input parsial', async t => {
  const f = await fixture(t);
  for (const date of ['31 april', '30 feb', '0 mei', '999 8', '17 13', '17 8abc', 'foo 1 jan', '1 jan xxx', '12 constructor']) {
    const [reply] = await f.send(`.zodiak ${date}`);
    assert.match(reply.text, /Contoh: .zodiak/, date);
  }
});

test('zodiak menerima tahun kabisat tanpa tahun dan batas pergantian rasi', async t => {
  const f = await fixture(t);
  for (const [date, sign] of [['29 FeB', 'Pisces'], ['20 maret', 'Pisces'], ['21 Mar', 'Aries'],
    ['21 Des', 'Sagittarius'], ['22 12', 'Capricorn'], ['19 01', 'Capricorn'], ['20 jan', 'Aquarius']]) {
    const [reply] = await f.send(`.zodiak ${date}`);
    assert.ok(reply.text.includes(`*${sign}*`), date);
  }
});

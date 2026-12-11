const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');
const axios = require('axios');

test('lokasi kirim tautan, cache pencarian ulang, tolak koordinat rusak', async t => {
  const f = await fixture(t);
  const mock = t.mock.method(axios, 'get', async (_url, options) => ({ data: [{ display_name: 'Jakarta', lat: options.params.q === 'Monas' ? '-6.17' : '90x', lon: '106.82' }] }));
  const search = async q => (await f.send('.lokasi ' + q))[0];
  const first = await search('Monas');
  assert.match(first.text, /mlat=-6\.17&mlon=106\.82/);
  assert.match(first.text, /OpenStreetMap contributors/);
  assert.equal(first.location, undefined);
  assert.equal((await search('monas')).text, first.text);
  assert.match((await search('Bandung')).text, /sibuk/);
  assert.equal(mock.mock.callCount(), 1);
  f.time(Date.now() + 1100);
  assert.match((await search('Bandung')).text, /belum tersedia/);
  assert.equal(mock.mock.callCount(), 2);
});

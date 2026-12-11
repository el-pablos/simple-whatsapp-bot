const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');

test('hitung bedakan satuan, kurs referensi dan ekspresi skalar', async t => {
  const f = await fixture(t);
  const text = async x => (await f.send('.hitung ' + x))[0].text;
  assert.equal(await text('sqrt(144)+2^3'), '🧮 sqrt(144)+2^3 = 20');
  assert.equal(await text('2 km ke m'), '🧮 2000 m');
  assert.match(await text('[1,2]'), /Ga bisa ngitung/);
  assert.match(await text('1/0'), /Ga bisa ngitung/);
  const get = t.mock.method(require('axios'), 'get', async url => {
    assert.equal(url, 'https://open.er-api.com/v6/latest/USD');
    return {data:{result:'success',base_code:'USD',rates:{IDR:16000}}};
  });
  assert.match(await text('1,5 USD ke IDR'), /24\.000 IDR/);
  assert.equal(get.mock.callCount(), 1);
});

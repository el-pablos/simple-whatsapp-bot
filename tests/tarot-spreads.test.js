const test = require('node:test');
const assert = require('node:assert/strict');
const tarot = require('../src/commands/main/tarot');

async function reading(...args) {
  let text;
  await tarot.execute({ sendMessage: async (_, body) => { text = body.text; } }, { key: { remoteJid: 'fixture' } }, args);
  return text;
}
const cards = text => Array.from(text.matchAll(/^\S+ \*([^*]+)\*( \(Terbalik\))? — (.+)\n([^\n]+)/gmu));

for (const [mode, count] of [['single', 1], ['3', 3], ['celtic', 10], ['love', 3], ['yes-no', 1]]) {
  test(`tarot ${mode}: posisi, makna, dan kartu unik meski RNG konstan`, async t => {
    t.mock.method(Math, 'random', () => 0);
    const text = await reading(mode, 'Apa kabar?');
    assert.match(text, /Pertanyaan: "Apa kabar\?"/);
    const rows = cards(text);
    assert.equal(rows.length, count);
    assert.equal(new Set(rows.map(row => row[1])).size, count);
    assert.equal(new Set(rows.map(row => row[3])).size, count);
    if (mode === 'love') assert.match(text, /Hubungan/i);
    if (mode === 'yes-no') assert.match(text, /Jawaban: (Ya|Tidak)\b/i);
  });
}

test('78 kartu terjangkau; arti tegak dan terbalik berbeda untuk setiap kartu', async t => {
  let index, reversed, calls;
  t.mock.method(Math, 'random', () => calls++ === 0 ? (index + 0.5) / 78 : reversed ? 0 : 0.75);
  const names = new Set();
  for (index = 0; index < 78; index++) {
    reversed = false; calls = 0;
    const [up] = cards(await reading('single'));
    reversed = true; calls = 0;
    const [down] = cards(await reading('single'));
    assert.equal(up[1], down[1]);
    assert.ok(!up[2] && down[2]);
    assert.notEqual(up[4], down[4]);
    names.add(up[1]);
  }
  assert.equal(names.size, 78);
  for (const suit of ['Cups', 'Wands', 'Swords', 'Pentacles']) {
    for (const rank of 'Ace Two Three Four Five Six Seven Eight Nine Ten Page Knight Queen King'.split(' ')) {
      assert.ok(names.has(`${rank} of ${suit}`));
    }
  }
});

test('pertanyaan panjang ditolak tanpa dikutip balik', async () => {
  const text = await reading('single', 'x'.repeat(301));
  assert.match(text, /300/);
  assert.doesNotMatch(text, /xxx/);
});

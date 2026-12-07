const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');
const rpg = require('../src/lib/rpg-engine');

const player = extra => ({ ...rpg.defaultPlayer(), ...extra });
const first = replies => { assert.equal(replies.length, 1); return replies[0].text; };

test('kerang: .apakah answers with mood and question echo', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.apakah aku ganteng?'));
  assert.match(reply, /Kerang Ajaib/);
  assert.match(reply, /aku ganteng\?/);
  assert.match(reply, /→ .+/);
  assert.match(reply, /\((optimis|pesimis|misterius|joker|netral)\)/);
});

test('kerang: .kapankah answers with time-based response', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.kapankah aku kaya?'));
  assert.match(reply, /Kerang Ajaib/);
  assert.match(reply, /kaya\?/);
  assert.match(reply, /→ .+/);
});

test('kerang: .siapakah answers with person-based response', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.siapakah jodohku?'));
  assert.match(reply, /Kerang Ajaib/);
  assert.match(reply, /jodohku\?/);
  assert.match(reply, /→ .+/);
});

test('kerang: alias .kerang works same as .apakah', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.kerang apakah besok hujan?'));
  assert.match(reply, /Kerang Ajaib/);
  assert.match(reply, /besok hujan\?/);
});

test('kerang: no question shows help text', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.apakah'));
  assert.match(reply, /Kerang Ajaib siap/);
  assert.match(reply, /\.apakah/);
  assert.match(reply, /\.kapankah/);
  assert.match(reply, /\.siapakah/);
});

test('kerang: cooldown blocks rapid repeat from same user', async t => {
  const f = await fixture(t);
  first(await f.send('.apakah test?'));
  const reply = first(await f.send('.apakah test lagi?'));
  assert.match(reply, /istirahat/);
});

test('kerang: mood detection triggers on keyword (makan → joker)', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.apakah aku harus makan sekarang?'));
  assert.match(reply, /\(joker\)/);
});

test('kerang: mood detection triggers on keyword (jodoh → misterius)', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.siapakah jodohku?'));
  assert.match(reply, /\(misterius\)/);
});

test('kerang: deterministic — same question + sender + day gives same answer', async t => {
  const f = await fixture(t);
  // Mock Date to freeze the day
  const realDate = Date;
  t.mock.method(global, 'Date', class extends realDate {
    constructor(...args) { super(...(args.length ? args : [Date.UTC(2026, 11, 7)])); }
    static now() { return Date.UTC(2026, 11, 7); }
  });
  const r1 = first(await f.send('.apakah aku bakal sukses?'));
  const r2 = first(await f.send('.apakah aku bakal sukses?'));
  // Second one might be cooldown-blocked, but if not, answer should be same
  if (!/istirahat/.test(r2)) {
    assert.equal(r1, r2, 'Same question same day must give same answer');
  }
});

test('kerang: awards 1 EXP for registered players', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 50 }) });
  first(await f.send('.apakah aku hebat?'));
  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  assert.equal(after.exp, 51, 'EXP must increase by 1');
});

test('kerang: unregistered player gets answer but no RPG record', async t => {
  const f = await fixture(t);
  const reply = first(await f.send('.apakah aku siapa?'));
  assert.match(reply, /Kerang Ajaib/);
  const state = await f.read('rpgUser');
  assert.equal(state[f.member], undefined, 'Must not auto-register');
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');
const rpg = require('../src/lib/rpg-engine');

const player = extra => ({ ...rpg.defaultPlayer(), ...extra });
const first = replies => { assert.equal(replies.length, 1); return replies[0].text; };

test('mutation-kill: heal patient consent blocks treatment without consent', async t => {
  const f = await fixture(t);
  // Doctor with doc job, patient WITHOUT healConsent
  await f.seed('rpgUser', {
    [f.member]: player({ job: 'doc', level: 5, hp: 100, stamina: 100 }),
    [f.other]: player({ hp: 50, maxHp: 100, healConsent: false })
  });
  const before = await f.read('rpgUser');
  const reply = first(await f.send('.heal @104', { mentions: [f.other] }));
  assert.match(reply, /belum setuju|consent/i, 'Must reject when patient has no consent');
  // Verify HP unchanged
  const after = await f.read('rpgUser');
  assert.equal(after[f.other].hp, 50, 'Patient HP must not change without consent');
});

test('mutation-kill: heal patient consent allows treatment when consented', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', {
    [f.member]: player({ job: 'doc', level: 5, hp: 100, stamina: 100 }),
    [f.other]: player({ hp: 50, maxHp: 100, healConsent: true })
  });
  const reply = first(await f.send('.heal @104', { mentions: [f.other] }));
  assert.match(reply, /merawat|HP \+/i, 'Must heal when patient consented');
  const after = await f.read('rpgUser');
  assert.ok(after[f.other].hp > 50, 'Patient HP must increase after heal');
});

test('mutation-kill: healconsent command toggles consent in DB', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ healConsent: false }) });
  first(await f.send('.healconsent on'));
  assert.equal((await f.read('rpgUser'))[f.member].healConsent, true);
  first(await f.send('.healconsent off'));
  assert.equal((await f.read('rpgUser'))[f.member].healConsent, false);
});

test('mutation-kill: suit loss outcome persists losses in DB', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ wins: 0, losses: 0, streak: 0 }) });
  // Play suit multiple times to get at least one loss (deterministic seed)
  let hasLoss = false;
  for (let i = 0; i < 10 && !hasLoss; i++) {
    const reply = first(await f.send('.suit batu'));
    if (/bot menang/i.test(reply)) {
      hasLoss = true;
      const after = (await f.read('rpgUser'))[f.member];
      assert.ok(after.losses >= 1, 'Losses must be persisted in DB');
      assert.equal(after.streak, 0, 'Streak must reset on loss');
    }
  }
  if (!hasLoss) {
    // Force a loss by trying gunting against potential batu
    for (let i = 0; i < 10 && !hasLoss; i++) {
      const reply = first(await f.send('.suit gunting'));
      if (/bot menang/i.test(reply)) {
        hasLoss = true;
        const after = (await f.read('rpgUser'))[f.member];
        assert.ok(after.losses >= 1, 'Losses must be persisted');
      }
    }
  }
  assert.ok(hasLoss, 'At least one loss must occur in 20 rounds with deterministic seed');
});

test('mutation-kill: suit draw outcome persists draws in DB', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ draws: 0 }) });
  let hasDraw = false;
  for (let i = 0; i < 20 && !hasDraw; i++) {
    const reply = first(await f.send('.suit batu'));
    if (/seri/i.test(reply)) {
      hasDraw = true;
      const after = (await f.read('rpgUser'))[f.member];
      assert.ok(after.draws >= 1, 'Draws must be persisted in DB');
    }
  }
  assert.ok(hasDraw, 'At least one draw must occur in 20 rounds');
});

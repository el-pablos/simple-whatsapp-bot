const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');
const rpg = require('../src/lib/rpg-engine');
const { addPoint } = require('../src/commands/main/points');

function first(replies) { assert.equal(replies.length, 1); return replies[0].text; }
const player = extra => ({ ...rpg.defaultPlayer(), ...extra });

test('dispatcher: profile shows level, EXP, Mooncoin, bank, W/L/D and group points', async t => {
  const f = await fixture(t);
  const seeded = player({ level: 3, exp: 45, money: 120, bank: 55, wins: 2, losses: 1, streak: 2 });
  await f.seed('rpgUser', { [f.member]: seeded });
  await f.seed('points', { [f.group]: { [f.member]: 36 } });
  const profile = first(await f.send('.me'));
  assert.match(profile, /Level: 3/);
  assert.match(profile, /EXP: 45\/300/);
  assert.match(profile, /Mooncoin: 120 MC/);
  assert.match(profile, /Bank: 55 MC/);
  assert.match(profile, /W\/L\/D: 2\/1\/0.*streak: 2/);
  assert.match(profile, /Poin grup: 36/);
  // Profile must not write to RPG or points DB
  assert.deepEqual(await f.read('rpgUser'), { [f.member]: seeded });
});

test('dispatcher: .points and .points top show group chat points separately from RPG EXP', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 10 }) });
  await f.seed('points', { [f.group]: { [f.member]: 42, [f.other]: 17 } });
  assert.match(first(await f.send('.points')), /: 42/);
  assert.match(first(await f.send('.points top')), /42 poin/);
  assert.match(first(await f.send('.points top')), /17 poin/);
  // RPG EXP must not change from reading points
  assert.equal((await f.read('rpgUser'))[f.member].exp, 10);
});

test('reward: duplicate txId awards EXP once and does not double game points', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 40 }) });
  const txId = 'fixture-dup-round';
  await addPoint(f.group, f.member, 5, { outcome: 'win', txId });
  await addPoint(f.group, f.member, 5, { outcome: 'win', txId });
  await f.flush();
  const state = await f.read('rpgUser');
  assert.equal(state[f.member].exp, 45, 'EXP must increase by 5 exactly once');
  assert.equal(state[f.member].wins, 1, 'wins must be 1 (idempotent)');
  const points = await f.read('points');
  assert.equal(points[f.group]?.[f.member] ?? 0, 0, 'reward must not write the legacy points file');
  assert.equal(state.$moonveil.gamePoints[f.group][f.member], 5);
  assert.match(first(await f.send('.points')), /: 5$/);
  assert.match(first(await f.send('.points top')), /5 poin/);
});

test('dispatcher: two distinct quiz rounds each earn exactly one reward', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 40 }) });
  // Deterministic quiz: force question index 1 (2+2=4) via Math.random mock
  t.mock.method(Math, 'random', () => 0.25);
  assert.match(first(await f.send('.quiz start', { id: 'quiz-a' })), /2 \+ 2/);
  assert.match(first(await f.send('4', { id: 'answer-a' })), /Benar/);
  assert.match(first(await f.send('.quiz start', { id: 'quiz-b' })), /2 \+ 2/);
  assert.match(first(await f.send('.quiz 4', { id: 'answer-b' })), /Benar/);
  await f.flush();
  // Each quiz gives 3 points + 1 passive chat per answer = 7 total chat points
  assert.match(first(await f.send('.points')), /: 7/);
  // EXP: 40 + 3 + 3 = 46
  assert.equal((await f.read('rpgUser'))[f.member].exp, 46);
});

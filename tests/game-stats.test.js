const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');
const rpg = require('../src/lib/rpg-engine');

const player = extra => ({ ...rpg.defaultPlayer(), ...extra });
const first = replies => { assert.equal(replies.length, 1); return replies[0].text; };

test('game stats: win outcome increments wins, streak, and awards EXP', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 0, wins: 0, streak: 0 }) });
  // Direct awardPlay call with outcome=win
  const result = await rpg.awardPlay(f.member, { amount: 5, outcome: 'win', txId: 'test-win-1' });
  assert.equal(result.awarded, true);
  assert.equal(result.outcome, 'win');
  assert.equal(result.statsDelta.wins, 1, 'wins must increment by 1');
  assert.equal(result.statsDelta.streak, 1, 'streak must increment by 1');
  assert.equal(result.statsDelta.losses, 0);
  const after = (await f.read('rpgUser'))[f.member];
  assert.equal(after.wins, 1);
  assert.equal(after.streak, 1);
  assert.equal(after.exp, 5);
});

test('game stats: loss outcome increments losses, resets streak', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 10, wins: 3, losses: 0, streak: 3 }) });
  const result = await rpg.awardPlay(f.member, { amount: 2, outcome: 'loss', txId: 'test-loss-1' });
  assert.equal(result.statsDelta.losses, 1);
  assert.equal(result.statsDelta.streak, -3, 'streak must reset to 0 (delta = 0 - 3 = -3)');
  const after = (await f.read('rpgUser'))[f.member];
  assert.equal(after.losses, 1);
  assert.equal(after.streak, 0);
  assert.equal(after.exp, 12, 'EXP still gained even on loss');
});

test('game stats: draw outcome increments draws, preserves streak', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 0, wins: 1, draws: 0, streak: 2 }) });
  const result = await rpg.awardPlay(f.member, { amount: 3, outcome: 'draw', txId: 'test-draw-1' });
  assert.equal(result.statsDelta.draws, 1);
  assert.equal(result.statsDelta.streak, 0, 'streak unchanged on draw');
  const after = (await f.read('rpgUser'))[f.member];
  assert.equal(after.draws, 1);
  assert.equal(after.streak, 2);
});

test('game stats: null outcome awards EXP without changing win/loss/streak', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 0, wins: 5, losses: 2, streak: 3 }) });
  const result = await rpg.awardPlay(f.member, { amount: 4, outcome: null, txId: 'test-null-1' });
  assert.equal(result.statsDelta.wins, 0);
  assert.equal(result.statsDelta.losses, 0);
  assert.equal(result.statsDelta.streak, 0);
  const after = (await f.read('rpgUser'))[f.member];
  assert.equal(after.wins, 5);
  assert.equal(after.exp, 4);
});

test('achievements: firstWin unlocked on first win', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ wins: 0, achievements: [] }) });
  const result = await rpg.awardPlay(f.member, { amount: 1, outcome: 'win', txId: 'ach-1' });
  assert.ok(result.newAchievements.some(a => a.id === 'firstWin'), 'firstWin must unlock');
  const after = (await f.read('rpgUser'))[f.member];
  assert.ok(after.achievements.includes('firstWin'));
});

test('achievements: streak3 unlocks at streak 3, not before', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ wins: 2, streak: 2, achievements: ['firstWin'] }) });
  // Win 3rd → streak = 3 → streak3 unlocks
  const result = await rpg.awardPlay(f.member, { amount: 1, outcome: 'win', txId: 'ach-streak3-1' });
  assert.ok(result.newAchievements.some(a => a.id === 'streak3'), 'streak3 must unlock at streak 3');
  const after = (await f.read('rpgUser'))[f.member];
  assert.ok(after.achievements.includes('streak3'));
  assert.equal(after.streak, 3);
});

test('achievements: no duplicate achievement on repeated wins', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ wins: 1, streak: 1, achievements: ['firstWin'] }) });
  const result = await rpg.awardPlay(f.member, { amount: 1, outcome: 'win', txId: 'ach-nodup-1' });
  assert.ok(!result.newAchievements.some(a => a.id === 'firstWin'), 'firstWin must not re-unlock');
  const after = (await f.read('rpgUser'))[f.member];
  const firstWinCount = after.achievements.filter(a => a === 'firstWin').length;
  assert.equal(firstWinCount, 1, 'firstWin must appear exactly once');
});

test('achievements: streak resets on loss, streak achievement already earned stays', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ wins: 5, losses: 0, streak: 5, achievements: ['firstWin', 'streak3', 'streak5'] }) });
  const result = await rpg.awardPlay(f.member, { amount: 1, outcome: 'loss', txId: 'ach-reset-1' });
  assert.equal(result.statsDelta.streak, -5);
  assert.equal(result.newAchievements.length, 0, 'no new achievement on loss');
  const after = (await f.read('rpgUser'))[f.member];
  assert.ok(after.achievements.includes('streak5'), 'already earned achievement stays');
  assert.equal(after.streak, 0);
});

test('game stats: duplicate awardPlay with same txId does not double stats', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ wins: 0, exp: 0 }) });
  const r1 = await rpg.awardPlay(f.member, { amount: 5, outcome: 'win', txId: 'dup-stats-1' });
  const r2 = await rpg.awardPlay(f.member, { amount: 5, outcome: 'win', txId: 'dup-stats-1' });
  assert.equal(r1.awarded, true);
  assert.equal(r2.awarded, true, 'receipt replay returns same awarded=true');
  // Receipt replay returns the SAME result object — statsDelta is from first execution, not second
  assert.equal(r2.statsDelta.wins, 1, 'receipt returns original delta (not re-executed)');
  // But persisted state must NOT have doubled
  const after = (await f.read('rpgUser'))[f.member];
  assert.equal(after.wins, 1, 'wins must be exactly 1 (not 2)');
  assert.equal(after.exp, 5, 'exp must be exactly 5 (not 10)');
});

test('profile: displays wins/losses/draws/streak and achievements', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ wins: 5, losses: 2, draws: 1, streak: 3, achievements: ['firstWin', 'streak3'] }) });
  const reply = first(await f.send('.profile'));
  assert.match(reply, /5.*2.*1/i, 'W/L/D must appear');
  assert.match(reply, /streak.*3/i, 'streak must appear');
});

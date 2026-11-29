const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');
const rpg = require('../src/lib/rpg-engine');

const QUESTIONS = [
  { q: 'Ibukota Indonesia?', a: 'jakarta' },
  { q: '2 + 2 = ?', a: '4' },
  { q: 'Warna bendera Jepang?', a: 'putih merah' },
  { q: 'Siapa penemu lampu?', a: 'thomas edison' },
  { q: 'Planet terbesar di tata surya?', a: 'jupiter' }
];

const player = extra => ({ ...rpg.defaultPlayer(), ...extra });
const first = replies => { assert.equal(replies.length, 1); return replies[0].text; };

function promptOf(text) {
  const line = text.split('\n')[0];
  const hit = QUESTIONS.find(q => line.includes(q.q));
  assert.ok(hit, `prompt quiz gak dikenali: ${line}`);
  return hit;
}

test('game→EXP: correct quiz answer grants exact EXP delta, chat point stays separate', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 45 }) });

  const start = first(await f.send('.quiz'));
  const question = promptOf(start);

  const replies = await f.send(question.a);
  assert.match(replies[0].text, /Benar/);

  await f.flush();
  const state = await f.read('rpgUser');
  const after = state[f.member];
  const points = await f.read('points');

  const correct = require('../config').games.quiz.pointsForCorrect;
  assert.equal(after.exp, 45 + correct, 'EXP harus naik tepat sebanyak poin game');
  assert.equal(after.level, 1, 'level tidak boleh naik di bawah ambang');
  assert.equal(points[f.group]?.[f.member], correct + 1, 'poin = quiz + passive chat (1 non-command message)');
  assert.equal(after.money, 100, 'EXP game tidak menyentuh Mooncoin');
});

test('game→EXP: crossing the level threshold levels up once and reports it', async t => {
  const f = await fixture(t);
  const correct = require('../config').games.quiz.pointsForCorrect;
  await f.seed('rpgUser', { [f.member]: player({ exp: 100 - correct, hp: 40, maxHp: 100 }) });

  const start = first(await f.send('.quiz'));
  const question = promptOf(start);
  const replies = await f.send(question.a);
  assert.match(replies[0].text, /Benar/);

  const after = (await f.read('rpgUser'))[f.member];
  assert.equal(after.level, 2, 'harus naik ke level 2');
  assert.equal(after.exp, 0, 'sisa EXP harus 0 setelah pas naik');
  assert.equal(after.maxHp, 120, 'maxHp naik 20 per level');
  assert.equal(after.hp, 120, 'HP penuh setelah level up');
  assert.equal(after.maxStamina, 110, 'maxStamina naik 10 per level');
});

test('game→EXP: unregistered player gets chat point but no RPG record is invented', async t => {
  const f = await fixture(t);
  const start = first(await f.send('.quiz'));
  const question = promptOf(start);
  await f.send(question.a);

  await f.flush();
  const correct = require('../config').games.quiz.pointsForCorrect;
  assert.equal((await f.read('points'))[f.group]?.[f.member], correct + 1, 'poin = quiz + passive chat');
  const state = await f.read('rpgUser');
  assert.equal(state[f.member], undefined, 'tidak boleh auto-daftar diam-diam');
});

test('game→EXP: duplicate delivery of the same answer does not double award', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 45 }) });
  const correct = require('../config').games.quiz.pointsForCorrect;

  const start = first(await f.send('.quiz'));
  const question = promptOf(start);
  const answer = f.envelope(question.a, { id: 'dup-answer' });
  const replies = await f.batch(answer, answer);

  assert.match(replies[0].text, /Benar/);
  const after = (await f.read('rpgUser'))[f.member];
  assert.equal(after.exp, 45 + correct, 'EXP cuma boleh nambah sekali');
});

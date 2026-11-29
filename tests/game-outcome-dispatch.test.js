const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');
const rpg = require('../src/lib/rpg-engine');
const config = require('../config');

const player = extra => ({ ...rpg.defaultPlayer(), ...extra });
const first = replies => { assert.equal(replies.length, 1); return replies[0].text; };
const last = replies => replies[replies.length - 1].text;
const join = replies => replies.map(r => r.text).join('\n');

// ---------------------------------------------------------------------------
// Answer-extraction tables (mirrors the production command source verbatim).
// Each entry: { match: regex against the start reply, answer: correct text }.
// ---------------------------------------------------------------------------

const TEBAKKATA_WORDS = ['komputer', 'program', 'javascript', 'whatsapp', 'modular',
  'teknologi', 'internet', 'database', 'aplikasi', 'indonesia', 'sarapan',
  'jendela', 'kulkas', 'gitar', 'sepeda', 'kelelawar', 'perpustakaan',
  'handuk', 'kacamata', 'payung'];

const SIAPAAKU = [
  { clue: 'presiden pertama Indonesia', answer: 'soekarno' },
  { clue: 'menemukan telepon', answer: 'alexander graham bell' },
  { clue: 'pahlawan dari Aceh', answer: 'cut nyak dhien' },
  { clue: 'menemukan bola lampu', answer: 'thomas edison' },
  { clue: 'merumuskan Pancasila', answer: 'soekarno' },
  { clue: 'penulis kitab Sutasoma', answer: 'tantular' },
  { clue: 'bapak kemerdekaan Bangladesh', answer: 'sheikh mujibur rahman' }
];

const CAKLONTONG = [
  { q: 'kucing suka tidur di atas keyboard', a: 'karena mau ngetik tikus' },
  { q: 'gedung makin tinggi tapi gak pernah pindah', a: 'fondasi' },
  { q: 'bebek punya kaki datar', a: 'karena kalo punya kaki runcing bakal tenggelom' },
  { q: 'kamu punya tapi orang lain pakai lebih sering', a: 'nama' },
  { q: 'polisi pakai baju biru', a: 'biar gak kelihatan kalau ngumpat' }
];

const TEKATEKI = [
  { q: 'bisa kamu pegang tapi gak bisa lihat', a: 'janji' },
  { q: 'makin ditebal makin tipis', a: 'pensil' },
  { q: 'ada di ujung sana tapi gak pernah kesampean', a: 'horizon' },
  { q: 'gak punya kaki tapi bisa lari', a: 'air' },
  { q: 'banyak kunci tapi gak bisa bikin pintu', a: 'piano' },
  { q: 'naik tapi gak pernah turun', a: 'umur' },
  { q: 'kasih ke orang lain tapi tetap milikmu', a: 'nama' }
];

const HANGMAN_WORDS = ['javascript', 'whatsapp', 'indonesia', 'komputer',
  'internet', 'database', 'moonveil', 'bot', 'game', 'rpg'];

const BENDERAS = [
  { desc: 'merah putih)', country: 'indonesia' },
  { desc: 'putih dengan lingkaran merah', country: 'jepang' },
  { desc: 'merah dengan bintang', country: 'cina' },
  { desc: 'merah putih biru kuning', country: 'malaysia' },
  { desc: 'merah putih dengan bulan sabit', country: 'singapura' },
  { desc: 'merah putih biru)', country: 'thailand' },
  { desc: 'merah putih biru horizontal', country: 'belanda' },
  { desc: 'biru putih merah vertikal', country: 'prancis' },
  { desc: 'hijau putih merah vertikal', country: 'italia' },
  { desc: 'hijau kuning biru', country: 'brazil' }
];

const EMOJIS = [
  { emoji: '🍎', answer: 'buah' },
  { emoji: '🐶', answer: 'hewan' },
  { emoji: '⚽', answer: 'olahraga' },
  { emoji: '🚗', answer: 'kendaraan' },
  { emoji: '🎸', answer: 'alat musik' },
  { emoji: '☀️', answer: 'cuaca' },
  { emoji: '🍔', answer: 'makanan' },
  { emoji: '📱', answer: 'elektronik' }
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Send a plain-text (non-command) answer through the dispatcher.
async function answer(f, text) {
  return f.send(text);
}

// Assert EXP increased by exactly `expected` points, and chat points persisted.
async function assertExpAndPoints(f, before, expectedExp, label, expectedChatPoints) {
  await f.flush();
  const state = await f.read('rpgUser');
  const after = state[f.member];
  assert.equal(after.exp, before.exp + expectedExp,
    `${label}: EXP must increase by exactly ${expectedExp} (was ${before.exp}, now ${after.exp})`);
  const points = await f.read('points');
  const chatPts = points[f.group]?.[f.member] ?? 0;
  if (expectedChatPoints !== undefined) {
    assert.equal(chatPts, expectedChatPoints,
      `${label}: chat points must be ${expectedChatPoints} (got ${chatPts})`);
  } else {
    assert.ok(chatPts > 0, `${label}: chat points must be saved (got ${chatPts})`);
  }
}

// Assert persisted stats changed by exactly the given deltas.
async function assertStatDelta(f, before, { wins = 0, losses = 0, draws = 0, streak = null }, label) {
  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  assert.equal(after.wins - before.wins, wins, `${label}: wins delta must be ${wins}`);
  assert.equal(after.losses - before.losses, losses, `${label}: losses delta must be ${losses}`);
  assert.equal(after.draws - before.draws, draws, `${label}: draws delta must be ${draws}`);
  if (streak !== null) {
    assert.equal(after.streak - before.streak, streak, `${label}: streak delta must be ${streak}`);
  }
}

// ===========================================================================
// TRIVIA GAMES — 10 games via the dispatcher
// Each: seed player exp:0 → start → answer correctly → assert EXP + chat points
// ===========================================================================

test('tebakkata: correct answer awards exact EXP and saves chat points', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const start = first(await f.send('.tebakkata'));
  const scrambled = start.match(/\*([A-Z]+)\*/)[1].toLowerCase();
  // Find the original word by matching sorted letters.
  const solved = TEBAKKATA_WORDS.find(w =>
    w.split('').sort().join('') === scrambled.split('').sort().join('') && w !== scrambled);
  assert.ok(solved, `could not solve scrambled word: ${scrambled}`);

  const replies = await answer(f, solved);
  assert.match(last(replies), /Benar/);

  const pts = config.games.tebakkata.pointsForCorrect;
  // 1 non-command message (the answer) → passive chat point = 1
  await assertExpAndPoints(f, before, pts, 'tebakkata', pts + 1);
});

test('tebakangka: binary-search correct answer awards exact EXP and saves chat points', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  first(await f.send('.tebakangka'));

  // Binary search 1–100 using the "too small / too big" feedback.
  let lo = 1, hi = 100, solved = false, attempts = 0;
  let passiveMsgs = 0; // count non-command messages
  while (lo <= hi && attempts < 25) {
    const mid = Math.floor((lo + hi) / 2);
    const replies = await answer(f, String(mid));
    passiveMsgs++;
    const txt = last(replies);
    if (/Benar/i.test(txt)) { solved = true; break; }
    if (/kecil/i.test(txt)) lo = mid + 1;
    else if (/besar/i.test(txt)) hi = mid - 1;
    else break; // unexpected reply
    attempts++;
  }
  assert.ok(solved, 'tebakangka must be solved via binary search');

  const pts = config.games.tebakangka.pointsForCorrect;
  await assertExpAndPoints(f, before, pts, 'tebakangka', pts + passiveMsgs);
});

test('math: correct computed answer awards exact EXP and saves chat points', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const start = first(await f.send('.math'));
  const soal = start.match(/(\d+)\s*([+\-*])\s*(\d+)/);
  assert.ok(soal, `math problem not found in: ${start}`);
  const a = parseInt(soal[1]), b = parseInt(soal[3]);
  const correct = soal[2] === '+' ? a + b : soal[2] === '-' ? a - b : a * b;

  const replies = await answer(f, String(correct));
  assert.match(last(replies), /Benar/);

  const pts = config.games.quiz.pointsForCorrect; // math reuses quiz points
  await assertExpAndPoints(f, before, pts, 'math', pts + 1);
});

test('siapaaku: correct answer awards exact EXP and saves chat points', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const start = first(await f.send('.siapaaku'));
  const hit = SIAPAAKU.find(p => start.includes(p.clue));
  assert.ok(hit, `siapaaku clue not recognized: ${start}`);

  const replies = await answer(f, hit.answer);
  assert.match(last(replies), /Benar/);

  await assertExpAndPoints(f, before, 4, 'siapaaku', 4 + 1);
});

test('caklontong: correct answer awards exact EXP and saves chat points', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const start = first(await f.send('.caklontong'));
  const hit = CAKLONTONG.find(q => start.includes(q.q));
  assert.ok(hit, `caklontong question not recognized: ${start}`);

  const replies = await answer(f, hit.a);
  assert.match(last(replies), /Benar/);

  await assertExpAndPoints(f, before, 5, 'caklontong', 5 + 1);
});

test('tekateki: correct answer awards exact EXP and saves chat points', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const start = first(await f.send('.tekateki'));
  const hit = TEKATEKI.find(r => start.includes(r.q));
  assert.ok(hit, `tekateki riddle not recognized: ${start}`);

  const replies = await answer(f, hit.a);
  assert.match(last(replies), /Benar/);

  await assertExpAndPoints(f, before, 3, 'tekateki', 3 + 1);
});

test('hangman: correct full-word answer awards exact EXP and saves chat points', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  first(await f.send('.hangman'));

  // Try each word from the list until one is accepted.
  let solved = false, passiveMsgs = 0;
  for (const w of HANGMAN_WORDS) {
    const replies = await answer(f, w);
    passiveMsgs++;
    if (/Benar/i.test(last(replies))) { solved = true; break; }
    // Some words produce "Salah" (wrong guess) — continue.
  }
  assert.ok(solved, 'hangman must be solved by trying the word list');

  await assertExpAndPoints(f, before, 5, 'hangman', 5 + passiveMsgs);
});

test('tebakbom: finding all safe cells awards exact EXP and saves chat points', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  // The deterministic RNG places 3 bombs randomly among cells 1-9 on each
  // .tebakbom start. We must open all 6 safe cells without hitting a bomb.
  // Since each restart advances the RNG (new bomb layout), we systematically
  // try all C(9,6)=84 six-cell subsets until one avoids all bombs.
  const cells = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  function combos(arr, k) {
    if (k === 0) return [[]];
    if (arr.length < k) return [];
    const [first, ...rest] = arr;
    return [
      ...combos(rest, k - 1).map(c => [first, ...c]),
      ...combos(rest, k)
    ];
  }
  const subsets = combos(cells, 6);

  let won = false, passiveMsgs = 0;
  for (const subset of subsets) {
    await f.send('.tebakbom'); // restart (command → no passive point)
    let hitBomb = false;
    for (const cell of subset) {
      const replies = await answer(f, String(cell));
      passiveMsgs++;
      const txt = last(replies);
      if (/BOOM/i.test(txt)) { hitBomb = true; break; }
      if (/Kamu temuin/i.test(txt)) { won = true; break; }
    }
    if (won) break;
  }
  assert.ok(won, 'tebakbom must be won by finding all 6 safe cells via systematic retry');

  // EXP: only the winning game awards +5 (losing games award nothing).
  // Chat points: +5 from winning game addPoint + passiveMsgs × 1 per non-command.
  await assertExpAndPoints(f, before, 5, 'tebakbom', 5 + passiveMsgs);
});

test('tebakbendera: correct answer awards exact EXP and saves chat points', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const start = first(await f.send('.tebakbendera'));
  const hit = BENDERAS.find(b => start.includes(b.desc));
  assert.ok(hit, `tebakbendera description not recognized: ${start}`);

  const replies = await answer(f, hit.country);
  assert.match(last(replies), /Benar/);

  await assertExpAndPoints(f, before, 4, 'tebakbendera', 4 + 1);
});

test('tebakemoji: correct answer awards exact EXP and saves chat points', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const start = first(await f.send('.tebakemoji'));
  const hit = EMOJIS.find(e => start.includes(e.emoji));
  assert.ok(hit, `tebakemoji emoji not recognized: ${start}`);

  const replies = await answer(f, hit.answer);
  assert.match(last(replies), /Benar/);

  await assertExpAndPoints(f, before, 3, 'tebakemoji', 3 + 1);
});

// ===========================================================================
// GAMBLING GAMES — suit, casino, roulette, slot, dadu
// Assert response AND persisted win/loss/draw stats in DB
// ===========================================================================

test('suit: .suit batu produces a response and persists win/loss/draw stats', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0, wins: 0, losses: 0, draws: 0, streak: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const replies = await f.send('.suit batu');
  const txt = last(replies);
  assert.match(txt, /Kamu: batu/, 'suit must echo the player choice');

  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  // The outcome is deterministic (seeded RNG). Exactly one stat must change.
  const dWin = after.wins - before.wins;
  const dLoss = after.losses - before.losses;
  const dDraw = after.draws - before.draws;
  const totalDelta = dWin + dLoss + dDraw;
  assert.equal(totalDelta, 1, `suit must persist exactly one outcome (got W=${dWin} L=${dLoss} D=${dDraw})`);

  // Verify the persisted stat matches the response text.
  if (/Kamu menang/i.test(txt)) {
    assert.equal(dWin, 1, 'win response must persist wins+1');
    assert.equal(after.exp, before.exp + 2, 'win must award +2 EXP');
  } else if (/Bot menang/i.test(txt)) {
    assert.equal(dLoss, 1, 'loss response must persist losses+1');
    assert.equal(after.exp, before.exp, 'loss must award 0 EXP');
  } else if (/Seri/i.test(txt)) {
    assert.equal(dDraw, 1, 'draw response must persist draws+1');
    assert.equal(after.exp, before.exp, 'draw must award 0 EXP');
  } else {
    assert.fail(`unrecognized suit outcome: ${txt}`);
  }
});

test('casino: outcome persisted as win or loss in DB stats', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0, wins: 0, losses: 0, draws: 0, streak: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const replies = await f.send('.casino genap');
  const txt = last(replies);
  assert.match(txt, /Dadu:/, 'casino must show dice result');

  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  const dWin = after.wins - before.wins;
  const dLoss = after.losses - before.losses;
  const totalDelta = dWin + dLoss;
  assert.equal(totalDelta, 1, `casino must persist exactly one outcome (got W=${dWin} L=${dLoss})`);

  if (/Kamu menang/i.test(txt)) {
    assert.equal(dWin, 1, 'casino win must persist wins+1');
    assert.equal(after.exp, before.exp + 3, 'casino win must award +3 EXP');
  } else if (/Kamu kalah/i.test(txt)) {
    assert.equal(dLoss, 1, 'casino loss must persist losses+1');
    assert.equal(after.exp, before.exp, 'casino loss must award 0 EXP');
  } else {
    assert.fail(`unrecognized casino outcome: ${txt}`);
  }
});

test('casino ganjil: outcome persisted as win or loss in DB stats', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0, wins: 0, losses: 0, draws: 0, streak: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const replies = await f.send('.casino ganjil');
  const txt = last(replies);
  assert.match(txt, /Dadu:/, 'casino ganjil must show dice result');

  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  const dWin = after.wins - before.wins;
  const dLoss = after.losses - before.losses;
  assert.equal(dWin + dLoss, 1, `casino ganjil must persist exactly one outcome`);

  if (/Kamu menang/i.test(txt)) {
    assert.equal(dWin, 1);
    assert.equal(after.exp, before.exp + 3);
  } else {
    assert.equal(dLoss, 1);
    assert.equal(after.exp, before.exp);
  }
});

test('roulette: outcome persisted as win or loss in DB stats', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0, wins: 0, losses: 0, draws: 0, streak: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const replies = await f.send('.roulette merah');
  const txt = last(replies);
  assert.match(txt, /Roulette:/, 'roulette must show result');

  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  const dWin = after.wins - before.wins;
  const dLoss = after.losses - before.losses;
  assert.equal(dWin + dLoss, 1, `roulette must persist exactly one outcome`);

  if (/Kamu menang/i.test(txt)) {
    assert.equal(dWin, 1, 'roulette win must persist wins+1');
    // payout is 2 for red/black, 10 for green
    const payoutMatch = txt.match(/\+(\d+)\s*poin/);
    const payout = payoutMatch ? parseInt(payoutMatch[1]) : 2;
    assert.equal(after.exp, before.exp + payout, `roulette win must award +${payout} EXP`);
  } else if (/Kamu kalah/i.test(txt)) {
    assert.equal(dLoss, 1, 'roulette loss must persist losses+1');
    assert.equal(after.exp, before.exp, 'roulette loss must award 0 EXP');
  } else {
    assert.fail(`unrecognized roulette outcome: ${txt}`);
  }
});

test('roulette hitam: outcome persisted as win or loss in DB stats', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0, wins: 0, losses: 0, draws: 0, streak: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const replies = await f.send('.roulette hitam');
  const txt = last(replies);
  assert.match(txt, /Roulette:/);

  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  const dWin = after.wins - before.wins;
  const dLoss = after.losses - before.losses;
  assert.equal(dWin + dLoss, 1, `roulette hitam must persist exactly one outcome`);

  if (/Kamu menang/i.test(txt)) {
    assert.equal(dWin, 1);
    assert.equal(after.exp, before.exp + 2);
  } else {
    assert.equal(dLoss, 1);
    assert.equal(after.exp, before.exp);
  }
});

test('roulette hijau: outcome persisted as win or loss in DB stats', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0, wins: 0, losses: 0, draws: 0, streak: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const replies = await f.send('.roulette hijau');
  const txt = last(replies);
  assert.match(txt, /Roulette:/);

  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  const dWin = after.wins - before.wins;
  const dLoss = after.losses - before.losses;
  assert.equal(dWin + dLoss, 1, `roulette hijau must persist exactly one outcome`);

  if (/Kamu menang/i.test(txt)) {
    assert.equal(dWin, 1);
    assert.equal(after.exp, before.exp + 10, 'roulette green win pays +10');
  } else {
    assert.equal(dLoss, 1);
    assert.equal(after.exp, before.exp);
  }
});

test('slot: outcome persisted in DB stats (jackpot win, two-same loss, or no-match no-op)', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0, wins: 0, losses: 0, draws: 0, streak: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const replies = await f.send('.slot');
  const txt = last(replies);
  assert.match(txt, /🎰/, 'slot must show reels');

  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  const dWin = after.wins - before.wins;
  const dLoss = after.losses - before.losses;

  if (/JACKPOT/i.test(txt)) {
    // 3 same → win
    assert.equal(dWin, 1, 'slot jackpot must persist wins+1');
    const payoutMatch = txt.match(/\+(\d+)\s*poin/);
    const payout = payoutMatch ? parseInt(payoutMatch[1]) : 5;
    assert.equal(after.exp, before.exp + payout, `slot jackpot must award +${payout} EXP`);
  } else if (/Dua sama/i.test(txt)) {
    // 2 same → loss (addPoint 0 with outcome loss)
    assert.equal(dLoss, 1, 'slot two-same must persist losses+1');
    assert.equal(after.exp, before.exp, 'slot two-same must award 0 EXP');
  } else if (/Gak ada yang sama/i.test(txt)) {
    // no match → no addPoint call at all
    assert.equal(dWin + dLoss, 0, 'slot no-match must not change any stat');
    assert.equal(after.exp, before.exp, 'slot no-match must award 0 EXP');
  } else {
    assert.fail(`unrecognized slot outcome: ${txt}`);
  }
});

test('dadu: roll of 6 persists win, other rolls persist no stat change', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0, wins: 0, losses: 0, draws: 0, streak: 0 });
  await f.seed('rpgUser', { [f.member]: before });

  const replies = await f.send('.dadu');
  const txt = last(replies);
  assert.match(txt, /lempar dadu:/, 'dadu must show the roll');

  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  const dWin = after.wins - before.wins;
  const dLoss = after.losses - before.losses;

  if (/Angka 6/i.test(txt)) {
    assert.equal(dWin, 1, 'dadu roll=6 must persist wins+1');
    assert.equal(after.exp, before.exp + 2, 'dadu roll=6 must award +2 EXP');
  } else {
    // Non-6 roll → no addPoint call, no stat change, no EXP
    assert.equal(dWin + dLoss, 0, 'dadu non-6 roll must not change any stat');
    assert.equal(after.exp, before.exp, 'dadu non-6 roll must award 0 EXP');
  }
});

// ===========================================================================
// Cross-cutting: trivia correct answers do NOT change win/loss/draw stats
// ===========================================================================

test('trivia stats isolation: tebakkata correct answer awards EXP but leaves W/L/D unchanged', async t => {
  const f = await fixture(t);
  const before = player({ exp: 0, wins: 3, losses: 2, draws: 1, streak: 5 });
  await f.seed('rpgUser', { [f.member]: before });

  const start = first(await f.send('.tebakkata'));
  const scrambled = start.match(/\*([A-Z]+)\*/)[1].toLowerCase();
  const solved = TEBAKKATA_WORDS.find(w =>
    w.split('').sort().join('') === scrambled.split('').sort().join('') && w !== scrambled);
  assert.ok(solved, `could not solve scrambled word: ${scrambled}`);

  await answer(f, solved);
  await assertStatDelta(f, before, { wins: 0, losses: 0, draws: 0, streak: 0 }, 'tebakkata stats isolation');
  await assertExpAndPoints(f, before, config.games.tebakkata.pointsForCorrect, 'tebakkata stats isolation');
});

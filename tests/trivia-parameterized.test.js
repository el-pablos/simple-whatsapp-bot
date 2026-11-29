// Parameterized dispatcher tests for the 18 remaining trivia and PvP games.
// Each trivia game is started via the real command dispatcher, the question is
// read from the reply, answered correctly, and EXP + chat points are asserted.
// PvP games (connect4, suitpvp, tictactoe) exercise start → move → win and
// assert W/EXP/points persisted. ww/skata assert lobby → join → start.

const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./support/chat-fixture');
const rpg = require('../src/lib/rpg-engine');
const config = require('../config');
const skata = require('../src/lib/sambung-kata');
const ww = require('../src/lib/werewolf');

const player = extra => ({ ...rpg.defaultPlayer(), ...extra });
const first = replies => { assert.equal(replies.length, 1, `expected one reply, got ${replies.length}`); return replies[0].text; };
const groupReply = (replies, group) => {
  const r = replies.find(x => x.jid === group);
  assert.ok(r, 'expected a group reply');
  return r.text;
};

// Trivia games award points via fire-and-forget addPoint(...).catch(). The RPG
// transaction writes immediately, but the points DB write sits in the cache
// writeQueue and only hits disk on the next flush. A single f.flush() drains the
// queue but leaves a tiny window before it is readable; two flushes guarantee
// durability so the read-back reflects the awarded points.
const settle = async f => { await f.flush(); await f.flush(); };

// ---------------------------------------------------------------------------
// Trivia datasets — clue substrings are matched against the live reply text to
// resolve the correct answer, so the test never hardcodes a specific question.
// ---------------------------------------------------------------------------

const TRIVIA = [
  { name: 'tebakanime', points: 4, items: [
    ['Ninja berambut pirang', 'naruto'], ['Kapten bajak laut karet', 'luffy'],
    ['Saiyan yang suka makan', 'goku'], ['Prajurit terkuat di Pasukan Pengintai', 'levi'],
    ['Pahlawan botak', 'saitama'], ['Pemilik Death Note', 'light yagami'],
    ['Alchemist muda', 'edward elric'],
  ]},
  { name: 'tebakchara', points: 4, items: [
    ['Tukang ledeng baju merah', 'mario'], ['Landak biru super cepat', 'sonic'],
    ['Pahlawan Hyrule', 'link'], ['Dewa perang Yunani', 'kratos'],
    ['Petualang wanita penggali artefak', 'lara croft'], ['Spartan super soldier', 'master chief'],
    ['Penyihir bermata kuning dari Rivia', 'geralt'], ['Pahlawan macho', 'duke nukem'],
  ]},
  { name: 'tebaklagu', points: 4, items: [
    ['Potong bebek angsa', 'potong bebek angsa'], ['Balonku ada lima', 'balonku'],
    ['Aku seorang kapiten', 'aku seorang kapiten'], ['Cicak cicak di dinding', 'cicak di dinding'],
    ['Naik delman isi dua', 'naik delman'],
  ]},
  { name: 'tebaklirik', points: 4, items: [
    ['Aku ingin begini', 'bento'], ['Dan terakhir ku ingin', 'di sini'],
    ['Bersamamu waktu terasa berhenti', 'berhenti'], ['Sahabat sejati tak pernah berpaling', 'sahabat sejati'],
    ['Karena dirimu', 'dirimu'],
  ]},
  { name: 'tebaklogo', points: 4, items: [
    ['Mesin pencari terbesar', 'google'], ['logonya buah yang digigit', 'apple'],
    ['logonya tanda centang', 'nike'], ['logonya huruf M kuning', 'mcdonalds'],
    ['Minuman bersoda', 'coca cola'], ['logonya tiga elips', 'toyota'],
    ['Elektronik Korea', 'samsung'], ['logonya huruf f biru', 'facebook'],
  ]},
  { name: 'tebaknegara', points: 4, items: [
    ['Negara kepulauan terbesar', 'indonesia'], ['Negara sakura', 'jepang'],
    ['Negara kanguru', 'australia'], ['Negara menara Eiffel', 'prancis'],
    ['Negara pizza dan pasta', 'italia'], ['Negara tembok besar', 'cina'],
    ['Negara matador', 'spanyol'], ['Negara vodka', 'rusia'],
    ['Negara piramida', 'mesir'], ['Negara k-pop', 'korea selatan'],
  ]},
  { name: 'tebakfilm', points: 4, items: [
    ['cinta di kapal yang tenggelam', 'titanic'], ['superhero kelelawar dari Gotham', 'batman'],
    ['dinosaurus dan taman tema', 'jurassic park'], ['robot dari luar angkasa', 'wall-e'],
    ['balita yang bisa bicara', 'baby boss'], ['ikan clownfish', 'finding nemo'],
    ['cincin yang harus dihancurkan', 'lord of the rings'], ['superhero dari Marvel', 'spiderman'],
  ]},
  { name: 'tebakkalimat', points: 3, items: [
    ['Gajah itu', 'besar'], ['Air itu', 'penuh'], ['Matahari', 'terbit'],
    ['Orang lapar butuh', 'makan'], ['Buku itu dipakai untuk', 'membaca'],
  ]},
  { name: 'tebakkimia', points: 4, items: [
    ['unsur "H"', 'hidrogen'], ['unsur "O"', 'oksigen'], ['unsur "C"', 'karbon'],
    ['unsur "N"', 'nitrogen'], ['unsur "Fe"', 'besi'], ['unsur "Au"', 'emas'],
    ['unsur "Ag"', 'perak'], ['unsur "Na"', 'natrium'], ['unsur "K"', 'kalium'],
    ['unsur "Ca"', 'kalsium'],
  ]},
  { name: 'tebakhewan', points: 3, items: [
    ['Hewan darat terbesar', 'gajah'], ['Hewan tertinggi', 'jerapah'],
    ['Predator laut bergigi tajam', 'hiu'], ['Kadal raksasa dari Indonesia', 'komodo'],
    ['Burung terbesar', 'burung unta'], ['Mamalia laut yang pintar', 'lumba-lumba'],
    ['Hewan berkantung dari Australia', 'kanguru'], ['Beruang hitam putih', 'panda'],
  ]},
  { name: 'tebakgambar', points: 4, items: [
    ['tempat tinggal manusia', 'rumah'], ['tempat belajar', 'sekolah'],
    ['tempat jual beli', 'pasar'], ['tempat berobat', 'rumah sakit'],
    ['tempat pesawat lepas landas', 'bandara'],
  ]},
];

const FAMILY100 = [
  ['Nama buah berwarna merah', 'apel'],
  ['Nama hewan yang bisa terbang', 'burung'],
  ['Nama negara di Asia Tenggara', 'indonesia'],
  ['Nama olahraga pakai bola', 'sepak bola'],
  ['Nama warna pelangi', 'merah'],
];

function answerFromItems(text, items) {
  for (const [clue, answer] of items) {
    if (text.includes(clue)) return answer;
  }
  assert.fail(`no clue matched in reply: ${text}`);
}

// ---------------------------------------------------------------------------
// Trivia: start → read question → answer correctly → EXP + points persisted
// ---------------------------------------------------------------------------

for (const g of TRIVIA) {
  test(`trivia ${g.name}: correct answer grants EXP + chat points`, async t => {
    const f = await fixture(t);
    await f.seed('rpgUser', { [f.member]: player({ exp: 50 }) });

    const start = first(await f.send(`.${g.name}`));
    assert.match(start, /Jawab.*langsung di chat/);

    const answer = answerFromItems(start, g.items);
    const replies = await f.send(answer);
    assert.match(replies[0].text, /Benar/);

    await settle(f);
    const after = (await f.read('rpgUser'))[f.member];
    assert.equal(after.exp, 50 + g.points, `EXP must rise by exactly ${g.points}`);

    await f.flush();
    const points = await f.read('points');
    assert.equal(points[f.group]?.[f.member], g.points + 1, 'points = game reward + 1 passive chat');
  });
}

// ---------------------------------------------------------------------------
// family100: each accepted answer grants +5 EXP and +5 points
// ---------------------------------------------------------------------------

test('trivia family100: correct answer grants EXP + points (session stays open)', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 50 }) });

  const start = first(await f.send('.family100'));
  assert.match(start, /Ada \d+ jawaban/);

  const answer = answerFromItems(start, FAMILY100);
  const replies = await f.send(answer);
  assert.match(replies[0].text, /Benar/);

  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  assert.equal(after.exp, 50 + 5, 'EXP must rise by exactly 5');

  await f.flush();
    const points = await f.read('points');
  assert.equal(points[f.group]?.[f.member], 5 + 1, 'points = 5 reward + 1 passive chat');

  // Clean up the still-open session.
  await f.send('.family100 stop');
});

// ---------------------------------------------------------------------------
// cakadual: awards +1 point immediately on invocation (no answer needed)
// ---------------------------------------------------------------------------

test('cakadual: invocation grants +1 EXP and +1 point immediately', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 50 }) });

  const reply = first(await f.send('.cakadual'));
  assert.match(reply, /Cak Adual/);

  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  assert.equal(after.exp, 51, 'EXP must rise by exactly 1');

  await f.flush();
    const points = await f.read('points');
  // cakadual is a command (no passive chat point), so total = 1.
  assert.equal(points[f.group]?.[f.member], 1, 'points = 1 (command, no passive)');
});

// ---------------------------------------------------------------------------
// tod: returns truth/dare prompts (no points awarded)
// ---------------------------------------------------------------------------

test('tod: truth and dare return prompts without awarding points', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', { [f.member]: player({ exp: 50 }) });

  const truth = first(await f.send('.tod truth'));
  assert.match(truth, /Truth:/);

  const dare = first(await f.send('.tod dare'));
  assert.match(dare, /Dare:/);

  await f.flush();
  const after = (await f.read('rpgUser'))[f.member];
  assert.equal(after.exp, 50, 'tod must not award EXP');

  await f.flush();
    const points = await f.read('points');
  assert.equal(points[f.group]?.[f.member], undefined, 'tod must not award chat points');
});

// ---------------------------------------------------------------------------
// PvP: connect4 — start → join → moves → vertical win, W persisted
// ---------------------------------------------------------------------------

test('pvp connect4: start, join, vertical-four win persists W + EXP + points', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', {
    [f.member]: player({ exp: 50, wins: 0 }),
    [f.other]: player({ exp: 50, wins: 0 }),
  });

  assert.match(first(await f.send('.connect4 start', { sender: f.member })), /Connect 4 dimulai/);
  assert.match(first(await f.send('.connect4 join', { sender: f.other })), /P2 join/);

  // P1 (member, red) builds a vertical four in column 1; P2 (other, yellow) fills column 2.
  const moves = [
    [f.member, '1'], [f.other, '2'],
    [f.member, '1'], [f.other, '2'],
    [f.member, '1'], [f.other, '2'],
    [f.member, '1'],
  ];
  let winText = '';
  for (const [sender, col] of moves) {
    const replies = await f.send(`.connect4 ${col}`, { sender });
    winText = replies[replies.length - 1].text;
  }
  assert.match(winText, /menang/);

  await f.flush();
  const state = await f.read('rpgUser');
  assert.equal(state[f.member].wins, 1, 'winner wins must be 1');
  assert.equal(state[f.member].exp, 55, 'winner EXP must rise by 5');
  assert.equal(state[f.other].wins, 0, 'loser wins must stay 0');

  await f.flush();
    const points = await f.read('points');
  assert.equal(points[f.group]?.[f.member], 5, 'winner gets 5 points');
});

// ---------------------------------------------------------------------------
// PvP: suitpvp — challenge → accept → both choose → win, W persisted
// ---------------------------------------------------------------------------

test('pvp suitpvp: challenge, accept, batu-vs-gunting win persists W + EXP + points', async t => {
  const f = await fixture(t);
  await f.seed('rpgUser', {
    [f.member]: player({ exp: 50, wins: 0 }),
    [f.other]: player({ exp: 50, wins: 0 }),
  });

  assert.match(first(await f.send('.suitpvp @104', { sender: f.member, mentions: [f.other] })), /menantang/);
  assert.match(first(await f.send('.suitpvp accept', { sender: f.other })), /Suit PvP dimulai/);

  assert.match(first(await f.send('.suitpvp batu', { sender: f.member })), /Pilihan masuk/);

  const resolve = first(await f.send('.suitpvp gunting', { sender: f.other }));
  assert.match(resolve, /menang/);

  await f.flush();
  const state = await f.read('rpgUser');
  // batu (P1/member) beats gunting (P2/other) → member wins.
  assert.equal(state[f.member].wins, 1, 'winner wins must be 1');
  assert.equal(state[f.member].exp, 53, 'winner EXP must rise by 3');
  assert.equal(state[f.other].wins, 0, 'loser wins must stay 0');

  await f.flush();
    const points = await f.read('points');
  assert.equal(points[f.group]?.[f.member], 3, 'winner gets 3 points');
});

// ---------------------------------------------------------------------------
// PvP: tictactoe — start → join → top-row win, W persisted
// ---------------------------------------------------------------------------

test('pvp tictactoe: start, join, top-row win persists W + EXP + points', async t => {
  const f = await fixture(t);
  const winPoints = config.games.tictactoe.pointsForWin;
  await f.seed('rpgUser', {
    [f.member]: player({ exp: 50, wins: 0 }),
    [f.other]: player({ exp: 50, wins: 0 }),
  });

  assert.match(first(await f.send('.tictactoe start', { sender: f.member })), /Tic Tac Toe dimulai/);
  assert.match(first(await f.send('.tictactoe join', { sender: f.other })), /Pemain 2 join/);

  // X (member) takes positions 1,2,3 (top row); O (other) takes 4,5 (harmless).
  const moves = [
    [f.member, '1'], [f.other, '4'],
    [f.member, '2'], [f.other, '5'],
    [f.member, '3'],
  ];
  let winText = '';
  for (const [sender, pos] of moves) {
    const replies = await f.send(`.tictactoe ${pos}`, { sender });
    winText = replies[replies.length - 1].text;
  }
  assert.match(winText, /Menang/);

  await f.flush();
  const state = await f.read('rpgUser');
  assert.equal(state[f.member].wins, 1, 'winner wins must be 1');
  assert.equal(state[f.member].exp, 50 + winPoints, `winner EXP must rise by ${winPoints}`);
  assert.equal(state[f.other].wins, 0, 'loser wins must stay 0');

  await f.flush();
    const points = await f.read('points');
  assert.equal(points[f.group]?.[f.member], winPoints, `winner gets ${winPoints} points`);
});

// ---------------------------------------------------------------------------
// Lobby games: ww — lobby → join → start
// ---------------------------------------------------------------------------

test('lobby ww: open, join, start dispatches roles and game-start message', async t => {
  const f = await fixture(t);
  ww.stop(f.group);

  const open = groupReply(await f.send('.ww', { sender: f.member }), f.group);
  assert.match(open, /Werewolf\* dibuka/);
  assert.equal(ww.getRoom(f.group).players.length, 1);

  const join = groupReply(await f.send('.ww', { sender: f.other }), f.group);
  assert.match(join, /masuk lobby/);
  assert.equal(ww.getRoom(f.group).players.length, 2);

  const startReplies = await f.send('.ww start', { sender: f.member });
  const startMsg = groupReply(startReplies, f.group);
  assert.match(startMsg, /Werewolf dimulai/);
  assert.equal(ww.getRoom(f.group).status, 'play');

  // Role DMs must be sent to each player.
  const roleDms = startReplies.filter(r => r.jid.endsWith('@s.whatsapp.net') && /Peranmu:/.test(r.text));
  assert.equal(roleDms.length, 2, 'each player must receive a role DM');

  ww.stop(f.group);
});

// ---------------------------------------------------------------------------
// Lobby games: skata — lobby → join → start
// ---------------------------------------------------------------------------

test('lobby skata: open, join, start dispatches opening word', async t => {
  const f = await fixture(t);
  skata.close(f.group);

  const open = groupReply(await f.send('.skata', { sender: f.member }), f.group);
  assert.match(open, /Sambung Kata\* dibuka/);
  assert.equal(skata.getRoom(f.group).players.length, 1);

  const join = groupReply(await f.send('.skata', { sender: f.other }), f.group);
  assert.match(join, /ikut sambung kata/);
  assert.equal(skata.getRoom(f.group).players.length, 2);

  const start = groupReply(await f.send('.skata start', { sender: f.member }), f.group);
  assert.match(start, /Sambung Kata\* dimulai/);
  assert.match(start, /Kata pembuka:/);
  assert.equal(skata.getRoom(f.group).status, 'play');

  skata.close(f.group);
});

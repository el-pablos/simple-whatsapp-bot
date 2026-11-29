const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonveil-games-'));
const database = require('../src/lib/database');
database.basePath = dir;

const skata = require('../src/lib/sambung-kata');
const kbbi = require('../src/lib/kbbi');
const ww = require('../src/lib/werewolf');

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const group = '120363000000001@g.us';
const other = '120363000000002@g.us';
const player = (n) => `62811000000${n}@s.whatsapp.net`;

function fakeSock() {
  const sent = [];
  return { sent, sendMessage: async (jid, body) => { sent.push({ jid, ...body }); return { key: { id: 'r' } }; } };
}

test('kbbi: word list loads and validates real words only', () => {
  assert.ok(kbbi.total > 20000, `kamus terlalu kecil: ${kbbi.total}`);
  assert.equal(kbbi.isValid('makan'), true);
  assert.equal(kbbi.isValid('qwertyuiop'), false);
  assert.equal(kbbi.lastLetter('Makan!'), 'n');
  assert.match(kbbi.randomWord(), /^[a-z\s]+$/);
});

test('sambung kata: lobby, turn order, and answer validation', async () => {
  const sock = fakeSock();
  const cmd = require('../src/commands/main/skata');
  await cmd.execute(sock, { key: { remoteJid: player(1) }, message: { conversation: '.skata' } }, []);
  assert.match(sock.sent.at(-1).text, /cuma bisa di grup/);

  await cmd.execute(sock, { key: { remoteJid: group, participant: player(1) }, message: { conversation: '.skata' } }, []);
  assert.match(sock.sent.at(-1).text, /Sambung Kata\* dibuka/);
  assert.equal(skata.getRoom(group).players.length, 1);

  await cmd.execute(sock, { key: { remoteJid: group, participant: player(2) }, message: { conversation: '.skata' } }, []);
  assert.equal(skata.getRoom(group).players.length, 2);

  const started = skata.start(group, { turnMs: 5000 });
  assert.equal(started.ok, true);
  const room = skata.getRoom(group);
  const first = room.current;
  const second = room.players.find(jid => jid !== first);

  const outOfTurn = skata.answer(group, second, 'makan');
  assert.equal(outOfTurn.consumed, false);

  const wrongPrefix = skata.answer(group, first, 'zzzz');
  assert.equal(wrongPrefix.consumed, true);
  assert.equal(wrongPrefix.ok, false);

  const seed = room.word;
  const expected = kbbi.lastLetter(seed);
  // Cari kata di KBBI yang diawali huruf terakhir kata pembuka, bukan hardcode.
  const KBBI = require('../assets/kbbi.json');
  const candidate = KBBI.find(word => word.startsWith(expected) && word !== seed && kbbi.isValid(word));
  assert.ok(candidate, `tidak ada kandidat buat huruf ${expected}`);

  const ok = skata.answer(group, first, candidate);
  assert.equal(ok.ok, true, ok.message);
  assert.equal(ok.nextPlayer, second);
  assert.equal(skata.answer(group, second, candidate).message.includes('sudah dipakai'), true);
  const secondExpected = kbbi.lastLetter(candidate);
  const secondCandidate = KBBI.find(word => word.startsWith(secondExpected) && word !== candidate && !room.used.has(word));
  assert.ok(secondCandidate, `tidak ada kandidat lanjutan buat huruf ${secondExpected}`);
  assert.equal(skata.answer(group, second, secondCandidate).consumed !== undefined, true);
  skata.close(group);
});

test('sambung kata: timeout eliminates the current player and last one wins points', async () => {
  skata.close(group);
  skata.open(group, player(1));
  skata.join(group, player(1));
  skata.join(group, player(2));
  skata.join(group, player(3));
  const started = skata.start(group, { turnMs: 200 });
  const room = started.room;
  const first = room.current;
  const events = [];
  room.onEnd = event => events.push(event);
  await delay(260);
  const after = skata.getRoom(group);
  assert.ok(after, 'game harus lanjut selama masih ada 2 pemain');
  assert.equal(after.players.includes(first), false, 'pemain yang kehabisan waktu harus gugur');
  assert.equal(after.players.length, 2);
  assert.equal(events[0].reason, 'Waktu habis');
  await delay(700);
  assert.equal(skata.getRoom(group), null, 'game selesai setelah tersisa satu pemain');
  assert.ok(events.some(event => event.winner), 'event pemenang harus terkirim');
  skata.close(group);
});

test('werewolf: 1 pemain gak bisa mulai, komposisi 4 pemain pas', async () => {
  ww.stop(group);
  ww.open(group, player(1));
  ww.join(group, player(1), 'satu');
  const tooFew = ww.start(group);
  assert.equal(tooFew.ok, false);
  assert.match(tooFew.message, /Minimal 2/);
  ww.join(group, player(2), 'dua');

  ww.join(group, player(3), 'tiga');
  ww.join(group, player(4), 'empat');
  const started = ww.start(group, { nightMs: 10000, voteMs: 10000 });
  assert.equal(started.ok, true);
  const roles = started.room.players.map(item => item.role).sort();
  assert.deepEqual(roles, ['doctor', 'seer', 'villager', 'werewolf']);
  assert.equal(started.room.phase, 'night', '4 pemain mulai dari malam');
  ww.stop(group);
});

test('werewolf: night kill, doctor save, and vote lynch', async () => {
  ww.stop(group);
  ww.open(group, player(1));
  for (const n of [1, 2, 3, 4]) ww.join(group, player(n), `p${n}`);
  const started = ww.start(group, { nightMs: 20000, voteMs: 20000 });
  const room = started.room;
  const wolf = room.players.find(item => item.role === 'werewolf');
  const doctor = room.players.find(item => item.role === 'doctor');
  const villager = room.players.find(item => item.role === 'villager');

  assert.equal(ww.act(group, villager.jid, 'kill', 1).ok, false, 'warga tidak boleh membunuh');
  const targetIndex = room.players.findIndex(item => item.jid === villager.jid) + 1;
  assert.equal(ww.act(group, wolf.jid, 'kill', targetIndex).ok, true);

  const saveIndex = room.players.findIndex(item => item.jid === villager.jid) + 1;
  assert.equal(ww.act(group, doctor.jid, 'save', saveIndex).ok, true);

  const night = ww.resolveNight(group);
  assert.equal(night.deaths.length, 0, 'dokter yang jaga harus bikin target selamat');
  assert.equal(villager.alive, true);

  // Wolf votes untuk villager, doctor juga votes villager, biar pasti lynched.
  const vIdx = room.players.findIndex(item => item.jid === villager.jid) + 1;
  assert.equal(ww.vote(group, wolf.jid, vIdx).ok, true);
  assert.equal(ww.vote(group, doctor.jid, vIdx).ok, true);
  const voteResult = ww.resolveVote(group);
  assert.equal(voteResult.lynched?.jid, villager.jid);
  ww.stop(group);
});

function villagerIndex(room, villager) {
  return room.players.findIndex(item => item.jid === villager.jid) + 1;
}

test('werewolf: wolves win when they match the rest, warga win when all wolves die', async () => {
  const alive = (roles, day = 1) => ({ key: 'x@g.us', day, phases: 1, players: roles.map((role, i) => ({ jid: player(i + 1), name: `p${i}`, role, alive: true })) });
  assert.equal(ww.checkWin(alive(['werewolf', 'villager', 'villager', 'werewolf'])), 'werewolf');
  assert.equal(ww.checkWin(alive(['werewolf', 'seer', 'villager'])), null);
  assert.equal(ww.checkWin(alive(['werewolf', 'villager', 'werewolf'])), 'werewolf');
  assert.equal(ww.checkWin(alive(['seer', 'villager', 'doctor'])), 'warga');
  assert.equal(ww.checkWin(alive(['werewolf', 'villager', 'seer', 'doctor'])), null);
  assert.equal(ww.checkWin({ key: 'x@g.us', phases: 0, players: [{ jid: 'a@s.whatsapp.net', role: 'werewolf', alive: true }, { jid: 'b@s.whatsapp.net', role: 'seer', alive: true }] }), null, 'sebelum fase pertama jangan langsung menang');
});

test('werewolf command: start sends role DMs and lobby join works', async () => {
  ww.stop(group);
  const sock = fakeSock();
  const cmd = require('../src/commands/main/ww');
  const say = (n, text) => ({ key: { remoteJid: group, participant: player(n) }, message: { conversation: text } });

  await cmd.execute(sock, say(1, '.ww'), []);
  assert.match(sock.sent.at(-1).text, /Werewolf\* dibuka/);
  for (const n of [2, 3, 4]) await cmd.execute(sock, say(n, '.ww'), []);
  assert.equal(ww.getRoom(group).players.length, 4);

  await cmd.execute(sock, say(1, '.ww start'), ['start']);
  const dms = sock.sent.filter(item => item.jid.endsWith('@s.whatsapp.net') && /Peranmu:/.test(item.text || ''));
  assert.equal(dms.length, 4, 'setiap pemain harus dapat DM peran');
  const wolvesDm = dms.filter(item => /Werewolf/.test(item.text));
  assert.equal(wolvesDm.length, 1);
  ww.stop(group);
});

test('skata answers are ignored outside the game and other groups are isolated', async () => {
  skata.close(group);
  skata.close(other);
  skata.open(other, player(1));
  skata.join(other, player(1));
  skata.join(other, player(2));
  skata.start(other, { turnMs: 5000 });
  const result = skata.answer(group, player(1), 'makan');
  assert.equal(result.consumed, false);
  assert.equal(skata.getRoom(other).status, 'play');
  skata.close(other);
});

test('werewolf: 2 pemain bisa mulai dan komposisi peran menyesuaikan', async () => {
  ww.stop(group);
  ww.open(group, player(1));
  ww.join(group, player(1), 'p1');
  ww.join(group, player(2), 'p2');
  const started = ww.start(group, { nightMs: 20000, voteMs: 20000 });
  assert.equal(started.ok, true, started.message);
  const roles = started.room.players.map(item => item.role).sort();
  assert.deepEqual(roles, ['seer', 'werewolf']);
  assert.equal(started.room.phase, 'day', 'game kecil mulai dari voting dulu');

  assert.deepEqual(ww.composition(2), { werewolf: 1, seer: 1, doctor: 0 });
  assert.deepEqual(ww.composition(4), { werewolf: 1, seer: 1, doctor: 1 });
  assert.deepEqual(ww.composition(8), { werewolf: 2, seer: 1, doctor: 1 });

  const wolf = started.room.players.find(item => item.role === 'werewolf');
  const seer = started.room.players.find(item => item.role === 'seer');
  const seerIndex = started.room.players.findIndex(item => item.jid === seer.jid) + 1;
  assert.equal(ww.vote(group, wolf.jid, seerIndex).ok, true);
  const result = ww.resolveVote(group);
  assert.equal(result.winner, 'werewolf');
  ww.stop(group);
});

test('werewolf: 3 dan 5 pemain dapat komposisi pas', async () => {
  for (const count of [3, 5]) {
    ww.stop(group);
    ww.open(group, player(1));
    for (let i = 1; i <= count; i++) ww.join(group, player(i), `p${i}`);
    const started = ww.start(group, { nightMs: 20000, voteMs: 20000 });
    const roles = started.room.players.map(item => item.role);
    assert.equal(roles.filter(role => role === 'werewolf').length, 1);
    assert.equal(roles.filter(role => role === 'seer').length, 1);
    assert.equal(roles.filter(role => role === 'doctor').length, 1);
    assert.equal(roles.filter(role => role === 'villager').length, count - 3);
    ww.stop(group);
  }
});

test('quiz: jawaban plain text di chat langsung diterima', async () => {
  const sock = fakeSock();
  const quiz = require('../src/commands/main/quiz');
  const answers = require('../src/lib/game-answers');
  const chat = '120363000000009@g.us';
  await quiz.execute(sock, { key: { remoteJid: chat, participant: player(1) }, message: { conversation: '.quiz start' } }, ['start']);
  assert.match(sock.sent.at(-1).text, /Jawab langsung di chat/);

  // Jawaban salah harus dibales "Salah!" biar pemain tau bot masih idup
  const wrongReply = await answers.handle(chat, player(2), 'bukan itu banget');
  assert.ok(wrongReply, 'jawaban salah harus dibales biar gak kelihatannya mati');
  assert.match(wrongReply.text, /Salah/);

  const question = sock.sent.at(-1).text.split('\n')[0];
  const correct = /Ibukota/.test(question) ? 'Jakarta' : /Planet/.test(question) ? 'jupiter' : null;
  if (correct) {
    const reply = await answers.handle(chat, player(2), correct);
    assert.ok(reply, 'jawaban benar harus diterima tanpa command');
    assert.match(reply.text, /Benar!/);
    assert.equal(await answers.handle(chat, player(2), correct), false, 'sesi harus ditutup setelah benar');
  }
  await quiz.execute(sock, { key: { remoteJid: chat }, message: { conversation: '.quiz stop' } }, ['stop']);
});

test('tebakkata: huruf diacak beda dari kata asli dan jawaban diterima', async () => {
  const sock = fakeSock();
  const tebakkata = require('../src/commands/main/tebakkata');
  const answers = require('../src/lib/game-answers');
  const chat = '120363000000010@g.us';
  await tebakkata.execute(sock, { key: { remoteJid: chat, participant: player(1) }, message: { conversation: '.tebakkata start' } }, ['start']);
  const text = sock.sent.at(-1).text;
  const scrambled = text.match(/\*([A-Z]+)\*/)[1].toLowerCase();
  assert.match(text, /Susun jadi kata yang benar/);

  // Jawaban salah harus dibales
  const wrongReply = await answers.handle(chat, player(2), 'zzzz');
  assert.ok(wrongReply, 'jawaban salah harus dibales');
  assert.match(wrongReply.text, /Salah/);

  // Jawaban bener harus diterima
  const candidates = ['komputer', 'program', 'javascript', 'whatsapp', 'modular', 'teknologi', 'internet', 'database', 'aplikasi', 'indonesia', 'sarapan', 'jendela', 'kulkas', 'gitar', 'sepeda', 'kelelawar', 'perpustakaan', 'handuk', 'kacamata', 'payung'];
  const solved = candidates.find(word => word.split('').sort().join('') === scrambled.split('').sort().join('') && word !== scrambled);
  if (solved) {
    const reply = await answers.handle(chat, player(2), solved);
    assert.ok(reply, 'jawaban benar harus diterima');
    assert.match(reply.text, /Benar/);
  }
  await tebakkata.execute(sock, { key: { remoteJid: chat }, message: { conversation: '.tebakkata stop' } }, ['stop']);
});

test('tebakangka: jawaban plain text di chat diterima dan kasih feedback', async () => {
  const sock = fakeSock();
  const tebakangka = require('../src/commands/main/tebakangka');
  const answers = require('../src/lib/game-answers');
  const chat = '120363000000011@g.us';
  await tebakangka.execute(sock, { key: { remoteJid: chat, participant: player(1) }, message: { conversation: '.tebakangka start' } }, ['start']);
  assert.match(sock.sent.at(-1).text, /Jawab langsung di chat/);

  // Jawaban non-angka harus dibales
  const nonNum = await answers.handle(chat, player(2), 'bukan angka');
  assert.ok(nonNum, 'input non-angka harus dibales');
  assert.match(nonNum.text, /1 sampai 100/);

  // Tebak via plain text — harus dapet feedback terlalu kecil/besar
  const tooSmall = await answers.handle(chat, player(2), '1');
  assert.ok(tooSmall, 'jawaban salah harus dibales');
  assert.match(tooSmall.text, /kecil|besar/);

  await tebakangka.execute(sock, { key: { remoteJid: chat }, message: { conversation: '.tebakangka stop' } }, ['stop']);
});

test('math: jawaban plain text di chat diterima dan kasih feedback', async () => {
  const sock = fakeSock();
  const math = require('../src/commands/main/math');
  const answers = require('../src/lib/game-answers');
  const chat = '120363000000012@g.us';
  await math.execute(sock, { key: { remoteJid: chat, participant: player(1) }, message: { conversation: '.math start' } }, ['start']);
  assert.match(sock.sent.at(-1).text, /Jawab langsung di chat/);

  // Jawaban salah harus dibales
  const wrong = await answers.handle(chat, player(2), '99999');
  assert.ok(wrong, 'jawaban salah harus dibales');
  assert.match(wrong.text, /Salah/);

  // Jawaban benar harus diterima
  const soal = sock.sent.at(-1).text.match(/(\d+) ([+\-*]) (\d+)/);
  if (soal) {
    const a = parseInt(soal[1]), b = parseInt(soal[3]);
    const correct = soal[2] === '+' ? a + b : soal[2] === '-' ? a - b : a * b;
    const reply = await answers.handle(chat, player(2), String(correct));
    assert.ok(reply, 'jawaban benar harus diterima');
    assert.match(reply.text, /Benar/);
    assert.equal(await answers.handle(chat, player(2), String(correct)), false, 'sesi harus tutup setelah benar');
  }
  await math.execute(sock, { key: { remoteJid: chat }, message: { conversation: '.math stop' } }, ['stop']);
});

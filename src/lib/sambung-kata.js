const { randomWord, lastLetter, isValid } = require('./kbbi');
const points = require('../commands/main/points');
const { normalizeJid } = require('./permissions');

const rooms = new Map();
const DEFAULT_TURN_MS = 45000;

function id(jid) {
  return normalizeJid(jid) || String(jid || '');
}

function getRoom(chatId) {
  return rooms.get(id(chatId)) || null;
}

function open(chatId, starter) {
  const key = id(chatId);
  const room = { key, players: [], starter: id(starter), status: 'wait', used: new Set(), word: null, current: null, index: 0, timer: null, onEnd: null };
  rooms.set(key, room);
  return room;
}

function close(chatId, reason, send) {
  const room = getRoom(chatId);
  if (!room) return false;
  if (room.timer) clearTimeout(room.timer);
  rooms.delete(room.key);
  if (send && reason) send(reason);
  return true;
}

function join(chatId, jid) {
  const room = getRoom(chatId);
  if (!room || room.status !== 'wait') return { ok: false, message: 'Belum ada sesi sambung kata yang dibuka di grup ini.' };
  const user = id(jid);
  if (room.players.includes(user)) return { ok: false, message: 'Kamu sudah ikut.' };
  room.players.push(user);
  return { ok: true, message: `Ikut sambung kata. Pemain sekarang: ${room.players.length}.` };
}

function seat(room) {
  if (room.timer) clearTimeout(room.timer);
  room.current = room.players[room.index % room.players.length];
  room.timer = setTimeout(() => {
    eliminate(room.key, room.current, 'Waktu habis');
  }, room.turnMs || DEFAULT_TURN_MS);
  if (room.timer.unref) room.timer.unref();
}

function start(chatId, opts = {}) {
  const room = getRoom(chatId);
  if (!room || room.status !== 'wait') return { ok: false, message: 'Belum ada sesi sambung kata yang dibuka di grup ini.' };
  if (room.players.length < 2) return { ok: false, message: 'Minimal 2 pemain buat mulai sambung kata.' };
  room.status = 'play';
  room.used = new Set();
  room.word = randomWord();
  room.used.add(room.word);
  room.index = 0;
  room.turnMs = opts.turnMs || DEFAULT_TURN_MS;
  seat(room);
  return { ok: true, room, word: room.word, next: lastLetter(room.word) };
}

function answer(chatId, jid, text) {
  const room = getRoom(chatId);
  if (!room || room.status !== 'play') return { ok: false, consumed: false };
  const user = id(jid);
  if (user !== room.current) return { ok: false, consumed: false, message: `Sekarang giliran @${room.current.split('@')[0]}.` };

  const word = String(text || '').trim().toLowerCase().replace(/[^a-z]/g, '');
  const expected = lastLetter(room.word);
  if (!word) return { ok: false, consumed: false };
  if (!isValid(word)) return { ok: false, consumed: true, message: `"${word}" bukan kata dasar yang dikenal. Coba kata lain.` };
  if (room.used.has(word)) return { ok: false, consumed: true, message: `"${word}" sudah dipakai di game ini.` };
  if (!word.startsWith(expected)) return { ok: false, consumed: true, message: `Harus diawali huruf "${expected}".` };

  room.used.add(word);
  room.word = word;
  room.index++;
  seat(room);
  return { ok: true, consumed: true, word, next: lastLetter(word), nextPlayer: room.current };
}

async function eliminate(chatId, user, reason) {
  const room = getRoom(chatId);
  if (!room || room.status !== 'play' || user !== room.current) return;
  if (room.timer) clearTimeout(room.timer);
  const loser = room.players.indexOf(user);
  if (loser !== -1) room.players.splice(loser, 1);
  if (room.players.length <= 1) {
    const winner = room.players[0];
    rooms.delete(room.key);
    if (winner) {
      try { await points.addPoint(room.key, winner, 50); } catch (error) { console.error('Sambung kata point error:', error.message); }
    }
    if (room.onEnd) room.onEnd({ winner, reason, chatId: room.key });
    return;
  }
  if (loser === room.players.length) room.index = 0;
  seat(room);
  if (room.onEnd) room.onEnd({ eliminated: user, reason, chatId: room.key });
}

module.exports = { rooms, open, join, start, answer, eliminate, close, getRoom, DEFAULT_TURN_MS };

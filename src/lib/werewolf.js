const { normalizeJid } = require('./permissions');

const rooms = new Map();
const DEFAULT_NIGHT_MS = 60000;
const DEFAULT_VOTE_MS = 60000;

function id(jid) {
  return normalizeJid(jid) || String(jid || '');
}

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getRoom(chatId) {
  return rooms.get(id(chatId)) || null;
}

function alive(room) {
  return room.players.filter(player => player.alive);
}

function wolves(room) {
  return alive(room).filter(player => player.role === 'werewolf');
}

function open(chatId, starter) {
  const room = { key: id(chatId), players: [], starter: id(starter), status: 'wait', phase: null, phases: 0, timer: null, votes: new Map(), night: { kill: new Map(), save: null, check: null }, day: 0, onEvent: null };
  rooms.set(room.key, room);
  return room;
}

function join(chatId, jid, name) {
  const room = getRoom(chatId);
  if (!room || room.status !== 'wait') return { ok: false, message: 'Belum ada lobby werewolf di grup ini. Mulai pakai .ww' };
  const user = id(jid);
  if (room.players.some(player => player.jid === user)) return { ok: false, message: 'Kamu sudah masuk lobby.' };
  room.players.push({ jid: user, name: String(name || user.split('@')[0]), role: null, alive: true });
  return { ok: true, message: `Masuk lobby. Pemain: ${room.players.length}.` };
}

// Komposisi peran ngikutin jumlah pemain, jadi 2 orang pun bisa main.
function composition(count) {
  if (count <= 2) return { werewolf: 1, seer: 1, doctor: 0 };
  if (count <= 6) return { werewolf: 1, seer: 1, doctor: 1 };
  if (count <= 9) return { werewolf: 2, seer: 1, doctor: 1 };
  return { werewolf: Math.max(2, Math.floor(count / 4)), seer: 1, doctor: 1 };
}

function assignRoles(room) {
  const count = room.players.length;
  const setup = composition(count);
  const wolfCount = setup.werewolf;
  const order = shuffle(room.players.map(player => player.jid));
  const roleMap = new Map();
  order.slice(0, wolfCount).forEach(jid => roleMap.set(jid, 'werewolf'));
  if (setup.seer) roleMap.set(order[wolfCount], 'seer');
  if (setup.doctor) roleMap.set(order[wolfCount + 1], 'doctor');
  order.slice(wolfCount + (setup.seer ? 1 : 0) + (setup.doctor ? 1 : 0)).forEach(jid => roleMap.set(jid, 'villager'));
  room.players.forEach(player => { player.role = roleMap.get(player.jid) || 'villager'; });
}

function scheduleNight(room) {
  room.phase = 'night';
  room.votes = new Map();
  room.night = { kill: new Map(), save: null, check: null };
  if (room.timer) clearTimeout(room.timer);
  room.timer = setTimeout(() => resolveNight(room.key), room.nightMs);
  if (room.timer.unref) room.timer.unref();
}

function start(chatId, opts = {}) {
  const room = getRoom(chatId);
  if (!room || room.status !== 'wait') return { ok: false, message: 'Belum ada lobby werewolf di grup ini. Mulai pakai .ww' };
  if (room.players.length < 2) return { ok: false, message: 'Minimal 2 pemain buat werewolf. Ajak satu temen lagi.' };
  room.status = 'play';
  room.nightMs = opts.nightMs || DEFAULT_NIGHT_MS;
  room.voteMs = opts.voteMs || DEFAULT_VOTE_MS;
  assignRoles(room);
  // Pemain dikit (2-3) mulai dari siang biang voting dulu, jadi gak langsung kalah jadi sasaran.
  if (room.players.length <= 3) scheduleDay(room);
  else scheduleNight(room);
  return { ok: true, room };
}

function emit(room, event) {
  if (room.onEvent) room.onEvent(event);
}

function scheduleDay(room) {
  room.phase = 'day';
  room.votes = new Map();
  if (room.timer) clearTimeout(room.timer);
  room.timer = setTimeout(() => resolveVote(room.key), room.voteMs);
  if (room.timer.unref) room.timer.unref();
  emit(room, { type: 'vote_start', day: room.day || 1, players: room.players });
}

function beginNight(room) {
  scheduleNight(room);
  emit(room, { type: 'night_start', day: room.day + 1, players: room.players });
}

function resolveNight(chatId) {
  const room = getRoom(chatId);
  if (!room || room.phase !== 'night') return null;
  if (room.timer) clearTimeout(room.timer);
  room.day++;
  room.phases++;

  const tally = new Map();
  for (const target of room.night.kill.values()) tally.set(target, (tally.get(target) || 0) + 1);
  const ranked = [...tally.entries()].sort((a, b) => b[1] - a[1]);
  const victim = ranked.length && ranked[0][1] > 0 ? ranked[0][0] : null;
  const saved = victim && room.night.save === victim;
  const deaths = [];

  if (victim && !saved) {
    const player = room.players.find(item => item.jid === victim);
    if (player && player.alive) {
      player.alive = false;
      deaths.push(player);
    }
  }

  const winner = checkWin(room);
  if (winner) return finish(room, winner, deaths);

  emit(room, { type: 'night_result', deaths, saved: Boolean(saved && victim), day: room.day, players: room.players });
  scheduleDay(room);
  return { deaths, saved: Boolean(saved && victim) };
}

function act(chatId, jid, kind, target) {
  const room = getRoom(chatId);
  if (!room || room.status !== 'play') return { ok: false, message: 'Tidak ada permainan werewolf yang jalan.' };
  const player = room.players.find(item => item.jid === id(jid));
  if (!player || !player.alive) return { ok: false, message: 'Kamu bukan pemain aktif.' };
  const targetPlayer = room.players[target - 1];
  if (!targetPlayer) return { ok: false, message: 'Nomor pemain tidak ada di daftar.' };

  if (kind === 'kill') {
    if (player.role !== 'werewolf') return { ok: false, message: 'Aksi itu bukan buat peranmu.' };
    if (room.phase !== 'night') return { ok: false, message: 'Aksi itu cuma bisa malam.' };
    if (targetPlayer.role === 'werewolf') return { ok: false, message: 'Jangan makan teman sendiri.' };
    room.night.kill.set(player.jid, targetPlayer.jid);
    return { ok: true, message: `Target dibisikkan: ${targetPlayer.name}.` };
  }

  if (kind === 'check') {
    if (player.role !== 'seer') return { ok: false, message: 'Aksi itu bukan buat peranmu.' };
    if (room.phase !== 'night') return { ok: false, message: 'Aksi itu cuma bisa malam.' };
    room.night.check = targetPlayer.jid;
    return { ok: true, message: `${targetPlayer.name} itu ${targetPlayer.role === 'werewolf' ? 'WEREWOLF' : 'bukan werewolf'}.` };
  }

  if (kind === 'save') {
    if (player.role !== 'doctor') return { ok: false, message: 'Aksi itu bukan buat peranmu.' };
    if (room.phase !== 'night') return { ok: false, message: 'Aksi itu cuma bisa malam.' };
    room.night.save = targetPlayer.jid;
    return { ok: true, message: `Kamu jaga ${targetPlayer.name} malam ini.` };
  }

  return { ok: false, message: 'Aksi tidak dikenal.' };
}

function vote(chatId, jid, target) {
  const room = getRoom(chatId);
  if (!room || room.phase !== 'day') return { ok: false, message: 'Voting cuma bisa siang.' };
  const player = room.players.find(item => item.jid === id(jid));
  if (!player || !player.alive) return { ok: false, message: 'Kamu bukan pemain aktif.' };
  const targetPlayer = room.players[target - 1];
  if (!targetPlayer || !targetPlayer.alive) return { ok: false, message: 'Target tidak valid.' };
  if (targetPlayer.jid === player.jid) return { ok: false, message: 'Gak bisa vote diri sendiri.' };
  room.votes.set(player.jid, targetPlayer.jid);
  return { ok: true, message: `Vote masuk: ${targetPlayer.name}.` };
}

function resolveVote(chatId) {
  const room = getRoom(chatId);
  if (!room || room.phase !== 'day') return null;
  if (room.timer) clearTimeout(room.timer);
  room.phases++;

  const tally = new Map();
  for (const target of room.votes.values()) tally.set(target, (tally.get(target) || 0) + 1);
  const ranked = [...tally.entries()].sort((a, b) => b[1] - a[1]);
  let lynched = null;
  if (ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1])) {
    const player = room.players.find(item => item.jid === ranked[0][0]);
    if (player && player.alive) {
      player.alive = false;
      lynched = player;
    }
  }

  const winner = checkWin(room);
  if (winner) return finish(room, winner, lynched ? [lynched] : []);

  emit(room, { type: 'vote_result', lynched, votes: ranked.length, day: room.day, players: room.players });
  beginNight(room);
  return { lynched };
}

function checkWin(room) {
  const wolfAlive = wolves(room).length;
  const others = alive(room).length - wolfAlive;
  if (wolfAlive === 0) return 'warga';
  // Sebelum fase pertama selesai, jangan langsung nyatakan kalah.
  if (!room.phases) return null;
  if (wolfAlive >= others) return 'werewolf';
  return null;
}

function finish(room, winner, deaths) {
  if (room.timer) clearTimeout(room.timer);
  room.status = 'done';
  rooms.delete(room.key);
  emit(room, { type: 'end', winner, deaths, players: room.players });
  return { winner, deaths };
}

function stop(chatId) {
  const room = getRoom(chatId);
  if (!room) return false;
  if (room.timer) clearTimeout(room.timer);
  rooms.delete(room.key);
  return true;
}

module.exports = { rooms, open, join, start, beginNight, scheduleDay, composition, resolveNight, resolveVote, act, vote, stop, getRoom, checkWin, DEFAULT_NIGHT_MS, DEFAULT_VOTE_MS };

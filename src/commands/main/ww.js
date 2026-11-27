const { open, join, start, composition, act, vote, stop, getRoom } = require('../../lib/werewolf');
const { getSender, getTargetJid } = require('../../lib/permissions');

const ROLE_TEXT = {
  werewolf: '🌙 *Werewolf*. Tiap malam pilih warga buat dimakan lewat DM: .ww kill <nomor>',
  seer: '🔮 *Peramal*. Tiap malam cek satu orang: .ww cek <nomor>',
  doctor: '🩺 *Dokter*. Tiap malam jaga satu orang: .ww selamatkan <nomor>',
  villager: '👤 *Warga*. Siang hari ikut voting siapa yang dibuang.'
};

function roster(room) {
  return room.players.map((player, index) => `${index + 1}. @${player.jid.split('@')[0]}${player.alive ? '' : ' (mati)'}`).join('\n');
}

async function sendRoles(sock, room) {
  for (const player of room.players) {
    const team = player.role === 'werewolf'
      ? room.players.filter(item => item.role === 'werewolf' && item.jid !== player.jid).map(item => item.name).join(', ')
      : null;
    await sock.sendMessage(player.jid, {
      text: [
        `Peranmu: ${ROLE_TEXT[player.role]}`,
        team ? `Teman werewolf: ${team}` : '',
        '',
        '*Daftar pemain:*',
        roster(room),
        '',
        'Simpan pesan ini. Aksi malam cuma lewat DM ke bot.'
      ].filter(Boolean).join('\n')
    }).catch(() => {});
  }
}

function wire(sock, chatId, msg, room) {
  room.onEvent = event => {
    if (event.type === 'vote_start') {
      return sock.sendMessage(chatId, {
        text: [
          `🗳️ *SIANG ${event.day}* — voting dimulai.`,
          'Vote pakai *.ww vote <nomor>* atau tag orangnya. Voting seri = tidak ada yang diberantas.',
          '',
          '*Daftar pemain:*',
          roster(room)
        ].join('\n'),
        mentions: room.players.filter(player => player.alive).map(player => player.jid)
      }, { quoted: msg });
    }
    if (event.type === 'night_start') {
      return sock.sendMessage(chatId, { text: `🌙 *MALAM ${event.day}* — werewolf pilih target, peramal cek, dokter jaga. Semua lewat DM ke bot, 60 detik.` }, { quoted: msg });
    }
    if (event.type === 'night_result') {
      const killed = event.deaths.map(player => `@${player.jid.split('@')[0]}`).join(', ');
      return sock.sendMessage(chatId, {
        text: [
          event.deaths.length ? `☠️ Malam ini korban: ${killed}` : '🌅 Malam ini tidak ada korban.',
          event.saved ? '(dokter berhasil menyelamatkan seseorang)' : '',
          '',
          '🗳️ *SIANG* — vote pakai .ww vote @user atau .ww vote <nomor>. 60 detik.'
        ].filter(Boolean).join('\n'),
        mentions: event.deaths.map(player => player.jid)
      }, { quoted: msg });
    }
    if (event.type === 'vote_result') {
      return sock.sendMessage(chatId, {
        text: event.lynched
          ? `🔨 Diberantas: @${event.lynched.jid.split('@')[0]} (${event.lynched.role})`
          : '🔨 Voting seri, tidak ada yang diberantas.',
        mentions: event.lynched ? [event.lynched.jid] : undefined
      }, { quoted: msg });
    }
    if (event.type === 'end') {
      const roles = event.players.map(player => `@${player.jid.split('@')[0]}: ${player.role}`).join('\n');
      return sock.sendMessage(chatId, {
        text: [
          event.winner === 'werewolf' ? '🌙 *WEREWOLF MENANG*' : '🏅 *WARGA MENANG*',
          '',
          '*Peran semua pemain:*',
          roles
        ].join('\n'),
        mentions: event.players.map(player => player.jid)
      }, { quoted: msg });
    }
  };
}

module.exports = {
  name: 'ww',
  description: 'Werewolf: werewolf, peramal, dokter, voting warga',
  usage: '.ww (buka/join) | .ww start (min. 2) | .ww kill/cek/selamatkan <nomor> (DM) | .ww vote <@user|nomor> | .ww stop',
  async execute(sock, msg, args) {
    const chatId = msg.key.remoteJid;
    const sender = getSender(msg);
    const sub = (args[0] || '').toLowerCase();
    const room = getRoom(chatId);

    if (sub === 'stop') {
      return sock.sendMessage(chatId, { text: stop(chatId) ? 'Werewolf dihentikan.' : 'Gak ada permainan werewolf yang jalan.' }, { quoted: msg });
    }

    if (['kill', 'cek', 'selamatkan', 'vote'].includes(sub)) {
      if (!room) return sock.sendMessage(chatId, { text: 'Gak ada permainan werewolf yang jalan.' }, { quoted: msg });
      let target = parseInt(args[1], 10);
      if (!Number.isInteger(target)) {
        const mentioned = getTargetJid(msg);
        target = mentioned ? room.players.findIndex(player => player.jid === mentioned) + 1 : NaN;
      }
      if (!Number.isInteger(target) || target < 1) {
        return sock.sendMessage(chatId, { text: 'Sebutin nomor pemain (contoh: .ww vote 2) atau tag orangnya.' }, { quoted: msg });
      }
      const result = sub === 'vote' ? vote(chatId, sender, target) : act(chatId, sender, sub, target);
      return sock.sendMessage(chatId, { text: result.message }, { quoted: msg });
    }

    if (!chatId.endsWith('@g.us')) {
      return sock.sendMessage(chatId, { text: 'Lobby werewolf cuma bisa dibuka di grup. Aksi malam tetap lewat DM.' }, { quoted: msg });
    }

    if (!room) {
      const fresh = open(chatId, sender);
      join(chatId, sender, sender.split('@')[0]);
      return sock.sendMessage(chatId, {
        text: [
          '🌙 *Werewolf* dibuka!',
          'Ketik *.ww* buat ikut. Minimal 4 pemain, lalu *.ww start*.',
          `Pemain (1): @${sender.split('@')[0]}`
        ].join('\n'),
        mentions: [sender]
      }, { quoted: msg });
    }

    if (sub === 'start') {
      const result = start(chatId);
      if (!result.ok) return sock.sendMessage(chatId, { text: result.message }, { quoted: msg });
      wire(sock, chatId, msg, result.room);
      await sendRoles(sock, result.room);
      const setup = composition(result.room.players.length);
      const firstPhase = result.room.phase === 'day' ? 'siang (voting dulu)' : 'malam';
      await sock.sendMessage(chatId, {
        text: [
          `🌙 *Werewolf dimulai* — ${result.room.players.length} pemain.`,
          `Komposisi: ${setup.werewolf} werewolf, ${setup.seer ? '1 peramal' : 'tanpa peramal'}, ${setup.doctor ? '1 dokter' : 'tanpa dokter'}.`,
          result.room.players.length <= 3
            ? 'Mode kilat: mulai dari siang, voting dulu sebelum malam.'
            : `Mulai dari ${firstPhase}.`,
          'Peran dikirim ke DM masing-masing. Cek DM sekarang.'
        ].join('\n')
      }, { quoted: msg });
      return;
    }

    if (room.status === 'play') {
      return sock.sendMessage(chatId, {
        text: [
          `Status: *${room.phase === 'night' ? 'malam' : 'siang'}* (hari ${room.day})`,
          '*Daftar pemain:*',
          roster(room),
          '',
          'Aksi malam lewat DM: .ww kill/cek/selamatkan <nomor>. Voting siang: .ww vote <nomor|@user>.'
        ].join('\n'),
        mentions: room.players.map(player => player.jid)
      }, { quoted: msg });
    }

    const joined = join(chatId, sender, sender.split('@')[0]);
    if (!joined.ok) return sock.sendMessage(chatId, { text: joined.message }, { quoted: msg });
    return sock.sendMessage(chatId, {
      text: `@${sender.split('@')[0]} masuk lobby. Pemain: ${room.players.length}. Ketik .ww start kalau udah lengkap.`,
      mentions: [sender]
    }, { quoted: msg });
  }
};

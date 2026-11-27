const { open, join, start, close, getRoom } = require('../../lib/sambung-kata');
const { getSender } = require('../../lib/permissions');

function announce(sock, chatId, msg) {
  return (event) => {
    if (event.winner) {
      return sock.sendMessage(chatId, {
        text: `🏆 @${event.winner.split('@')[0]} menang sambung kata! +50 poin`,
        mentions: [event.winner]
      }, { quoted: msg });
    }
    if (event.eliminated) {
      const room = getRoom(chatId);
      const next = room ? room.current : null;
      return sock.sendMessage(chatId, {
        text: [
          `${event.reason}: @${event.eliminated.split('@')[0]} gugur.`,
          next ? `Giliran @${next.split('@')[0]}, lanjut dari *${room.word.toUpperCase()}* (huruf *${room.word.slice(-1).toUpperCase()}*)` : ''
        ].filter(Boolean).join('\n'),
        mentions: [event.eliminated, next].filter(Boolean)
      }, { quoted: msg });
    }
  };
}

module.exports = {
  name: 'skata',
  description: 'Game sambung kata dari kamus KBBI',
  usage: '.skata (buka/join) | .skata start | jawab langsung di chat | .skata stop',
  async execute(sock, msg, args) {
    const chatId = msg.key.remoteJid;
    if (!chatId || !chatId.endsWith('@g.us')) {
      return sock.sendMessage(chatId, { text: 'Game ini cuma bisa di grup.' }, { quoted: msg });
    }
    const sender = getSender(msg);
    const sub = (args[0] || '').toLowerCase();
    const room = getRoom(chatId);

    if (sub === 'stop' || sub === 'nyerah') {
      const closed = close(chatId, 'Sambung kata di grup ini udah ditutup.', body => sock.sendMessage(chatId, { text: body }, { quoted: msg }));
      return closed || sock.sendMessage(chatId, { text: 'Gak ada sesi sambung kata di grup ini.' }, { quoted: msg });
    }

    if (!room) {
      const fresh = open(chatId, sender);
      fresh.onEnd = announce(sock, chatId, msg);
      fresh.players.push(sender);
      return sock.sendMessage(chatId, {
        text: [
          '🎮 *Sambung Kata* dibuka!',
          '',
          `Ketik *.skata* buat ikut, *.skata start* buat mulai (minimal 2 pemain).`,
          `Pemain (1): @${sender.split('@')[0]}`
        ].join('\n'),
        mentions: [sender]
      }, { quoted: msg });
    }

    if (sub === 'start') {
      const result = start(chatId);
      if (!result.ok) return sock.sendMessage(chatId, { text: result.message }, { quoted: msg });
      return sock.sendMessage(chatId, {
        text: [
          '🎮 *Sambung Kata* dimulai!',
          '',
          `Kata pembuka: *${result.word.toUpperCase()}*`,
          `Nyambung pakai huruf *${result.next.toUpperCase()}*`,
          `Giliran: @${result.room.current.split('@')[0]}`,
          `Pemain: ${result.room.players.length}`,
          '',
          'Jawab langsung di chat, gak perlu command. Kata harus ada di KBBI dan belum dipakai.'
        ].join('\n'),
        mentions: result.room.players
      }, { quoted: msg });
    }

    const joined = join(chatId, sender);
    if (!joined.ok) return sock.sendMessage(chatId, { text: joined.message }, { quoted: msg });
    const players = getRoom(chatId).players;
    return sock.sendMessage(chatId, {
      text: `@${sender.split('@')[0]} ikut sambung kata. Pemain sekarang: ${players.length}.`,
      mentions: players
    }, { quoted: msg });
  }
};

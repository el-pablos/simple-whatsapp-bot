const { addPoint } = require('./points');
const { getSender } = require('../../lib/permissions');

const CHOICES = ['batu', 'gunting', 'kertas'];
const games = {};

module.exports = {
  name: 'suitpvp',
  description: 'Suit PvP: lawan teman di grup, bukan lawan bot',
  usage: '.suitpvp @user | terima: .suitpvp accept',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'accept') {
      const game = Object.values(games).find(g => g.target === sender && g.status === 'wait');
      if (!game) return sock.sendMessage(jid, { text: 'Gak ada tantangan suit PvP buat kamu.' }, { quoted: msg });
      game.status = 'play';
      return sock.sendMessage(jid, { text: `⚔️ Suit PvP dimulai: @${game.challenger.split('@')[0]} vs @${game.target.split('@')[0]}\nPilih: *.suitpvp batu/gunting/kertas* (ketik langsung)`, mentions: [game.challenger, game.target] }, { quoted: msg });
    }

    if (CHOICES.includes(sub)) {
      const game = Object.values(games).find(g => (g.challenger === sender || g.target === sender) && g.status === 'play');
      if (!game) return sock.sendMessage(jid, { text: 'Gak ada game suit PvP yang aktif. Tantang dulu: *.suitpvp @user*' }, { quoted: msg });
      if (game.p1 === sender && game.p1Choice) return sock.sendMessage(jid, { text: 'Udah pilih, tunggu lawan.' }, { quoted: msg });
      if (game.p2 === sender && game.p2Choice) return sock.sendMessage(jid, { text: 'Udah pilih, tunggu lawan.' }, { quoted: msg });
      if (sender === game.challenger) { game.p1 = sender; game.p1Choice = sub; }
      else { game.p2 = sender; game.p2Choice = sub; }
      if (game.p1Choice && game.p2Choice) {
        const p1c = game.p1Choice, p2c = game.p2Choice;
        let result = `P1: ${p1c} vs P2: ${p2c}\n`;
        if (p1c === p2c) { result += 'Seri!'; game.draws++; }
        else if ((p1c === 'batu' && p2c === 'gunting') || (p1c === 'gunting' && p2c === 'kertas') || (p1c === 'kertas' && p2c === 'batu')) {
          result += `@${game.p1.split('@')[0]} menang! (+3 poin)`;
          addPoint(jid, game.p1, 3, { outcome: 'win', txId: `suitpvp-${jid}-${msg.key.id}` }).catch(() => {});
        } else {
          result += `@${game.p2.split('@')[0]} menang! (+3 poin)`;
          addPoint(jid, game.p2, 3, { outcome: 'win', txId: `suitpvp-${jid}-${msg.key.id}` }).catch(() => {});
        }
        delete games[game.id];
        return sock.sendMessage(jid, { text: result, mentions: [game.p1, game.p2].filter(Boolean) }, { quoted: msg });
      }
      return sock.sendMessage(jid, { text: 'Pilihan masuk. Tunggu lawan.' }, { quoted: msg });
    }

    // Challenge someone
    const target = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
    if (!target) return sock.sendMessage(jid, { text: 'Tag lawan: *.suitpvp @user*' }, { quoted: msg });
    if (target === sender) return sock.sendMessage(jid, { text: 'Gak bisa lawan diri sendiri.' }, { quoted: msg });
    const gameId = jid + Date.now();
    games[gameId] = { id: gameId, challenger: sender, target, status: 'wait', p1: null, p2: null, p1Choice: null, p2Choice: null, draws: 0 };
    return sock.sendMessage(jid, { text: `⚔️ @${sender.split('@')[0]} menantang @${target.split('@')[0]} buat Suit PvP!\nKetik *.suitpvp accept* buat terima.`, mentions: [sender, target] }, { quoted: msg });
  }
};

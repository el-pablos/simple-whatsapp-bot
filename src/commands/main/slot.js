const { addPoint } = require('./points');
const { getSender } = require('../../lib/permissions');

const SYMBOLS = ['🍒', '🍋', '🍊', '🍇', '🔔', '⭐'];
const PAYOUTS = { '🍒': 2, '🍋': 3, '🍊': 4, '🍇': 5, '🔔': 10, '⭐': 20 };

module.exports = {
  name: 'slot',
  description: 'Slot machine: tarik tuas dan lihat hasilnya',
  usage: '.slot',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const reels = [
      SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)],
      SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)],
      SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]
    ];
    const display = reels.join(' | ');
    if (reels[0] === reels[1] && reels[1] === reels[2]) {
      const payout = PAYOUTS[reels[0]] || 5;
      addPoint(jid, sender, payout, { outcome: 'win', txId: `slot-${jid}-${msg.key.id}` }).catch(() => {});
      return sock.sendMessage(jid, { text: `🎰 ${display}\n🎉 JACKPOT! 3 sama! (+${payout} poin)` }, { quoted: msg });
    }
    if (reels[0] === reels[1] || reels[1] === reels[2] || reels[0] === reels[2]) {
      addPoint(jid, sender, 0, { outcome: 'loss', txId: `slot-${jid}-${msg.key.id}` }).catch(() => {});
      return sock.sendMessage(jid, { text: `🎰 ${display}\n✅ Dua sama! (+1 poin)` }, { quoted: msg });
    }
    return sock.sendMessage(jid, { text: `🎰 ${display}\n💀 Gak ada yang sama. Coba lagi!` }, { quoted: msg });
  }
};

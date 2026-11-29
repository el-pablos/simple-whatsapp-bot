const { addPoint } = require('./points');
const { getSender } = require('../../lib/permissions');

module.exports = {
  name: 'roulette',
  description: 'Roulette: pilih merah/hitam/hijau',
  usage: '.roulette <merah|hitam|hijau>',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const choice = (args[0] || '').toLowerCase();
    if (!['merah', 'hitam', 'hijau'].includes(choice)) return sock.sendMessage(jid, { text: 'Pilih: *.roulette merah/hitam/hijau*' }, { quoted: msg });
    const num = Math.floor(Math.random() * 37);
    let color;
    if (num === 0) color = 'hijau';
    else if (num % 2 === 0) color = 'merah';
    else color = 'hitam';
    if (choice === color) {
      const payout = color === 'hijau' ? 10 : 2;
      addPoint(jid, getSender(msg), payout, { outcome: 'win', txId: `roulette-${jid}-${msg.key.id}` }).catch(() => {});
      return sock.sendMessage(jid, { text: `🎰 Roulette: ${num} (${color})\n🎉 Kamu menang! (+${payout} poin)` }, { quoted: msg });
    }
    addPoint(jid, getSender(msg), 0, { outcome: 'loss', txId: `roulette-${jid}-${msg.key.id}` }).catch(() => {});
    return sock.sendMessage(jid, { text: `🎰 Roulette: ${num} (${color})\n💀 Kamu kalah!` }, { quoted: msg });
  }
};

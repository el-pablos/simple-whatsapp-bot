const { addPoint } = require('./points');
const { getSender } = require('../../lib/permissions');

module.exports = {
  name: 'casino',
  description: 'Casino: tebak ganjil/genap dari dadu',
  usage: '.casino <ganjil|genap> [taruhan]',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const choice = (args[0] || '').toLowerCase();
    if (!['ganjil', 'genap'].includes(choice)) return sock.sendMessage(jid, { text: 'Pilih: *.casino ganjil* atau *.casino genap*' }, { quoted: msg });
    const dice = Math.floor(Math.random() * 6) + 1;
    const result = dice % 2 === 0 ? 'genap' : 'ganjil';
    if (choice === result) {
      addPoint(jid, getSender(msg), 3, { outcome: 'win', txId: `casino-${jid}-${msg.key.id}` }).catch(() => {});
      return sock.sendMessage(jid, { text: `🎲 Dadu: ${dice} (${result})\n🎉 Kamu menang! (+3 poin)` }, { quoted: msg });
    }
    addPoint(jid, getSender(msg), 0, { outcome: 'loss', txId: `casino-${jid}-${msg.key.id}` }).catch(() => {});
    return sock.sendMessage(jid, { text: `🎲 Dadu: ${dice} (${result})\n💀 Kamu kalah!` }, { quoted: msg });
  }
};

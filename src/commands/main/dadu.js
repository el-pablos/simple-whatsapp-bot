const { addPoint } = require('./points');
const { getSender } = require('../../lib/permissions');

module.exports = {
  name: 'dadu',
  description: 'Lempar dadu, dapat angka 1-6',
  usage: '.dadu',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const roll = Math.floor(Math.random() * 6) + 1;
    if (roll === 6) { addPoint(jid, getSender(msg), 2, { outcome: 'win', txId: `dadu-${jid}-${msg.key.id}` }).catch(() => {}); }
    return sock.sendMessage(jid, { text: `🎲 Kamu lempar dadu: *${roll}*${roll === 6 ? '\n🎉 Angka 6! (+2 poin)' : ''}` }, { quoted: msg });
  }
};

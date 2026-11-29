const choices = ['batu', 'gunting', 'kertas'];
const { addPoint } = require('./points');
const { getSender } = require('../../lib/permissions');

module.exports = {
  name: 'suit',
  description: 'Suit: Batu, Gunting, Kertas (Rock Paper Scissors) vs Bot!',
  usage: '.suit <batu|gunting|kertas>',
  async execute(sock, msg, args) {
    const user = args[0]?.toLowerCase();
    if (!choices.includes(user)) {
      return sock.sendMessage(msg.key.remoteJid, { text: 'Pilih: batu, gunting, atau kertas.' }, { quoted: msg });
    }
    const botChoice = choices[Math.floor(Math.random() * 3)];
    const sender = getSender(msg) || msg.key.participant || msg.key.remoteJid;
    let result, outcome;
    if (user === botChoice) {
      await addPoint(msg.key.remoteJid, sender, 0, { outcome: 'draw', txId: `suit-${msg.key.remoteJid}-${msg.key.id}-draw` });
      result = 'Seri!';
    }
    else if (
      (user === 'batu' && botChoice === 'gunting') ||
      (user === 'gunting' && botChoice === 'kertas') ||
      (user === 'kertas' && botChoice === 'batu')
    ) {
      await addPoint(msg.key.remoteJid, sender, 2, { outcome: 'win', txId: `suit-${msg.key.remoteJid}-${msg.key.id}-win` });
      result = 'Kamu menang! (+2 poin)';
    }
    else {
      await addPoint(msg.key.remoteJid, sender, 0, { outcome: 'loss', txId: `suit-${msg.key.remoteJid}-${msg.key.id}-loss` });
      result = 'Bot menang!';
    }
    await sock.sendMessage(msg.key.remoteJid, { text: `Kamu: ${user}\nBot: ${botChoice}\n${result}` }, { quoted: msg });
  },
}; 
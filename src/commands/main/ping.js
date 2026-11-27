const theme = require('../../lib/biblical-theme');

module.exports = {
  name: 'ping',
  description: 'Check bot response',
  async execute(sock, msg, args) {
    await sock.sendMessage(msg.key.remoteJid, { text: `${theme.ORNAMENT} pong! ${theme.ORNAMENT}` }, { quoted: msg });
  },
};

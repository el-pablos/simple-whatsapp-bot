const theme = require('../../lib/biblical-theme');

module.exports = {
  name: 'ping',
  description: 'Check bot response',
  async execute(sock, msg, args) {
    const text = [
      `${theme.ORNAMENT} pong! ${theme.ORNAMENT}`,
      `_${theme.verse('ping')}_`
    ].join('\n');
    await sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
  },
};

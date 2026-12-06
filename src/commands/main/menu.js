const config = require('../../../config');
const { formatMenu } = require('../../lib/command-catalog');
const theme = require('../../lib/biblical-theme');

module.exports = {
  name: 'menu',
  description: 'Show the command list',
  usage: '.menu',
  async execute(sock, msg, args) {
    const sender = msg.key.participant || msg.key.remoteJid;
    const senderName = sender.split('@')[0];
    const menu = [
      theme.banner(),
      theme.userInfo(senderName, senderName),
      '',
      `Cek progres: ${config.commandPrefix}profile (level, EXP, Mooncoin) · ${config.commandPrefix}points (poin grup) · ${config.commandPrefix}bank (tabungan)`,
      '',
      formatMenu(config.commandPrefix),
      '',
      theme.footer()
    ].join('\n');

    await sock.sendMessage(msg.key.remoteJid, { text: menu }, { quoted: msg });
  }
};

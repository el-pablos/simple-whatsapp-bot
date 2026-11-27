const config = require('../../../config');
const { formatMenu } = require('../../lib/command-catalog');
const theme = require('../../lib/biblical-theme');

module.exports = {
  name: 'menu',
  description: 'Show the command list',
  usage: '.menu',
  async execute(sock, msg, args) {
    const menu = [
      theme.banner('menu'),
      '',
      theme.verseText(`Timezone: ${config.timezone}`),
      '',
      formatMenu(config.commandPrefix),
      '',
      theme.divider(),
      theme.verseText(`Ketik *${config.commandPrefix}help <command>* buat detail.`),
      theme.footer()
    ].join('\n');

    await sock.sendMessage(msg.key.remoteJid, { text: menu }, { quoted: msg });
  }
};

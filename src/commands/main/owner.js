const config = require('../../../config');
const theme = require('../../lib/biblical-theme');

module.exports = {
  name: 'owner',
  description: 'Show owner info',
  async execute(sock, msg, args) {
    const number = config.ownerNumber
      ? `wa.me/${config.ownerNumber}`
      : 'Belum diatur (set OWNER_NUMBER di .env)';

    const info = [
      theme.banner('owner'),
      '',
      theme.section('Pemilik Bot'),
      theme.entry('', '📱 Nomor', number),
      theme.entry('', '👤 Nama', config.ownerName),
      theme.entry('', '🌐 GitHub', `github.com/${config.ownerGithub}`),
      '',
      theme.verseText(`_Dibuat dengan ${theme.CROSS} oleh ${config.ownerName}_`),
      theme.benediction(),
      theme.footer()
    ].join('\n');

    await sock.sendMessage(msg.key.remoteJid, { text: info }, { quoted: msg });
  }
};

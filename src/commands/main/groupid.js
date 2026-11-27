const config = require('../../../config');
const theme = require('../../lib/biblical-theme');
const { isOwnerOrGroupAdmin, isGroup, getOwnerJids } = require('../../lib/permissions');

module.exports = {
  name: 'groupid',
  description: 'Dapatkan ID grup buat dikirim ke owner (admin grup only)',
  usage: '.groupid',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;

    if (!isGroup(jid)) {
      return sock.sendMessage(jid, { text: 'Command ini cuma bisa di grup.' }, { quoted: msg });
    }

    // Wajib admin grup atau owner bot
    if (!(await isOwnerOrGroupAdmin(sock, msg, jid))) {
      return sock.sendMessage(jid, { text: 'Command ini cuma buat admin grup atau owner bot.' }, { quoted: msg });
    }

    const groupId = jid;
    const owners = getOwnerJids(sock).filter(o => o && o.includes('@s.whatsapp.net'));

    const ownerLines = owners.length
      ? owners.map((o, i) => `  ${i + 1}. wa.me/${o.split('@')[0]}`)
      : ['  (Owner belum diatur. Set OWNER_NUMBER di .env)'];

    const text = [
      theme.banner('guide'),
      '',
      theme.section('ID Grup'),
      theme.entry('', '🆔 Group ID', groupId),
      '',
      theme.section('Cara Sewa'),
      theme.verseText('1. Salin ID grup di atas.'),
      theme.verseText('2. Kirim ke salah satu owner bot di bawah ini:'),
      '',
      ownerLines.join('\n'),
      '',
      theme.verseText('3. Owner akan aktifkan paket sewa buat grupmu.'),
      theme.verseText(`4. Cek status sewa pakai *.sewa cek*`),
      '',
      theme.divider(),
      theme.verseText(`_Atau owner bisa langsung: *.sewaadd ${groupId} <paket>*_`),
      theme.footer()
    ].join('\n');

    return sock.sendMessage(jid, { text }, { quoted: msg });
  }
};

const config = require('../../../config');
const sewa = require('../../lib/sewa');
const theme = require('../../lib/biblical-theme');
const { isOwner, normalizeJid } = require('../../lib/permissions');

module.exports = {
  name: 'sewaadd',
  description: 'Owner: tambah sewa bot ke grup (pakai nomor bot, bukan nomor buyer)',
  usage: '.sewaadd <@group|group-id> <paket-id>',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = normalizeJid(msg.key.participant || msg.key.remoteJid);

    if (!(await isOwner(sock, msg, jid))) {
      return sock.sendMessage(jid, { text: 'Command ini cuma buat owner.' }, { quoted: msg });
    }

    // Ambil group ID dari mention atau argumen pertama
    let groupId = null;
    let pkgArg = null;

    if (msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.length) {
      groupId = msg.message.extendedTextMessage.contextInfo.mentionedJid[0];
      pkgArg = args.find(a => !a.includes('@'));
    } else {
      // Cari argumen yang mengandung @g.us
      const gArg = args.find(a => a.includes('@g.us'));
      if (gArg) { groupId = gArg; pkgArg = args.find(a => a !== gArg); }
      else { groupId = jid.endsWith('@g.us') ? jid : null; pkgArg = args[0]; }
    }

    if (!groupId || !groupId.endsWith('@g.us')) {
      return sock.sendMessage(jid, { text: 'Sebutin ID grup (akhiran @g.us) atau tag grupnya.' }, { quoted: msg });
    }

    const pkg = sewa.findPackage(pkgArg);
    if (!pkg) {
      return sock.sendMessage(jid, { text: `Paket gak ditemukan. Pilihan:\n${sewa.formatPrice()}` }, { quoted: msg });
    }

    const entry = await sewa.add(groupId, pkg.days);
    const days = sewa.daysLeft(entry);

    // Notifikasi ke grup yang disewa
    await sock.sendMessage(groupId, {
      text: [
        theme.banner('welcome'),
        '',
        theme.section('Sewa Aktif'),
        theme.entry('', '📦 Paket', pkg.label),
        theme.entry('', '⏳ Berakhir', `${days} hari lagi (${new Date(entry.expired).toLocaleDateString('id-ID', { timeZone: config.timezone })})`),
        theme.entry('', '🤖 Bot', config.botName),
        '',
        theme.verseText('_Terima kasih telah menyewa. Semoga grupmu makin ramai._'),
        theme.benediction(),
        theme.footer()
      ].join('\n')
    }).catch(() => {});

    // Konfirmasi ke owner
    return sock.sendMessage(jid, {
      text: `✅ Sewa aktif: ${groupId}\nPaket: ${pkg.label} (Rp ${pkg.price.toLocaleString('id-ID')})\nBerakhir dalam ${days} hari.`
    }, { quoted: msg });
  }
};

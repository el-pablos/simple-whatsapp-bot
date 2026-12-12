const config = require('../../../config');
const sewa = require('../../lib/sewa');
const theme = require('../../lib/biblical-theme');
const { startCheckout } = require('../../lib/rental-chat');
const { resumeSewa } = require('../../lib/rental-fulfillment');

module.exports = {
  name: 'sewa',
  description: 'Lihat harga sewa bot atau cek status sewa grup',
  usage: '.sewa [ID grup] | .sewa cek | .sewa lanjut <ID order> (DM)',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'lanjut' && args.length === 2) return resumeSewa(sock, msg, args[1]);
    if (sub === 'cek') {
      const entry = await sewa.get(jid);
      if (!entry || !sewa.isActive(entry)) {
        return sock.sendMessage(jid, { text: 'Grup ini gak punya sewa aktif.' }, { quoted: msg });
      }
      const days = sewa.daysLeft(entry);
      return sock.sendMessage(jid, {
        text: [
          theme.banner(),
          '',
          theme.section('Status Sewa'),
          theme.entry('', `⏳ Sisa waktu — ${days} hari`),
          theme.entry('', `📅 Berakhir — ${new Date(entry.expired).toLocaleDateString('id-ID', { timeZone: config.timezone })}`),
          theme.sectionClose(),
          '',
          theme.footer()
        ].join('\n')
      }, { quoted: msg });
    }

    if (config.rental?.sewa && await startCheckout(sock, msg, { kind: 'sewa', groupJid: args[0] })) return;

    const info = [
      theme.banner(),
      '',
      theme.section('Sewa Bot Moonveil'),
      '_Sewa bot buat grupmu, bayar sekali, bot jalan sesuai paket._',
      '',
      theme.section('Paket'),
      sewa.formatPrice(),
      theme.sectionClose(),
      '',
      `Cara sewa: hubungi owner di *.owner*, kirim bukti bayar, owner aktifkan paket.`,
      `Cek status: *.sewa cek*`,
      `Dapatkan ID grup: *.groupid* (admin only)`,
      '',
      theme.footer()
    ].join('\n');

    return sock.sendMessage(jid, { text: info }, { quoted: msg });
  }
};

const QRCode = require('qrcode');

module.exports = {
  name: 'qrcode',
  description: 'Generate QR code dari teks atau URL',
  usage: '.qrcode <teks atau url>',
  aliases: ['qr'],
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const content = args.join(' ').trim();
    if (!content) {
      return sock.sendMessage(jid, { text: 'Kirim teks atau URL setelah .qrcode\nContoh: .qrcode https://google.com' }, { quoted: msg });
    }
    if (Buffer.byteLength(content, 'utf8') > 1000) return sock.sendMessage(jid, { text: 'Isi QR maksimal 1000 byte UTF-8.' }, { quoted: msg });
    try {
      const buffer = await QRCode.toBuffer(content, { type: 'png', width: 480, margin: 4, errorCorrectionLevel: 'M' });
      const isUrl = /^https?:\/\//i.test(content);
      const caption = isUrl ? `QR Code buat: ${content}` : `QR Code generated`;
      await sock.sendMessage(jid, { image: buffer, caption }, { quoted: msg });
    } catch (error) {
      await sock.sendMessage(jid, { text: `Gagal generate QR: ${error.message}` }, { quoted: msg });
    }
  }
};

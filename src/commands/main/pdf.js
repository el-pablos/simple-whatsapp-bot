const { PDFDocument } = require('pdf-lib');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { getQuotedMessage } = require('../../lib/message');

module.exports = {
  name: 'pdf',
  description: 'PDF tools: info halaman, extract halaman',
  usage: '.pdf info (reply PDF) | .pdf extract 1-3 (reply PDF)',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sub = (args[0] || '').toLowerCase();
    const quoted = getQuotedMessage(msg);

    if (!sub) {
      return sock.sendMessage(jid, { text: 'Subcommand:\n.pdf info — info halaman PDF\n.pdf extract 1-3 — ambil halaman 1-3' }, { quoted: msg });
    }

    const target = quoted?.message?.documentMessage ? { key: quoted.key, message: quoted.message } : null;
    if (!target) {
      return sock.sendMessage(jid, { text: 'Reply file PDF dengan command ini' }, { quoted: msg });
    }

    try {
      const buffer = await downloadMediaMessage(target, 'buffer', {}, sock);
      const doc = await PDFDocument.load(buffer);
      const pageCount = doc.getPageCount();

      if (sub === 'info') {
        const title = doc.getTitle() || 'Tidak ada judul';
        const author = doc.getAuthor() || 'Tidak diketahui';
        const created = doc.getCreationDate();
        const createdStr = created ? created.toLocaleDateString('id-ID') : 'Tidak diketahui';
        await sock.sendMessage(jid, { text: `📄 *PDF Info*\n\nHalaman: ${pageCount}\nJudul: ${title}\nPenulis: ${author}\nDibuat: ${createdStr}` }, { quoted: msg });
      } else if (sub === 'extract') {
        const range = args[1] || '1';
        const [start, end] = range.includes('-') ? range.split('-').map(Number) : [Number(range), Number(range)];
        if (!start || !end || start < 1 || end > pageCount || start > end) {
          return sock.sendMessage(jid, { text: `Range ga valid. PDF punya ${pageCount} halaman.` }, { quoted: msg });
        }
        const newDoc = await PDFDocument.create();
        const pages = await newDoc.copyPages(doc, Array.from({ length: end - start + 1 }, (_, i) => start - 1 + i));
        pages.forEach(p => newDoc.addPage(p));
        const out = await newDoc.save();
        await sock.sendMessage(jid, { document: Buffer.from(out), fileName: `extract_${start}-${end}.pdf`, mimetype: 'application/pdf' }, { quoted: msg });
      } else {
        await sock.sendMessage(jid, { text: 'Subcommand: info, extract' }, { quoted: msg });
      }
    } catch (error) {
      await sock.sendMessage(jid, { text: `Gagal proses PDF: ${error.message}` }, { quoted: msg });
    }
  }
};

const sewa = require('../../lib/sewa');
const { isOwner } = require('../../lib/permissions');
const { GROUP_ID } = require('../../lib/rental-orders');
const { notifyInvoice } = require('../../lib/sewa-invoice');

module.exports = {
  name: 'sewaadd',
  description: 'Owner: tambah sewa bot ke grup (pakai nomor bot, bukan nomor buyer)',
  usage: '.sewaadd <@group|group-id> <paket-id>',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;

    if (!(await isOwner(sock, msg, jid))) {
      return sock.sendMessage(jid, { text: 'Command ini cuma buat owner.' }, { quoted: msg });
    }

    const explicit = args.filter(arg => arg.includes('@g.us'));
    const mentions = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid;
    const targets = explicit.length ? explicit : Array.isArray(mentions) && mentions.length ? mentions : [jid];
    const [groupId] = targets;
    const pkgArg = args.find(arg => !arg.includes('@'));
    if (targets.length !== 1 || typeof groupId !== 'string' || !GROUP_ID.test(groupId)) {
      return sock.sendMessage(jid, { text: 'Sebutin ID grup (akhiran @g.us) atau tag grupnya.' }, { quoted: msg });
    }

    const pkg = sewa.findPackage(pkgArg);
    if (!pkg) {
      return sock.sendMessage(jid, { text: `Paket gak ditemukan. Pilihan:\n${sewa.formatPrice()}` }, { quoted: msg });
    }

    const applied = await sewa.addManual(groupId, pkg.days, msg.key);
    if (!applied) return sock.sendMessage(jid, { text: 'Perintah ini sudah diproses. Durasi tidak ditambah lagi.' }, { quoted: msg });
    await notifyInvoice(sock, groupId, applied.id).catch(() => {});
    return sock.sendMessage(jid, { text: `✅ Sewa aktif: paket ${pkg.label}.` }, { quoted: msg });
  }
};

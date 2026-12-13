const config = require('../../../config');
const sewa = require('../../lib/sewa');
const theme = require('../../lib/biblical-theme');
const { isOwner } = require('../../lib/permissions');
const { getContextInfo } = require('../../lib/message');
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

    const tags = getContextInfo(msg.message)?.groupMentions ?? [];
    const target = args.slice(0, -1).join(' ');
    const { groupJid, groupSubject } = tags[0] || {};
    // The label checks the tagged text; only the explicit JID or native tag can choose a group.
    const label = String(groupSubject ?? '').trim().replace(/\s+/g, ' ');
    const name = target.startsWith('@') ? target.slice(1) : '';
    const matchesTag = target === groupJid || name === groupJid || (label && name === label && !GROUP_ID.test(name));
    const groupId = tags.length === 1 && matchesTag ? groupJid : tags.length === 0 ? target : null;
    if (typeof groupId !== 'string' || !GROUP_ID.test(groupId)) {
      return sock.sendMessage(jid, { text: 'Tulis satu ID grup (akhiran @g.us) atau tag grupnya, lalu ID paket.' }, { quoted: msg });
    }
    const pkgArg = args.at(-1);

    const pkg = sewa.findPackage(pkgArg);
    if (!pkg) {
      return sock.sendMessage(jid, { text: `Paket gak ditemukan. Pilihan:\n${sewa.formatPrice()}` }, { quoted: msg });
    }

    const applied = await sewa.addManual(groupId, pkg.days, msg.key);
    if (!applied) return sock.sendMessage(jid, { text: 'Perintah ini sudah diproses. Durasi tidak ditambah lagi.' }, { quoted: msg });
    // Build banner text after durable commit; invalid timezone must not lose the banner.
    let banner;
    try {
      const days = sewa.daysLeft(applied);
      banner = [
        theme.banner(),
        '',
        theme.section('Sewa Aktif'),
        theme.entry('', `📦 Paket — ${pkg.label}`),
        theme.entry('', `⏳ Berakhir — ${days} hari lagi (${new Date(applied.expired).toLocaleDateString('id-ID', { timeZone: config.timezone })})`),
        theme.entry('', `🤖 Bot — ${config.botName}`),
        theme.sectionClose(),
        '',
        '_Terima kasih telah menyewa. Semoga grupmu makin ramai._',
        '',
        theme.footer()
      ].join('\n');
    } catch {
      // shortcut: invalid timezone config degrades the date line, not the whole banner.
      banner = `${theme.banner()}\n\n*Sewa Aktif*\n📦 Paket — ${pkg.label}\n🤖 Bot — ${config.botName}\n\n${theme.footer()}\n`;
    }
    // Best effort after durable commit; a replay never attempts the banner again.
    // Origin reply is not blocked indefinitely by group or DM delivery.
    const ops = [
      sock.sendMessage(groupId, { text: banner }).catch(() => {}),
      notifyInvoice(sock, groupId, applied.id).catch(() => {})
    ];
    await Promise.race([Promise.all(ops), new Promise(resolve => setTimeout(resolve, 5000))]);
    return sock.sendMessage(jid, { text: `✅ Sewa aktif: paket ${pkg.label}.` }, { quoted: msg });
  }
};

const { isGroup, getSender, isGroupAdmin, isOwner } = require('../../lib/permissions');

// Hidetag: mention semua member grup tanpa nampilin @nomor di teks.
// Fix LID: di grup dengan addressing_mode=lid, participant.id bisa @lid.
// WhatsApp tetap kirim notifikasi mention kalau mentions array berisi JID valid.
module.exports = {
  name: 'tagall',
  description: 'Hidetag: mention semua member grup tanpa nomor kelihatan (admin only)',
  usage: '.tagall [pesan] | .h [pesan]',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    if (!isGroup(jid)) {
      return sock.sendMessage(jid, { text: 'Command ini cuma bisa dipakai di grup.' }, { quoted: msg });
    }
    if (!isOwner(sock, msg) && !(await isGroupAdmin(sock, jid, getSender(msg)))) {
      return sock.sendMessage(jid, { text: 'Cuma admin yang bisa pakai command ini.' }, { quoted: msg });
    }

    try {
      const metadata = await sock.groupMetadata(jid);
      if (!metadata?.participants?.length) {
        return sock.sendMessage(jid, { text: 'Gak ada member yang bisa di-tag.' }, { quoted: msg });
      }
      // Prefer phone JID, fallback to LID. Baileys 6.7.x: participant.jid bisa undefined di grup LID-mode.
      const mentions = metadata.participants
        .map(p => p.jid || (p.phoneNumber ? `${p.phoneNumber}@s.whatsapp.net` : null) || p.id)
        .filter(Boolean);
      if (!mentions.length) {
        return sock.sendMessage(jid, { text: 'Gak bisa ambil daftar member. Coba lagi nanti.' }, { quoted: msg });
      }
      const text = args.length ? args.join(' ') : `🏷️ Tag ${mentions.length} member`;
      await sock.sendMessage(jid, { text, mentions }, { quoted: msg });
    } catch (error) {
      await sock.sendMessage(jid, { text: `Gagal tag member: ${error.message}` }, { quoted: msg });
    }
  }
};

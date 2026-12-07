const database = require('../../lib/database');
const config = require('../../../config');
const { getSender } = require('../../lib/permissions');

async function loadNotes() {
  return await database.load('notes', {});
}
async function saveNotes(data) {
  database.save('notes', data);
}

module.exports = {
  name: 'catatan',
  description: 'Catatan dan todo list per user',
  usage: '.catatan tambah <isi> | .catatan todo <isi> | .catatan list | .catatan hapus <id> | .catatan selesai <id>',
  aliases: ['todo', 'notes'],
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const sub = (args[0] || '').toLowerCase();
    const content = args.slice(1).join(' ').trim();

    if (!sub || sub === 'list') {
      const data = await loadNotes();
      const userNotes = Object.entries(data[sender]?.notes || {});
      if (!userNotes.length) return sock.sendMessage(jid, { text: 'Belum ada catatan 📝' }, { quoted: msg });
      let text = '📝 *Catatan & Todo:*\n\n';
      for (const [id, n] of userNotes) {
        const icon = n.type === 'todo' ? (n.done ? '✅' : '⬜') : '📌';
        text += `${icon} [#${id}] ${n.title.substring(0, 60)}${n.title.length > 60 ? '...' : ''}\n`;
      }
      return sock.sendMessage(jid, { text }, { quoted: msg });
    }

    const data = await loadNotes();
    if (!data[sender]) data[sender] = { notes: {}, nextId: 1 };

    if (sub === 'tambah' || sub === 'add') {
      if (!content) return sock.sendMessage(jid, { text: 'Isi catatan apa? .catatan tambah <isi>' }, { quoted: msg });
      const id = data[sender].nextId++;
      data[sender].notes[id] = { type: 'note', title: content, done: false, createdAt: Date.now() };
      await saveNotes(data);
      return sock.sendMessage(jid, { text: `Catatan #${id} disimpan ✅` }, { quoted: msg });
    }

    if (sub === 'todo') {
      if (!content) return sock.sendMessage(jid, { text: 'Todo apa? .catatan todo <isi>' }, { quoted: msg });
      const id = data[sender].nextId++;
      data[sender].notes[id] = { type: 'todo', title: content, done: false, createdAt: Date.now() };
      await saveNotes(data);
      return sock.sendMessage(jid, { text: `Todo #${id} ditambah ✅` }, { quoted: msg });
    }

    if (sub === 'selesai' || sub === 'done') {
      const id = parseInt(args[1]);
      if (!data[sender].notes[id]) return sock.sendMessage(jid, { text: `#${id} ga ketemu` }, { quoted: msg });
      data[sender].notes[id].done = !data[sender].notes[id].done;
      await saveNotes(data);
      const status = data[sender].notes[id].done ? '✅ selesai' : '⬜ aktif';
      return sock.sendMessage(jid, { text: `#${id} → ${status}` }, { quoted: msg });
    }

    if (sub === 'hapus' || sub === 'del') {
      const id = parseInt(args[1]);
      if (!data[sender].notes[id]) return sock.sendMessage(jid, { text: `#${id} ga ketemu` }, { quoted: msg });
      delete data[sender].notes[id];
      await saveNotes(data);
      return sock.sendMessage(jid, { text: `#${id} dihapus ✅` }, { quoted: msg });
    }

    await sock.sendMessage(jid, { text: 'Subcommand: tambah, todo, list, selesai, hapus' }, { quoted: msg });
  }
};

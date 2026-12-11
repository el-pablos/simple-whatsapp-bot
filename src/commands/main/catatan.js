const config = require('../../../config');
const { privateJid, isGroup } = require('../../lib/permissions');
const { getMessageText } = require('../../lib/message');
const { atomic, transactionId, unchanged } = require('../../lib/rpg-transaction');

const usage = '.catatan tambah <isi> | .todo <isi> | .catatan list | .catatan hapus <id> | .catatan selesai <id>';
const actions = new Map(Object.entries({ tambah: 'note', add: 'note', todo: 'todo', list: 'list',
  selesai: 'done', done: 'done', hapus: 'delete', del: 'delete' }));

module.exports = {
  name: 'catatan',
  description: 'Catatan dan todo pribadi; hasil selalu lewat DM. Kirim isi sensitif di DM juga.',
  usage,
  aliases: ['todo', 'notes'],
  async execute(sock, msg, args) {
    const key = msg.key;
    const sender = isGroup(key.remoteJid)
      ? privateJid(key.participant || key.participantAlt)
      : privateJid(key.remoteJid);
    if (!sender) return;
    const reply = text => sock.sendMessage(sender, { text });
    const alias = getMessageText(msg.message).slice(config.commandPrefix.length).trim().split(/\s+/, 1)[0].toLowerCase();
    const sub = args[0]?.toLowerCase();
    let action = sub ? actions.get(sub) : 'list';
    let rest = args.slice(1);
    if (alias === 'todo') {
      if (!action) { action = 'todo'; rest = args; }
      else if (action === 'note') action = 'todo';
    }
    if (!action || (action === 'list' && rest.length)) return reply(usage);

    const adding = action === 'note' || action === 'todo';
    const content = rest.join(' ').trim();
    if (adding && (!content || content.length > config.validation.maxMessageLength)) {
      return reply(`Isi catatan harus 1–${config.validation.maxMessageLength} karakter.`);
    }
    if (!adding && action !== 'list' && (rest.length !== 1 || !/^[1-9]\d*$/.test(content) || !Number.isSafeInteger(Number(content)))) {
      return reply('Gunakan satu ID bilangan bulat positif.');
    }

    const receipt = action === 'list' ? null : transactionId(msg, `catatan:${sender}`);
    const result = await atomic('notes', [sender], receipt, data => {
      const user = data[sender] ?? { notes: {}, nextId: 1 };
      if (!user.notes || typeof user.notes !== 'object' || Array.isArray(user.notes)) throw new Error('Invalid notes store');
      if (action === 'list') {
        const lines = Object.entries(user.notes).map(([id, n]) => {
          const icon = n.type === 'todo' ? (n.done ? '✅' : '⬜') : '📌';
          return `${icon} [#${id}] ${n.title.slice(0, 60)}${n.title.length > 60 ? '...' : ''}`;
        });
        return unchanged(lines.length ? '📝 *Catatan & Todo:*\n\n' + lines.join('\n') : 'Belum ada catatan 📝');
      }
      if (adding) {
        const id = user.nextId;
        if (!Number.isSafeInteger(id + 1) || id < 1 || Object.hasOwn(user.notes, id)) throw new Error('Invalid note ID');
        user.notes[id] = { type: action, title: content, done: false, createdAt: Date.now() };
        user.nextId++;
        data[sender] = user;
        return action === 'todo' ? `Todo #${id} ditambah ✅` : `Catatan #${id} disimpan ✅`;
      }
      const note = user.notes[content];
      if (!note) return unchanged(`#${content} ga ketemu`);
      if (action === 'delete') {
        delete user.notes[content];
        return `#${content} dihapus ✅`;
      }
      if (note.type !== 'todo') return unchanged('Hanya todo yang bisa ditandai selesai.');
      note.done = !note.done;
      return `#${content} → ${note.done ? '✅ selesai' : '⬜ aktif'}`;
    });
    return reply(result);
  }
};

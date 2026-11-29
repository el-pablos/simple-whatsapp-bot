// Commands RPG Moonveil World.
// Semua aksi gather/sell/buy/craft/quest terhubung ke rpg-engine.

const rpg = require('../../lib/rpg-engine');
const theme = require('../../lib/biblical-theme');
const { getSender } = require('../../lib/permissions');
const config = require('../../../config');

function needRegister(sock, jid, msg, player) {
  if (!player) {
    sock.sendMessage(jid, { text: 'Kamu belum terdaftar di Moonveil World. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    return true;
  }
  return false;
}

function cooldownMsg(action, player) {
  const left = rpg.cooldownLeft(player, action);
  if (left > 0) return `⏳ Tunggu ${rpg.formatTime(left)} lagi buat ${action}.`;
  return null;
}

// === .rpgdaftar ===
module.exports = {
  name: 'rpgdaftar',
  description: 'Daftar akun Moonveil World RPG',
  usage: '.rpgdaftar',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (player) return sock.sendMessage(jid, { text: 'Kamu udah terdaftar di Moonveil World.' }, { quoted: msg });
    const result = await rpg.register(sender);
    return sock.sendMessage(jid, {
      text: [
        theme.banner(),
        '',
        theme.section('Moonveil World'),
        `Selamat datang di Moonveil World!`,
        `Karakter kamu udah dibuat:`,
        `  ✦ Level: 1`,
        `  ✦ HP: 100/100`,
        `  ✦ Stamina: 100/100`,
        `  ✦ Mooncoin: 100 MC`,
        '',
        `Mulai petualangan: *.rpg* buat lihat menu.`,
        `Tebang pohon: *.nebang*`,
        `Mulung: *.mulung*`,
        theme.sectionClose()
      ].join('\n')
    }, { quoted: msg });
  }
};

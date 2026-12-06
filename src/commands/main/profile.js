const rpg = require('../../lib/rpg-engine');
const theme = require('../../lib/biblical-theme');
const { getSender, isGroup } = require('../../lib/permissions');
const { getPoint } = require('./points');

module.exports = {
  name: 'profile',
  description: 'Profil karakter RPG kamu',
  usage: '.profile',
  aliases: ['me', 'rpgprofile'],
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    const job = player.job ? rpg.JOBS[player.job] : null;
    return sock.sendMessage(jid, {
      text: [
        theme.banner(),
        '',
        theme.section('Profil Karakter'),
        `  ✦ Level: ${player.level} (EXP: ${player.exp}/${rpg.expForLevel(player.level)})`,
        `  ✦ HP: ${player.hp}/${player.maxHp}`,
        `  ✦ Stamina: ${player.stamina}/${player.maxStamina}`,
        `  ✦ Mooncoin: ${player.money} MC`,
        `  ✦ Bank: ${player.bank} MC`,
        ...(isGroup(jid) ? [`  ✦ Poin grup: ${await getPoint(jid, sender)}`] : []),
        `  ✦ Job: ${job ? job.icon + ' ' + job.label : 'belum punya (*.job*)'}`,
        `  ✦ Pet: ${player.pet || 'tidak ada'}`,
        `  ✦ Inventory: ${Object.values(player.inventory || {}).reduce((a,b)=>a+b,0)} item`,
        `  ✦ W/L/D: ${player.wins}/${player.losses}/${player.draws} (streak: ${player.streak})`,
        `  ✦ Stats: gather ${player.stats.gather}, trade ${player.stats.trade}, quest ${player.stats.quest}`,
        theme.sectionClose()
      ].join('\n')
    }, { quoted: msg });
  }
};

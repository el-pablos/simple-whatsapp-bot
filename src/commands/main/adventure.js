const rpg = require('../../lib/rpg-engine');
const { getSender } = require('../../lib/permissions');

const EVENTS = [
  { type: 'treasure', text: 'Kamu nemu harta karun!', money: 100, exp: 30 },
  { type: 'monster', text: 'Kamu ketemu monster!', hpLoss: 20, exp: 25 },
  { type: 'npc', text: 'Kamu ketemu NPC baik, dikasih hadiah.', money: 50, exp: 15 },
  { type: 'trap', text: 'Kamu kena jebakan!', hpLoss: 30, exp: 10 },
  { type: 'shrine', text: 'Kamu nemu kuil tua, meditasi dapet EXP.', exp: 40 },
  { type: 'nothing', text: 'Petualangan biasa, gak nemu apa-apa.', exp: 5 }
];

module.exports = {
  name: 'adventure',
  description: 'Petualangan acak di Moonveil World (cooldown 4 jam)',
  usage: '.adventure',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    if (rpg.isOnCooldown(player, 'adventure')) return sock.sendMessage(jid, { text: `⏳ Tunggu ${rpg.formatTime(rpg.cooldownLeft(player, 'adventure'))} lagi.` }, { quoted: msg });
    if (player.hp < 30) return sock.sendMessage(jid, { text: 'HP terlalu rendah buat adventure. Heal dulu: *.heal*' }, { quoted: msg });

    rpg.setCooldown(player, 'adventure');
    const event = EVENTS[Math.floor(Math.random() * EVENTS.length)];
    let result = `🗺️ ${event.text}\n`;

    if (event.money) { player.money += event.money; result += `+${event.money} MC\n`; }
    if (event.hpLoss) { player.hp = Math.max(1, player.hp - event.hpLoss); result += `-${event.hpLoss} HP\n`; }
    if (event.exp) { rpg.addExp(player, event.exp); result += `+${event.exp} EXP\n`; }

    player.stats.quest++;
    await rpg.updatePlayer(sender, player);
    result += `HP: ${player.hp}/${player.maxHp} | MC: ${player.money}`;
    return sock.sendMessage(jid, { text: result }, { quoted: msg });
  }
};

const rpg = require('../../lib/rpg-engine');
const theme = require('../../lib/biblical-theme');
const { getSender } = require('../../lib/permissions');

module.exports = {
  name: 'rpg',
  description: 'Menu RPG Moonveil World',
  usage: '.rpg',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);

    if (!player) {
      return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    }

    const menu = [
      theme.banner(),
      '',
      theme.section('Moonveil World'),
      `  ✦ Level: ${player.level} (EXP: ${player.exp}/${rpg.expForLevel(player.level)})`,
      `  ✦ HP: ${player.hp}/${player.maxHp}`,
      `  ✦ Stamina: ${player.stamina}/${player.maxStamina}`,
      `  ✦ Mooncoin: ${player.money} MC`,
      `  ✦ Job: ${player.job || 'belum punya'}`,
      '',
      theme.section('Gathering'),
      '  ✦ .nebang — tebang pohon (1j cooldown)',
      '  ✦ .mulung — mulung sampah & besi (1j)',
      '  ✦ .mining — tambang batu/emas/permata (2j)',
      '  ✦ .mancing — mancing ikan/lobster (1j)',
      '  ✦ .berburu — berburu daging/kulit/taring (2j)',
      '',
      theme.section('Ekonomi'),
      '  ✦ .inventory — liat inventory',
      '  ✦ .jual <item> <qty> — jual item ke toko',
      '  ✦ .beli <item> — beli item dari toko',
      '  ✦ .toko — liat daftar toko',
      '  ✦ .bank — simpan/tarik Mooncoin',
      '  ✦ .transfer <@user> <jumlah> — kirim Mooncoin',
      '',
      theme.section('Job & Skill'),
      '  ✦ .job — liat dan pilih job',
      '  ✦ .kerja — kerja sesuai job',
      '  ✦ .heal — istirahat pulihkan HP (1j)',
      '',
      theme.section('Adventure'),
      '  ✦ .adventure — petualangan acak (4j)',
      '  ✦ .dungeon — masuk dungeon (6j)',
      '  ✦ .profile — profil karakter',
      '  ✦ .leaderboard — peringkat pemain',
      theme.sectionClose()
    ].join('\n');

    return sock.sendMessage(jid, { text: menu }, { quoted: msg });
  }
};

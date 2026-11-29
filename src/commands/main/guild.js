const rpg = require('../../lib/rpg-engine');
const database = require('../../lib/database');
const theme = require('../../lib/biblical-theme');
const { getSender } = require('../../lib/permissions');

async function loadGuilds() { return await database.load('rpgGuilds'); }
async function saveGuilds(data) { database.save('rpgGuilds', data); }

module.exports = {
  name: 'guild',
  description: 'Guild RPG: buat, join, info, keluar',
  usage: '.guild [create <name>|join <name>|info|leave]',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'create') {
      const name = args.slice(1).join(' ').trim();
      if (!name) return sock.sendMessage(jid, { text: 'Format: *.guild create <nama>*' }, { quoted: msg });
      if (name.length > 30) return sock.sendMessage(jid, { text: 'Nama guild maksimal 30 karakter.' }, { quoted: msg });
      const guilds = await loadGuilds();
      if (Object.values(guilds).some(g => g.name.toLowerCase() === name.toLowerCase()))
        return sock.sendMessage(jid, { text: 'Nama guild udah dipakai.' }, { quoted: msg });
      // Check if player already in a guild
      if (player.guildId) return sock.sendMessage(jid, { text: `Kamu udah di guild. Keluar dulu: *.guild leave*` }, { quoted: msg });
      if (player.level < 5) return sock.sendMessage(jid, { text: 'Butuh minimal level 5 buat bikin guild.' }, { quoted: msg });
      const guildId = 'guild_' + Date.now();
      guilds[guildId] = { id: guildId, name, leader: sender, members: [sender], createdAt: Date.now(), level: 1 };
      await saveGuilds(guilds);
      player.guildId = guildId;
      await rpg.updatePlayer(sender, player);
      return sock.sendMessage(jid, { text: `⚔️ Guild "${name}" dibuat! Kamu jadi leader.\nInvite member: *.guild join ${name}*` }, { quoted: msg });
    }

    if (sub === 'join') {
      const name = args.slice(1).join(' ').trim();
      if (!name) return sock.sendMessage(jid, { text: 'Format: *.guild join <nama>*' }, { quoted: msg });
      if (player.guildId) return sock.sendMessage(jid, { text: 'Keluar dari guild lama dulu: *.guild leave*' }, { quoted: msg });
      const guilds = await loadGuilds();
      const guild = Object.values(guilds).find(g => g.name.toLowerCase() === name.toLowerCase());
      if (!guild) return sock.sendMessage(jid, { text: `Guild "${name}" gak ditemukan.` }, { quoted: msg });
      if (guild.members.length >= 20) return sock.sendMessage(jid, { text: 'Guild udah penuh (max 20 member).' }, { quoted: msg });
      guild.members.push(sender);
      await saveGuilds(guilds);
      player.guildId = guild.id;
      await rpg.updatePlayer(sender, player);
      return sock.sendMessage(jid, { text: `✅ Kamu join guild "${guild.name}"! Member: ${guild.members.length}.` }, { quoted: msg });
    }

    if (sub === 'leave') {
      if (!player.guildId) return sock.sendMessage(jid, { text: 'Kamu gak ada di guild.' }, { quoted: msg });
      const guilds = await loadGuilds();
      const guild = guilds[player.guildId];
      if (guild) {
        guild.members = guild.members.filter(m => m !== sender);
        if (guild.leader === sender) {
          if (guild.members.length > 0) { guild.leader = guild.members[0]; }
          else { delete guilds[player.guildId]; }
        }
        await saveGuilds(guilds);
      }
      player.guildId = null;
      await rpg.updatePlayer(sender, player);
      return sock.sendMessage(jid, { text: '✅ Kamu keluar dari guild.' }, { quoted: msg });
    }

    if (sub === 'info' || !sub) {
      if (!player.guildId) return sock.sendMessage(jid, { text: 'Kamu gak ada di guild. Buat: *.guild create <nama>*' }, { quoted: msg });
      const guilds = await loadGuilds();
      const guild = guilds[player.guildId];
      if (!guild) { player.guildId = null; await rpg.updatePlayer(sender, player); return sock.sendMessage(jid, { text: 'Guild gak ditemukan (mungkin udah dibubarkan).' }, { quoted: msg }); }
      return sock.sendMessage(jid, { text: [theme.section('Guild Info'), `  ✦ Nama: ${guild.name}`, `  ✦ Leader: @${guild.leader.split('@')[0]}`, `  ✦ Member: ${guild.members.length}/20`, `  ✦ Level: ${guild.level}`, theme.sectionClose()].join('\n'), mentions: guild.members.slice(0, 5) }, { quoted: msg });
    }
  }
};

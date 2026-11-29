const rpg = require('../../lib/rpg-engine');
const tx = require('../../lib/rpg-transaction');
const theme = require('../../lib/biblical-theme');
const { mentionJid } = require('../../lib/permissions');

// Guild live di metadata rpg-user (schema v1) biar mutasi pemain+guild satu transaksi.
const GUILD_MAX_MEMBERS = 20;

module.exports = {
  name: 'guild',
  description: 'Guild RPG: buat, join, info, keluar',
  usage: '.guild [create <name>|join <name>|info|leave]',
  execute(sock, msg, args) {
    const sub = (args[0] || '').toLowerCase();
    return rpg.command(sock, msg, `guild-${sub}`, (player, _state, meta, sender) => {
      const guilds = meta.guilds;

      if (sub === 'create') {
        const name = args.slice(1).join(' ').trim();
        if (!name) return rpg.unchanged('Format: *.guild create <nama>*');
        if (name.length > 30) return rpg.unchanged('Nama guild maksimal 30 karakter.');
        if (Object.values(guilds).some(g => g.name.toLowerCase() === name.toLowerCase()))
          return rpg.unchanged('Nama guild udah dipakai.');
        if (player.guildId && guilds[player.guildId]) return rpg.unchanged('Kamu udah di guild. Keluar dulu: *.guild leave*');
        if (player.level < 5) return rpg.unchanged('Butuh minimal level 5 buat bikin guild.');
        const guildId = 'guild_' + sender.split('@')[0] + '_' + Date.now();
        guilds[guildId] = { id: guildId, name, leader: sender, members: [sender], createdAt: Date.now(), level: 1 };
        player.guildId = guildId;
        return { text: `⚔️ Guild "${name}" dibuat! Kamu jadi leader.\nInvite member: *.guild join ${name}*` };
      }

      if (sub === 'join') {
        const name = args.slice(1).join(' ').trim();
        if (!name) return rpg.unchanged('Format: *.guild join <nama>*');
        if (player.guildId && guilds[player.guildId]) return rpg.unchanged('Keluar dari guild lama dulu: *.guild leave*');
        const guild = Object.values(guilds).find(g => g.name.toLowerCase() === name.toLowerCase());
        if (!guild) return rpg.unchanged(`Guild "${name}" gak ditemukan.`);
        if (guild.members.length >= GUILD_MAX_MEMBERS) return rpg.unchanged(`Guild udah penuh (max ${GUILD_MAX_MEMBERS} member).`);
        guild.members.push(sender);
        player.guildId = guild.id;
        return { text: `✅ Kamu join guild "${guild.name}"! Member: ${guild.members.length}.` };
      }

      if (sub === 'leave') {
        const guild = guilds[player.guildId];
        if (!guild) { player.guildId = null; return rpg.unchanged('Kamu gak ada di guild.'); }
        guild.members = guild.members.filter(m => m !== sender);
        if (guild.leader === sender) {
          if (guild.members.length > 0) guild.leader = guild.members[0];
          else delete guilds[player.guildId];
        }
        player.guildId = null;
        return { text: '✅ Kamu keluar dari guild.' };
      }

      // info / default
      const guild = guilds[player.guildId];
      if (!guild) { player.guildId = null; return rpg.unchanged('Kamu gak ada di guild. Buat: *.guild create <nama>*'); }
      return rpg.unchanged(
        [theme.section('Guild Info'),
          `  ✦ Nama: ${guild.name}`,
          `  ✦ Leader: ${mentionJid(guild.leader)}`,
          `  ✦ Member: ${guild.members.length}/${GUILD_MAX_MEMBERS}`,
          `  ✦ Level: ${guild.level}`,
          theme.sectionClose()].join('\n'),
        { mentions: guild.members.slice(0, 5) }
      );
    });
  }
};

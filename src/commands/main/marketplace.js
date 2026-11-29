const rpg = require('../../lib/rpg-engine');
const tx = require('../../lib/rpg-transaction');
const theme = require('../../lib/biblical-theme');
const { getSender } = require('../../lib/permissions');

// Marketplace: pemain jual item ke pemain lain dengan harga sendiri.
const listings = new Map(); // listingId → { seller, item, qty, price }

module.exports = {
  name: 'marketplace',
  description: 'Marketplace antar-pemain: jual/beli item dengan harga sendiri',
  usage: '.marketplace [sell <item> <qty> <price>|buy <id>|list]',
  aliases: ['market', 'mp'],
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    const player = await rpg.getPlayer(sender);
    if (!player) return sock.sendMessage(jid, { text: 'Kamu belum terdaftar. Ketik *.rpgdaftar* dulu.' }, { quoted: msg });
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'sell') {
      const item = (args[1] || '').toLowerCase();
      const qty = rpg.validateAmount(args[2], 1, 9999);
      const price = rpg.validateAmount(args[3], 1, 1000000);
      if (!item || !qty || !price) return sock.sendMessage(jid, { text: 'Format: *.marketplace sell <item> <qty> <price>*' }, { quoted: msg });
      if (!rpg.RESOURCES[item] && !rpg.SHOP_ITEMS[item]) return sock.sendMessage(jid, { text: 'Item gak dikenal.' }, { quoted: msg });
      if (!player.inventory?.[item] || player.inventory[item] < qty) return sock.sendMessage(jid, { text: `Kamu gak punya ${qty} ${item}.` }, { quoted: msg });

      rpg.removeItem(player, item, qty);
      await rpg.updatePlayer(sender, player);
      const listingId = 'mp_' + Date.now();
      listings.set(listingId, { id: listingId, seller: sender, item, qty, price, createdAt: Date.now() });
      return sock.sendMessage(jid, { text: `📦 Listing dibuat: ${qty} ${item} @ ${price} MC (ID: ${listingId})\nBeli: *.marketplace buy ${listingId}*` }, { quoted: msg });
    }

    if (sub === 'buy') {
      const listingId = args[1] || '';
      const listing = listings.get(listingId);
      if (!listing) return sock.sendMessage(jid, { text: 'Listing gak ditemukan.' }, { quoted: msg });
      if (listing.seller === sender) return sock.sendMessage(jid, { text: 'Gak bisa beli listing sendiri.' }, { quoted: msg });
      if (player.money < listing.price) return sock.sendMessage(jid, { text: `MC gak cukup. Butuh ${listing.price} MC, punya ${player.money} MC.` }, { quoted: msg });

      try {
        const result = await tx.atomic('rpgUser', [sender, listing.seller], `mp-${listingId}`, (data) => {
          const buyer = data[sender];
          const seller = data[listing.seller];
          if (!buyer || !seller) throw new Error('Pemain gak ditemukan.');
          if (buyer.money < listing.price) throw new Error('Saldo gak cukup.');
          buyer.money -= listing.price;
          seller.money += listing.price;
          if (!buyer.inventory) buyer.inventory = {};
          buyer.inventory[listing.item] = (buyer.inventory[listing.item] || 0) + listing.qty;
          return { buyerBalance: buyer.money, sellerBalance: seller.money };
        });
        listings.delete(listingId);
        return sock.sendMessage(jid, { text: `✅ Beli ${listing.qty} ${listing.item} dari @${listing.seller.split('@')[0]} seharga ${listing.price} MC.\nSaldo: ${result.buyerBalance} MC`, mentions: [listing.seller] }, { quoted: msg });
      } catch (error) {
        return sock.sendMessage(jid, { text: `❌ Pembelian gagal: ${error.message}` }, { quoted: msg });
      }
    }

    if (sub === 'list' || !sub) {
      if (!listings.size) return sock.sendMessage(jid, { text: 'Marketplace kosong. Jual item: *.marketplace sell <item> <qty> <price>*' }, { quoted: msg });
      const lines = [...listings.values()].map(l => `  ✦ ${l.id} — ${l.qty} ${l.item} @ ${l.price} MC (seller: @${l.seller.split('@')[0]})`);
      return sock.sendMessage(jid, { text: [theme.section('Marketplace'), ...lines, theme.sectionClose()].join('\n') }, { quoted: msg });
    }
  }
};

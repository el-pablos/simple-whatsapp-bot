const rpg = require('../../lib/rpg-engine');
const theme = require('../../lib/biblical-theme');
const { mentionJid } = require('../../lib/permissions');

// Marketplace tersimpan di metadata rpg-user (schema v1) biar listing + MC + item satu transaksi.
module.exports = {
  name: 'marketplace',
  description: 'Marketplace antar-pemain: jual/beli item dengan harga sendiri',
  usage: '.marketplace [sell <item> <qty> <price>|buy <id>|list]',
  aliases: ['market', 'mp'],
  execute(sock, msg, args) {
    const sub = (args[0] || '').toLowerCase();
    return rpg.command(sock, msg, `marketplace-${sub}`, (player, state, meta, sender) => {
      const listings = meta.listings;

      if (sub === 'sell') {
        const item = (args[1] || '').toLowerCase();
        const qty = args[2] === undefined ? 1 : rpg.validateAmount(args[2], 1, 9999);
        const price = rpg.validateAmount(args[3], 1, 1000000);
        if (!item || qty === null || price === null) return rpg.unchanged('Format: *.marketplace sell <item> <qty> <price>*');
        if (!Object.hasOwn(rpg.RESOURCES, item) && !Object.hasOwn(rpg.SHOP_ITEMS, item)) return rpg.unchanged('Item gak dikenal.');
        if ((player.inventory?.[item] || 0) < qty || !Number.isSafeInteger((player.inventory[item] || 0) - qty)) return rpg.unchanged(`Kamu gak punya ${qty} ${item}.`);
        rpg.removeItem(player, item, qty);
        const listingId = 'mp_' + sender.split('@')[0] + '_' + Date.now();
        listings[listingId] = { id: listingId, seller: sender, item, qty, price, createdAt: Date.now() };
        return { text: `📦 Listing dibuat: ${qty} ${item} @ ${price} MC (ID: ${listingId})\nBeli: *.marketplace buy ${listingId}*` };
      }

      if (sub === 'buy') {
        const listingId = args[1] || '';
        const listing = Object.hasOwn(listings, listingId) ? listings[listingId] : null;
        if (!listing) return rpg.unchanged('Listing gak ditemukan.');
        if (listing.seller === sender) return rpg.unchanged('Gak bisa beli listing sendiri.');
        if (player.money < listing.price) return rpg.unchanged(`MC gak cukup. Butuh ${listing.price} MC, punya ${player.money} MC.`);
        if (!Object.hasOwn(state, listing.seller)) return rpg.unchanged('Seller udah gak terdaftar.');
        player.money -= listing.price;
        state[listing.seller].money += listing.price;
        rpg.addItem(player, listing.item, listing.qty);
        delete listings[listingId];
        return { text: `✅ Beli ${listing.qty} ${listing.item} dari ${mentionJid(listing.seller)} seharga ${listing.price} MC.\nSaldo: ${player.money} MC`, mentions: [listing.seller] };
      }

      // list / default
      const all = Object.values(listings);
      if (!all.length) return rpg.unchanged('Marketplace kosong. Jual item: *.marketplace sell <item> <qty> <price>*');
      const lines = all.map(l => `  ✦ ${l.id} — ${l.qty} ${l.item} @ ${l.price} MC (seller: ${mentionJid(l.seller)})`);
      return rpg.unchanged([theme.section('Marketplace'), ...lines, theme.sectionClose()].join('\n'));
    });
  }
};

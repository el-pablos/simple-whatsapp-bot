const clean = (value, fallback = '-') => String(value || '').replace(/[\p{C}*_~`]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || fallback;
const rupiah = value => `Rp${value.toLocaleString('id-ID')}`;
const product = kind => kind === 'sewa' ? 'Sewa Bot' : 'JadiBot';
const wib = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'medium', timeZone: 'Asia/Jakarta' });

function renderSlip(order) {
  if (order.fulfillment !== 'active' || !Number.isSafeInteger(order.activatedAt)) throw new Error('Order belum aktif.');
  return `===========================================
ㅤ      𝗠𝗢𝗢𝗡𝗩𝗘𝗜𝗟  𝗘𝗗𝗜𝗧𝗢𝗥𝗜𝗔  𝗣𝗔𝗬𝗠𝗘𝗡𝗧  𝗦𝗟𝗜𝗣
===========================================
═ㅤ 𝐂𝐔𝐒𝐓𝐎𝐌𝐄𝐑 𝐈𝐃𝐄𝐍𝐓𝐈𝐓𝐘 ㅤ✶
𖥔.. ㅤNama   : ${clean(order.buyerName)}
𖥔.. ㅤId     : ${order.id}

═ㅤ 𝐃𝐀𝐓𝐀 𝐑𝐄𝐐𝐔𝐄𝐒𝐓 ㅤ✶
𖥔.. ㅤProduk : ${product(order.kind)} · ${order.label}
𖥔.. ㅤHarga  : ${rupiah(order.price)}
𖥔.. ㅤStatus : AKTIF
𖥔.. ㅤWaktu  : ${wib.format(order.activatedAt)} WIB

🈣. _Terima kasih sudah berbelanja disini, ditunggu orderan selanjutnya_ ✨`;
}

function banner(kind, packages) {
  return `===========================================\nㅤ  𝗠𝗢𝗢𝗡𝗩𝗘𝗜𝗟  𝗘𝗗𝗜𝗧𝗢𝗥𝗜𝗔  |  ${product(kind)} Moonveil\n===========================================\n≡    Pilihan Paket :\n${packages.map(p => `𐚱.ㅤ ${p.id}  |  ${rupiah(p.price)}  |  ${p.label}`).join('\n')}`;
}

function details(order, account, prefix) {
  return [
    '===========================================',
    'ㅤ  𝗠𝗢𝗢𝗡𝗩𝗘𝗜𝗟  𝗘𝗗𝗜𝗧𝗢𝗥𝗜𝗔  |  𝗣𝗔𝗬𝗠𝗘𝗡𝗧  𝗗𝗘𝗧𝗔𝗜𝗟𝗦',
    '===========================================',
    `𖥔.. ㅤId     : ${order.id}`, `𖥔.. ㅤProduk : ${product(order.kind)} · ${order.label}`,
    ...(order.kind === 'sewa' ? [`𖥔.. ㅤGrup   : ${order.groupName} (${order.groupJid})`] : []),
    `┊    Total          :ㅤ ${rupiah(order.price)}`, '≡    Tambahan     :',
    `𖥔.    ${account.label} · ${account.number}\na.n. ${account.holder}`,
    '≡    N O T E     :',
    `> 🈣.ㅤSetelah transfer, balas pesan ini dengan foto/file gambar bukti atau gunakan caption ${prefix}bukti ${order.id}.`,
    `> 🈣.ㅤLalu tekan Konfirmasi Pembayaran atau ketik ${prefix}konfirmasi ${order.id}.`,
    '> Bukti hanya dikirim ke approver. Approver cek mutasi sebelum aktivasi.'
  ].join('\n');
}
module.exports = { clean, rupiah, product, wib, renderSlip, banner, details };

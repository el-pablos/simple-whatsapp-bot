// Alias pendek buat command yang sering diketik di grup.
const ALIASES = {
  s: 'sticker',
  pin: 'pinterest',
  stiker: 'sticker',
  img: 'toimg',
  audio: 'tomp3',
  sk: 'skata',
  sambungkata: 'skata',
  werewolf: 'ww',
  wwgc: 'ww',
  sewacek: 'sewa',
  inv: 'inventory',
  tas: 'inventory',
  me: 'profile',
  rpgprofile: 'profile',
  rpglb: 'rpgleaderboard',
  claimrpg: 'dailyrpg',
  clmrpg: 'dailyrpg',
  kirimmc: 'transfer',
  bayar: 'transfer',
  f100: 'family100',
  kerang: 'apakah',
  kapankah: 'apakah',
  siapakah: 'apakah',
  h: 'tagall',
  hidetag: 'tagall',
  qr: 'qrcode',
  todo: 'catatan',
  notes: 'catatan'
};

function resolve(name) {
  const key = String(name || '').toLowerCase();
  return ALIASES[key] || key;
}

module.exports = { ALIASES, resolve };

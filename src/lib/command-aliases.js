// Alias pendek buat command yang sering diketik di grup.
const ALIASES = {
  s: 'sticker',
  stiker: 'sticker',
  img: 'toimg',
  audio: 'tomp3',
  sk: 'skata',
  sambungkata: 'skata',
  werewolf: 'ww',
  wwgc: 'ww',
  sewacek: 'sewa'
};

function resolve(name) {
  const key = String(name || '').toLowerCase();
  return ALIASES[key] || key;
}

module.exports = { ALIASES, resolve };

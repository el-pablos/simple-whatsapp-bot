// Tema biblical buat semua tampilan bot Moonveil.
// Simbol dan kata-kata bernuansa kitab: ayat, perumpamaan, dan doa pendek.
// Semua command import dari sini biar style-nya konsisten.

const BORDER = '═══════════════════════════════';
const ORNAMENT = '✦ ✧ ✦';
const CROSS = '✝';

// Ayat pembuka tiap tampilan — seperti pembukaan surat dalam kitab.
const VERSES = {
  menu: 'Teranglah yang bersinar di tengah kegelapan, dan kegelapan tak menguasainya.',
  help: 'Berserulah kepada-Ku, maka Aku akan menjawab engkau, dan menunjukkan kepadamu hal-hal yang besar.',
  owner: 'Setiap pemberian yang baik datang dari atas, turun dari Bapa terang.',
  ping: 'Permata yang dikatakan "hilang" akan ditemukan kembali oleh mereka yang tekun mencari.',
  welcome: 'Lihat, Aku menjadikan segala sesuatu baru.',
  game: 'Bermainlah di hadapan-Ku dengan sukacita, sebab dari pada-Kulah segala kekuatan.',
  guide: 'Jalan itu sempit, tetapi mereka yang menemukannya menuju kehidupan.'
};

function verse(key) {
  return VERSES[key] || '';
}

function header(title, subtitle) {
  const lines = [
    `${ORNAMENT} *${title}* ${ORNAMENT}`,
    ''
  ];
  if (subtitle) lines.push(`_${subtitle}_`, '');
  return lines.join('\n');
}

function divider() {
  return `✧ ${BORDER} ✧`;
}

function section(title) {
  return `\n${ORNAMENT}\n*${title}*\n${ORNAMENT}`;
}

function verseText(text) {
  return `  ${text}`;
}

function entry(prefix, name, desc) {
  return `  ✦ ${prefix}${name}${desc ? ` — ${desc}` : ''}`;
}

function footer() {
  return `\n${divider()}\n_${CROSS} Moonveil — WhatsApp Bot MD_`;
}

function banner(verseKey) {
  const opening = verse(verseKey);
  const lines = [
    `${ORNAMENT} ${CROSS} ${ORNAMENT}`,
    `*M O O N V E I L*`,
    `_WhatsApp Bot MD_`,
    `${ORNAMENT} ${CROSS} ${ORNAMENT}`
  ];
  if (opening) {
    lines.push('', `_${opening}_`);
  }
  return lines.join('\n');
}

// Doa penutup singkat untuk pesan penting (welcome, owner, dll).
function benediction() {
  return `_${CROSS} Damai sejahtera menyertaimu._`;
}

module.exports = { BORDER, ORNAMENT, CROSS, VERSES, verse, header, divider, section, verseText, entry, footer, banner, benediction };

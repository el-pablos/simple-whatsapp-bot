// Tema Moonveil — sesuai desain Devi.
// Cat ASCII, box-drawing unicode, ornament bintang dan bulan.
// Tanpa simbol salib.

const BORDER = '═══════════════════════════════';
const ORNAMENT = '✦';
const CAT = '/ᐠ｡ꞈ｡ᐟ\\';
const MOON = '☾⃝࣪·︩︪';

function banner() {
  return [
    `     ${CAT}...  𝐌𝐎𝐎𝐍𝐕𝐄𝐈𝐋 𝐁𝐎𝐓  .. ݂${MOON}🐈‍⬛`,
    '',
    `Hallo, saya akan menemani kamu untuk sementara waktu.`,
    `Ayo melakukan hal menyenangkan bersama.`
  ].join('\n');
}

function userInfo(name, number) {
  return [
    '',
    '╭─────((  *User Info*  ))────╮',
    `│࣪㊑݂ ⋆ name  ˒˒ ${name || '-'}`,
    `│࣪㊑݂ ⋆ nomor ˒˒ ${number || '-'}`,
    '│࣪㊑݂ ⋆ status ˒˒ member',
    '╰─────────❍────────╯'
  ].join('\n');
}

function section(title) {
  return [
    `╭─ᰩꨴ✶ׄ────❲  *${title}*  ❳─────╮`,
    '│╭─••──────────── ︩︪͞⋆⃝☽──╯',
  ].join('\n');
}

function sectionClose() {
  return '╰────••────❍────••────╯';
}

function sectionDivider() {
  return '•──────────────────── • • 𖥔';
}

function entry(prefix, name) {
  return `││✦  ${prefix}${name}`;
}

function divider() {
  return `✧ ${BORDER} ✧`;
}

function footer() {
  return [
    divider(),
    `     _࣪𝜗𝜚᰷  Moonveil  :  WhatsApp Bot ✶_`,
    divider()
  ].join('\n');
}

// Kompatibilitas: command lama yang pakai verseText/header/benediction tetap jalan.
function verseText(text) {
  return text;
}

function header(title) {
  return `*${title}*`;
}

function benediction() {
  return '_Moonveil_';
}

module.exports = {
  BORDER, ORNAMENT, CAT, MOON,
  banner, userInfo, section, sectionClose, sectionDivider,
  entry, divider, footer,
  verseText, header, benediction,
  verse: () => '',
  VERSES: {}
};

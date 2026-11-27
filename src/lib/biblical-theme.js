// Tema biblical buat semua tampilan bot Moonveil.
// Semua command import dari sini biar style-nya konsisten.

const BORDER = '═══════════════════════════════';
const ORNAMENT = '✦ ✧ ✦';
const CROSS = '✝';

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

function verse(text) {
  return `  ${text}`;
}

function entry(prefix, name, desc) {
  return `  ✦ ${prefix}${name}${desc ? ` — ${desc}` : ''}`;
}

function footer() {
  return `\n${divider()}\n_${CROSS} Moonveil — WhatsApp Bot MD_`;
}

function banner() {
  return [
    `${ORNAMENT} ${CROSS} ${ORNAMENT}`,
    `*M O O N V E I L*`,
    `_WhatsApp Bot MD_`,
    `${ORNAMENT} ${CROSS} ${ORNAMENT}`
  ].join('\n');
}

module.exports = { BORDER, ORNAMENT, CROSS, header, divider, section, verse, entry, footer, banner };

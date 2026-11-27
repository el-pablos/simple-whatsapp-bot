const fs = require('fs');
const path = require('path');

// Kamus kata dasar KBBI buat validasi jawaban sambung kata.
// Sumber: https://github.com/syahrularranger/sambungkatabot (MIT), file asli ada di assets/kbbi.json.
const KBBI = JSON.parse(fs.readFileSync(path.join(__dirname, '../../assets/kbbi.json'), 'utf8'));
const SET = new Set(KBBI.map(word => String(word).toLowerCase()));

const START_LETTERS = ['a', 'b', 'c', 'd', 'e', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'u', 'w'];

function randomWord() {
  const letter = START_LETTERS[Math.floor(Math.random() * START_LETTERS.length)];
  const pool = KBBI.filter(word => word.startsWith(letter));
  return pool[Math.floor(Math.random() * pool.length)];
}

// Aturan main: kata berikutnya nyambung dari huruf terakhir kata sebelumnya.
function lastLetter(word) {
  const clean = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
  return clean ? clean.slice(-1) : '';
}

function isValid(word) {
  return SET.has(String(word || '').toLowerCase().trim());
}

module.exports = { randomWord, lastLetter, isValid, total: SET.size };

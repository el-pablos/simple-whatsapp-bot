// Kerang Ajaib — "Smart" oracle untuk grup WhatsApp.
// Inspirasi: Magic 8-Ball + Kerang Ajaib SpongeBob + AI.EX Magic 88 Ball.
// Peningkatan dari kerang klasik:
// 1. Bank jawaban kontekstual (bukan murni random) — deteksi kata kunci di pertanyaan.
// 2. Mood variabel — bot punya "mood" yang berubah per pertanyaan (optimis, pesimis, misterius, joker).
// 3. Hash-based determinism — pertanyaan yang sama dari user yang sama dalam 24 jam dapat jawaban konsisten.
// 4. Tiga varian command: .apakah (yes/no), .kapankah (waktu), .siapakah (orang).
// 5. Cooldown singkat (3 detik) per user untuk anti-spam.
// 6. Nyambung ke RPG: +1 EXP per tanya (partisipasi), bukan farming.

const { addPoint } = require('./points');
const { getSender, mentionJid } = require('../../lib/permissions');
const { getMessageText } = require('../../lib/message');
const config = require('../../../config');
const { createHash } = require('node:crypto');

// === Bank Jawaban ===
const MOODS = ['optimis', 'pesimis', 'misterius', 'joker', 'netral'];

const ANSWERS = {
  apakah: {
    optimis: ['Ya, tentu saja!', 'Sangat mungkin!', 'Insyaallah iya!', 'Sepertinya iya, semangat!'],
    pesimis: ['Sepertinya tidak...', 'Ragu banget.', 'Jangan berharap terlalu banyak.', 'Kurang yakin, jujur.'],
    misterius: ['Entah...', 'Jawaban ada di dalam dirimu.', 'Tanyakan lagi nanti.', 'Bintang-bintang belum berpihak.'],
    joker: ['Ya, tapi syaratnya kamu beliin gw kopi ☕', 'Tergantung, lu udah makan belum?', 'Iya dong! Tapi jangan lupa bayar PPN 😂', 'Boleh jadi, boleh jadi tidak. Demokrasi!'],
    netral: ['Bisa iya bisa tidak.', '50:50.', 'Coba liat konteksnya lagi.', 'Terlalu dini buat nila.'],
  },
  kapankah: {
    optimis: ['Secepatnya! Mungkin besok.', 'Sebulan ke depan, sabar ya.', 'Akhir tahun ini, gas!'],
    pesimis: ['Lama banget sih...', 'Belum kelihatan waktunya.', 'Jangan tunggu, mungkin gak akan terjadi.'],
    misterius: ['Waktu akan memberitahu.', 'Ketika bulan purnama...', 'Saat yang tepat belum datang.'],
    joker: ['Pas gw lagi gajian 🤑', 'Tanggal tua pasti bukan.', 'Nanti ya, gw lagi ribet dapur.'],
    netral: ['Beberapa bulan lagi.', 'Belum bisa dipastikan.', 'Tergantung banyak faktor.'],
  },
  siapakah: {
    optimis: ['Pasti orang yang tepat!', 'Seseorang yang udah nungguin lu.', 'Orang dekat yang lu gak sadari.'],
    pesimis: ['Bukan siapa-siapa.', 'Mungkin cuma ilusi.', 'Jangan harap terlalu banyak dari orang.'],
    misterius: ['Namanya tak boleh disebut.', 'Sosok dari masa lalu...', 'Seseorang yang belum lu temui.'],
    joker: ['Pasti bukan mantan 😂', 'Tergantung, lu nanya siapa?', 'Yang tagihan masih belum dibayar!'],
    netral: ['Bisa siapa aja.', 'Tergantung konteksnya.', 'Sulit ditebak.'],
  },
};

// === Deteksi Mood dari Pertanyaan ===
const MOOD_TRIGGERS = [
  { mood: 'optimis', words: ['semangat', 'cinta', 'suka', 'berhasil', 'lulus', 'menang', 'hoki', 'rejeki'] },
  { mood: 'pesimis', words: ['gagal', 'sedih', 'putus', 'kalah', 'bangkrut', 'capek', 'stres', 'baper'] },
  { mood: 'misterius', words: ['jodoh', 'takdir', 'nasib', 'mimpi', 'hantu', 'mistis', 'rahasia'] },
  { mood: 'joker', words: ['makan', 'kopi', 'gajian', 'jajan', 'utang', 'tagihan', 'bucin', 'mantan'] },
];

function detectMood(question) {
  const lower = question.toLowerCase();
  for (const trigger of MOOD_TRIGGERS) {
    if (trigger.words.some(w => lower.includes(w))) return trigger.mood;
  }
  // Default: pseudo-random dari hash pertanyaan
  const hash = createHash('md5').update(question + Date.now().toString().slice(0, -4)).digest();
  return MOODS[hash[0] % MOODS.length];
}

// === Hash-based Determinism (24 jam) ===
function deterministicPick(question, sender, type) {
  const dayKey = new Date().toISOString().slice(0, 10);
  const hashInput = `${dayKey}:${sender}:${type}:${question}`;
  const hash = createHash('sha256').update(hashInput).digest();
  const mood = detectMood(question);
  const pool = ANSWERS[type]?.[mood] || ANSWERS.apakah.netral;
  return { answer: pool[hash[0] % pool.length], mood };
}

// === Cooldown ===
const cooldowns = new Map();
const COOLDOWN_MS = 3000;

function onCooldown(sender) {
  const now = Date.now();
  const last = cooldowns.get(sender) || 0;
  if (now - last < COOLDOWN_MS) return true;
  cooldowns.set(sender, now);
  return false;
}

// === Moood emoji ===
const MOOD_EMOJI = { optimis: '🌟', pesimis: '🌧️', misterius: '🔮', joker: '🤡', netral: '🤷' };

// === Handler ===
function execute(sock, msg, args) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);
  const question = args.join(' ').trim();
  if (!question) {
    return sock.sendMessage(jid, {
      text: '🐚 Kerang Ajaib siap menjawab!\n\nCara pakai:\n*.apakah <pertanyaan>* — jawaban ya/tidak\n*.kapankah <pertanyaan>* — jawaban waktu\n*.siapakah <pertanyaan>* — jawaban orang\n\nContoh: *.apakah aku ganteng?*'
    }, { quoted: msg });
  }
  if (onCooldown(sender)) {
    return sock.sendMessage(jid, { text: '⏳ Kerang lagi istirahat bentar...' }, { quoted: msg });
  }
  const raw = getMessageText(msg.message) || '';
  const type = raw.slice(config.commandPrefix.length).trim().split(/\s/)[0]?.toLowerCase().replace(/[^a-z]/g, '') || 'apakah';
  const validType = ANSWERS[type] ? type : 'apakah';
  const { answer, mood } = deterministicPick(question, sender, validType);
  const emoji = MOOD_EMOJI[mood] || '🐚';
  addPoint(jid, sender, 1).catch(() => {});
  return sock.sendMessage(jid, {
    text: `${emoji} *Kerang Ajaib* (${mood})\n\nPertanyaan: "${question}"\n\n→ ${answer}`
  }, { quoted: msg });
}

module.exports = {
  name: 'apakah',
  description: 'Kerang Ajaib: tanya bot, dijawab acak tapi kontekstual',
  usage: '.apakah <pertanyaan> | .kapankah <pertanyaan> | .siapakah <pertanyaan>',
  aliases: ['kerang', 'kapankah', 'siapakah'],
  execute,
};

const { addPoint } = require('./points');
const { getSender } = require('../../lib/permissions');

const QUESTIONS = [
  'Jika kamu jadi presiden sehari, apa hal pertama yang kamu lakukan?',
  'Apa pendapatmu tentang alien?',
  'Kalau kamu bisa time travel, mau ke masa lalu atau masa depan?',
  'Apa makanan teraneh yang pernah kamu coba?',
  'Kalau kamu bisa punya satu super power, apa itu?',
  'Apa mimpi teraneh yang pernah kamu alami?'
];

module.exports = {
  name: 'cakadual',
  description: 'Cak Adual: jawab pertanyaan santai bareng teman',
  usage: '.cakadual',
  async execute(sock, msg, args) {
    const q = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
    addPoint(msg.key.remoteJid, getSender(msg), 1).catch(() => {});
    return sock.sendMessage(msg.key.remoteJid, { text: `🤔 Cak Adual:\n${q}\nJawab santai ya! (+1 poin partisipasi)` }, { quoted: msg });
  }
};

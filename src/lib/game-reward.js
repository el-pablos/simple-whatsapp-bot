// Integrasi game → RPG EXP.
// Penerima: hanya pemain yang sudah terdaftar di Moonveil World.
// Jumlah dipakai baik untuk soal juadah maupun kumpulan; pemanggil bisa opt-out.
// Catatan: game handler tunggal tidak selalu mengekspos outcome (win/loss/streak),
// jadi integrasi defaultnya EXP kumpulan; permainan yang punya outcome sendiri
// bisa memanggil awardPlay dengan opsi outcome jika ingin (lihat rpg-engine).

const MEMBERSHIP_ERROR = null;

// category tidak dipakai untuk EXP di engine (EXP generik), tapi disimpan untuk debugging.
async function awardPlay(sender, { amount = 5, outcome = null, category = 'game', txId } = {}) {
  if (typeof sender !== 'string' || !sender) return { awarded: false, reason: 'no-sender' };
  if (!Number.isSafeInteger(amount) || amount <= 0) return { awarded: false, reason: 'bad-amount' };
  let rpg;
  try { rpg = require('../lib/rpg-engine'); } catch { return { awarded: false, reason: 'rpg-unavailable' }; }
  return (await rpg.awardPlay(sender, { amount, outcome, txId })) || { awarded: false, reason: 'no-result' };
}

module.exports = { awardPlay };


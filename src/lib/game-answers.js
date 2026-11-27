const gameAnswers = new Map();

// Daftarkan penjawab game per chat: jawaban plain text di chat tanpa perlu command.
function register(chatId, handler) {
  const key = String(chatId);
  if (typeof handler !== 'function') throw new TypeError('handler harus fungsi');
  gameAnswers.set(key, handler);
}

function clear(chatId) {
  gameAnswers.delete(String(chatId));
}

function handle(chatId, sender, text) {
  const handler = gameAnswers.get(String(chatId));
  if (!handler) return false;
  const reply = handler(String(text || '').trim(), sender);
  if (!reply) return false;
  if (typeof reply === 'string') return { text: reply };
  return reply;
}

module.exports = { register, clear, handle };

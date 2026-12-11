const config = require('../../config');

const { privateJid } = require('./permissions');

function ownerDestination() {
  if (/^[1-9]\d{0,14}$/.test(config.ownerNumber)) return `${config.ownerNumber}@s.whatsapp.net`;
  for (const jid of config.ownerJids) {
    const destination = privateJid(jid);
    if (destination) return destination;
  }
  return null;
}

// No queue or retries. A timed-out transport keeps its slot until settlement
// or socket replacement: Promise.race alone cannot cancel a Baileys send.
function createOwnerAlerts({ now = () => Date.now(), timeoutMs = 1500 } = {}) {
  let current, busy, nextAttempt = 0;
  const recent = new Map();
  function open(sock) {
    if (current !== sock) busy = null;
    current = sock;
  }
  function close(sock) {
    if (!sock || current === sock) open(null);
  }
  function report(kind, command, sock = current) {
    if (!sock || sock !== current || busy || config.ownerErrorAlerts === false) return;
    let text;
    if (kind === 'command' && typeof command === 'string' && /^[a-z][a-z0-9_-]{0,39}$/.test(command)) text = `perintah gagal (${command})`;
    else if (kind === 'rejection') text = 'promise proses ditolak';
    else if (kind === 'fatal') text = 'proses akan dihentikan';
    else return;
    const jid = ownerDestination();
    const time = now();
    if (!jid || time < nextAttempt || time < (recent.get(text) || 0)) return;
    nextAttempt = time + 10_000;
    if (recent.size >= 32 && !recent.has(text)) recent.delete(recent.keys().next().value);
    recent.set(text, time + 300_000);
    const ticket = busy = {};
    return new Promise(resolve => {
      const timer = setTimeout(resolve, timeoutMs);
      timer.unref?.();
      setImmediate(async () => {
        try {
          if (busy === ticket && current === sock) await sock.sendMessage(jid, { text: `Gangguan bot: ${text}.` });
        } catch { /* Best effort; never report a failed notification. */ }
        finally {
          clearTimeout(timer);
          if (busy === ticket) busy = null;
          resolve();
        }
      });
    });
  }
  return { open, close, report };
}

module.exports = { createOwnerAlerts, ownerDestination };

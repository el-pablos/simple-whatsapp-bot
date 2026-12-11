const sessionMessages = new Set([
  'Closing session:', 'Opening session:', 'Removing old closed session:', 'Session already closed'
]);
const guarded = Symbol('signal-log-guard');

function installSignalLogGuard() {
  for (const level of ['info', 'warn', 'error']) {
    const write = console[level];
    if (write[guarded]) continue;
    const filter = function (message, ...args) {
      // libsignal logs full ratchet objects and an error per old session.
      // Keep its summary and Baileys' retry events; never log these objects.
      if (sessionMessages.has(message)) return write.call(this, message);
      if (level === 'error' && typeof message === 'string' && message.startsWith('Session error:')) return;
      return write.call(this, message, ...args);
    };
    filter[guarded] = true;
    console[level] = filter;
  }
}

module.exports = { installSignalLogGuard };

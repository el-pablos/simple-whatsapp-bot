const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const config = require('../../config');
const database = require('../../src/lib/database');
const cache = require('../../src/lib/cache');
const gameAnswers = require('../../src/lib/game-answers');

// WHATSAPP and provider fakes only; the entrypoint, parser, handler, and files are real.
module.exports = async function fixture(t, { seed: initialSeed = 287129793, now = Date.UTC(2025, 5, 19, 1), launchTenant, open = true } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'moonveil-chat-'));
  const previous = { basePath: database.basePath, ownerNumber: config.ownerNumber, ownerJids: config.ownerJids };
  const [owner, admin, member, other, bot] = [101, 102, 103, 104, 105].map(n => `${n}@s.whatsapp.net`);
  const group = '120363000000000001@g.us';
  const listeners = new Map();
  const sent = [], calls = [], timers = [], chats = new Set([group]);
  let sequence = 0, rng = initialSeed >>> 0, close;
  const realTimeout = setTimeout;

  t.after(async () => {
    try {
      await close?.();
      cache.flushWrites();
    } finally {
      for (const timer of timers) clearTimeout(timer);
      for (const chat of chats) gameAnswers.clear(chat);
      for (const filename of Object.values(database.files)) {
        const file = path.resolve(dir, filename);
        cache.invalidate(file);
        cache.writeQueue.delete(file);
        cache.fileWatchers.get(file)?.stop?.();
        require('node:fs').unwatchFile(file);
        cache.fileWatchers.delete(file);
      }
      database.basePath = previous.basePath;
      config.ownerJids = previous.ownerJids;
      config.ownerNumber = previous.ownerNumber;
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  t.mock.method(global, 'setTimeout', (...args) => {
    const timer = realTimeout(...args);
    timers.push(timer);
    return timer;
  });
  t.mock.timers.enable({ apis: ['Date'], now });
  t.mock.method(Math, 'random', () => (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 0x100000000);
  database.basePath = dir;
  config.ownerJids = [owner];
  config.ownerNumber = '';

  // Fail closed if a case forgot its provider fixture.
  for (const [module, method] of [[require('node:http'), 'request'], [require('node:https'), 'request'], [global, 'fetch']]) {
    t.mock.method(module, method, () => { assert.fail(`Unmocked provider request: ${method}`); });
  }

  const sock = {
    user: { id: bot, name: 'Moonveil' }, ws: { isOpen: true },
    ev: { on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(fn);
    } },
    async sendMessage(jid, body, options) {
      sent.push({ jid, ...body, options });
      return { key: { remoteJid: jid, id: options?.messageId || `reply-${sent.length}`, fromMe: true } };
    },
    async groupMetadata(jid) {
      return { id: jid, subject: 'Fixture Hub', owner, announce: false, participants: [
        { id: owner, admin: 'superadmin' }, { id: admin, admin: 'admin' },
        { id: member }, { id: other }, { id: bot, admin: 'admin' }
      ] };
    },
    async groupParticipantsUpdate(jid, users, action) {
      calls.push(['groupParticipantsUpdate', jid, users, action]);
      return users.map(user => ({ jid: user, status: '200' }));
    }
  };
  for (const name of ['groupUpdateSubject', 'groupUpdateDescription', 'groupSettingUpdate', 'groupLeave', 'sendPresenceUpdate', 'readMessages']) {
    sock[name] = async (...args) => { calls.push([name, ...args]); };
  }
  sock.groupInviteCode = async jid => { calls.push(['groupInviteCode', jid]); return 'fixture-invite-only'; };
  sock.groupFetchAllParticipating = async () => ({ [group]: await sock.groupMetadata(group) });
  const event = async (name, data) => {
    const start = sent.length;
    assert.ok(listeners.has(name), `Missing production listener: ${name}`);
    await Promise.all(listeners.get(name).map(listener => listener(data)));
    return sent.slice(start);
  };
  function envelope(text, { id = `fixture-${++sequence}`, sender = member, chat = group, mentions, quoted, fromMe, message, key } = {}) {
    chats.add(chat);
    const contextInfo = { mentionedJid: mentions, ...quoted };
    return { key: { id, remoteJid: chat, participant: chat.endsWith('@g.us') ? sender : undefined, fromMe, ...key },
      message: message ?? (mentions || quoted ? { extendedTextMessage: { text, contextInfo } } : { conversation: text }) };
  }

  const { startBot, stopBackground } = require('../../index');
  close = stopBackground;
  await startBot({
    auth: async () => ({ state: { creds: { registered: true } }, saveCreds: async () => {} }),
    socket: () => sock,
    versionFor: async () => ({ version: [2, 3000, 1] }), launchTenant
  });
  if (open) await event('connection.update', { connection: 'open' });
  return {
    dir, group, owner, admin, member, other, bot, sock, sent, calls, envelope, event,
    send: (text, options = {}) => event('messages.upsert', { type: options.type ?? 'notify', messages: [envelope(text, options)] }),
    batch: (...messages) => event('messages.upsert', { type: 'notify', messages }),
    time: ms => t.mock.timers.setTime(ms),
    async seed(key, data) {
      const file = database.getFilePath(key);
      cache.invalidate(file);
      cache.writeQueue.delete(file);
      await fs.writeFile(file, JSON.stringify(data), { mode: 0o600 });
    },
    flush: async () => { await cache.forceFlush(); },
    async readPointTotal(chat = group, user = member) {
      const [legacy, world] = await Promise.all([this.read('points'), this.read('rpgUser')]);
      return { [user]: (legacy[chat]?.[user] ?? 0) + (world.$moonveil?.gamePoints?.[chat]?.[user] ?? 0) };
    },
    async read(key) {
      try { return JSON.parse(await fs.readFile(database.getFilePath(key), 'utf8')); }
      catch (error) { if (error.code !== 'ENOENT') throw error; return {}; }
    }
  };
};

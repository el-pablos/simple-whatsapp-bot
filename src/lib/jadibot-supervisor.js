const { randomBytes } = require('node:crypto');
const path = require('node:path');
const { acquireLock } = require('./rental-lock');
const { hash, privateDir } = require('./rental-orders');
const { phone } = require('./jadibot-auth');
const { MS_PER_DAY } = require('./sewa');
const { setTimeout: delay } = require('node:timers/promises');

const stopped = row => !row || row.kind !== 'jadibot' || row.payment !== 'verified' || ['expired', 'revoked'].includes(row.fulfillment);
const manual = ['LOGGED_OUT', 'PAIRING_REQUIRED', 'WRONG_ACCOUNT', 'INVALID_AUTH', 'AUTH_SAVE', 'SESSION_CONFLICT', 'BOOT_TIMEOUT', 'RETRY_LIMIT'];
const reasons = new Set([...manual, 'CONNECTION_LOST', 'CONNECTION_FAILED', 'WORKER_FAILED', 'EXPIRED', 'CODE_UNCERTAIN']);
function createSupervisor({ storage: db, dir, launch, sendCode, onActive, clock = Date.now }) {
  const live = new Map(), retries = new Map(), attempts = new Map();
  let queue = Promise.resolve(), closing = false;
  function serial(fn) {
    const run = queue.then(fn);
    queue = run.catch(() => {});
    return run;
  }
  function send(slot, message) {
    return new Promise((resolve, reject) => {
      if (!slot.child.connected) return reject(new Error('Worker disconnected.'));
      slot.child.send({ ...message, generation: slot.generation }, error => error ? reject(error) : resolve());
    });
  }
  function end(slot) {
    if (slot.stopping) return;
    slot.stopping = true;
    clearTimeout(slot.boot);
    if (slot.done) return;
    void send(slot, { type: 'stop' }).catch(() => {});
    slot.kill = setTimeout(() => { try { slot.child.kill('SIGKILL'); } catch {} }, 3500);
    slot.kill.unref();
  }
  function cancelRetry(id) { clearTimeout(retries.get(id)); retries.delete(id); }
  async function fail(slot, reason) {
    if (slot.stopping) return;
    slot.reason = reason;
    end(slot);
    const row = await db.getOrder(slot.id);
    if (!stopped(row)) await db.setTenantPhase(slot.id, reason === 'EXPIRED' ? 'expired' : 'needs_retry', reason, clock());
  }
  async function work(slot, message) {
    if (live.get(slot.tenant) !== slot || slot.stopping || message?.generation !== slot.generation) return;
    if (['closed', 'failed'].includes(message.type)) {
      await fail(slot, reasons.has(message.reason) ? message.reason : 'WORKER_FAILED');
      return;
    }
    if (slot.done) return;
    const row = await db.getOrder(slot.id);
    if (stopped(row)) { end(slot); return; }
    if (row.expiresAt && row.expiresAt <= clock()) { await fail(slot, 'EXPIRED'); return; }
    switch (message.type) {
      case 'code':
        if (!slot.allowPairing || slot.phase !== 'starting' || slot.codeSent || !/^[A-Z0-9]{8}$/.test(message.code)) return;
        slot.codeSent = true;
        // No retries on ambiguous delivery, and the code never reaches the store.
        try {
          await Promise.race([sendCode(row, message.code), delay(10000, null, { ref: false }).then(() => { throw new Error('code relay timeout'); })]);
        } catch { await fail(slot, 'CODE_UNCERTAIN'); }
        return;
      case 'ready':
        if (slot.phase !== 'starting') return;
        if (message.phoneJid !== slot.phoneJid) { await fail(slot, 'WRONG_ACCOUNT'); return; }
        slot.phase = 'ready';
        await send(slot, { type: 'serve' });
        return;
      case 'serving': {
        if (slot.phase !== 'ready') return;
        const at = row.activatedAt ?? clock();
        const until = row.expiresAt ?? (at + row.days * MS_PER_DAY);
        const starting = await db.setTenantPhase(row.id, 'starting', null, clock());
        if (starting?.fulfillment !== 'starting' || slot.done) { end(slot); return; }
        slot.term = { activatedAt: at, expiresAt: until };
        slot.phase = 'enabling';
        await send(slot, { type: 'enable', expiresAt: until });
        return;
      }
      case 'enabled': {
        if (slot.phase !== 'enabling' || slot.done || row.fulfillment !== 'starting') return;
        const active = await db.markActive({ id: row.id, activationKey: row.id, ...slot.term, now: clock() });
        if (active.fulfillment !== 'active' || slot.done) { end(slot); return; }
        clearTimeout(slot.boot);
        slot.phase = 'online';
        attempts.delete(row.id);
        if (active.slip?.status === 'queued') void Promise.resolve(onActive(active)).catch(() => {});
        return;
      }
    }
  }
  async function startInner(id, { allowPairing = false, explicit = false } = {}) {
    const row = await db.getOrder(id);
    if (closing || stopped(row)) return 'NOT_ELIGIBLE';
    if (row.expiresAt && row.expiresAt <= clock()) {
      await db.setTenantPhase(id, 'expired', 'EXPIRED', clock()); return 'EXPIRED';
    }
    if (!explicit && manual.includes(row.serviceReason)) return 'MANUAL_RETRY';
    const phoneJid = row.buyerIds.find(phone);
    if (!phoneJid) return 'IDENTITY_REQUIRED';
    const tenant = hash(phoneJid), generation = randomBytes(16).toString('hex');
    const running = live.get(tenant);
    if (running) return running.id === id && !running.stopping ? 'RUNNING' : 'SLOT_BUSY';
    const root = path.join(dir, 'tenants');
    await privateDir(dir);
    await privateDir(root);
    let lock, child;
    try {
      lock = await acquireLock(path.join(root, tenant), '0');
    } catch (error) { return error.code === 'RENTAL_LOCK_UNAVAILABLE' ? 'SLOT_BUSY' : 'ISOLATION_REQUIRED'; }
    try { child = await launch({ tenant, generation, phoneJid, id, dir: path.join(root, tenant) }, lock.fd); }
    catch { await lock.close(); return 'ISOLATION_REQUIRED'; }
    const slot = { tenant, generation, phoneJid, id, child, lock, phase: 'starting', allowPairing };
    live.set(tenant, slot);
    slot.exited = new Promise(resolve => {
      const done = () => {
        if (slot.done) return;
        slot.done = true;
        clearTimeout(slot.boot);
        clearTimeout(slot.kill);
        resolve();
        void serial(async () => {
          if (live.get(tenant) !== slot) return;
          live.delete(tenant);
          await lock.close();
          if (closing) return;
          const latest = await db.getOrder(id);
          if (stopped(latest)) return;
          if (!slot.reason) await db.setTenantPhase(id, 'needs_retry', 'WORKER_FAILED', clock());
          if (latest.expiresAt && ['CONNECTION_LOST', undefined].includes(slot.reason) && latest.expiresAt > clock()) {
            const n = (attempts.get(id) || 0) + 1;
            attempts.set(id, n);
            if (n > 3) { await db.setTenantPhase(id, 'needs_retry', 'RETRY_LIMIT', clock()); return; }
            const timer = setTimeout(() => { retries.delete(id); void start(id).catch(() => {}); }, 1000 * 2 ** (n - 1));
            timer.unref();
            retries.set(id, timer);
          }
        }).catch(() => {});
      };
      child.once('error', done);
      child.once('exit', done);
    });
    child.on('message', message => { void serial(() => work(slot, message)).catch(() => { end(slot); }); });
    slot.boot = setTimeout(() => { void serial(() => fail(slot, 'BOOT_TIMEOUT')).catch(() => end(slot)); }, 120000);
    slot.boot.unref();
    try { await send(slot, { type: 'start', phoneJid, allowPairing }); }
    catch { end(slot); return 'SLOT_BUSY'; }
    return 'STARTED';
  }
  function start(id, options) { return serial(() => startInner(id, options)); }
  function retry(id, ids, phoneJid) {
    return serial(async () => {
      if (phoneJid) await db.bindBuyerPhone(id, ids, phoneJid, clock());
      else return 'IDENTITY_REQUIRED';
      cancelRetry(id);
      attempts.delete(id);
      return startInner(id, { allowPairing: true, explicit: true });
    });
  }
  async function sweep(restore) {
    if (closing) return;
    for (const row of await db.list()) {
      if (row.kind !== 'jadibot' || row.payment !== 'verified') continue;
      const terminal = stopped(row) || (row.expiresAt && row.expiresAt <= clock());
      if (terminal) {
        if (!stopped(row)) await db.setTenantPhase(row.id, 'expired', 'EXPIRED', clock());
        cancelRetry(row.id);
        for (const slot of live.values()) if (slot.id === row.id) end(slot);
      } else if (restore && online(row.id)) {
        // Main transport can reconnect without the tenant having to relink.
        if (row.fulfillment === 'active' && row.slip?.status === 'queued') await onActive(row).catch(() => {});
      } else if (restore && (row.expiresAt || row.fulfillment === 'starting') && !retries.has(row.id)) await startInner(row.id);
    }
  }
  function revoke(id) {
    return serial(async () => {
      const row = await db.setTenantPhase(id, 'revoked', 'REVOKED', clock());
      cancelRetry(id);
      for (const slot of live.values()) if (slot.id === id) end(slot);
      return row;
    });
  }
  async function stopAll() {
    const active = await serial(() => {
      closing = true;
      for (const id of retries.keys()) cancelRetry(id);
      const all = [...live.values()];
      for (const slot of all) end(slot);
      return all;
    });
    await Promise.all(active.map(slot => slot.exited));
    await queue;
  }
  const online = id => [...live.values()].some(slot => slot.id === id && slot.phase === 'online' && !slot.done && !slot.stopping);
  return { start, retry, revoke, online, recover: () => serial(() => sweep(true)), tick: () => serial(() => sweep(false)), stopAll, idle: () => queue };
}
module.exports = { createSupervisor };

const fs = require('node:fs/promises');
const path = require('node:path');
const { constants } = require('node:fs');
const { randomBytes, createHash } = require('node:crypto');
const { read, publish, publishBytes } = require('./rpg-transaction');
const { withLock } = require('./rental-lock');
const { PACKAGES: SEWA, MS_PER_DAY } = require('./sewa');
const { privateJid } = require('./permissions');

const JADIBOT = [
  { id: '01', days: 7, price: 5000, label: '1 minggu' },
  { id: '02', days: 30, price: 20000, label: '1 bulan (30 hari)' }
];
const PACKAGES = { sewa: SEWA, jadibot: JADIBOT };
const ORDER_ID = /^MV-(?:SW|JB)-[0-9A-F]{12}$/;
const GROUP_ID = /^\d+(?:-\d+)?@g\.us$/;
const HANDLE = /^[0-9a-f]{32}\.proof$/;
const DIGEST = /^[0-9a-f]{64}$/;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_PROOF = 5 * 1024 * 1024;
const hash = value => createHash('sha256').update(value).digest('hex');
const fail = code => { throw Object.assign(new Error(code), { code }); };
const openAt = (o, now) => o.payment === 'review' ||
  (o.payment === 'verified' && !['active', 'expired', 'revoked'].includes(o.fulfillment) && (!o.expiresAt || o.expiresAt > now)) ||
  (o.payment === 'waiting_proof' && (o.proof || o.draftExpiresAt > now));
const namespace = jid => jid.slice(jid.indexOf('@'));
const overlapsBuyer = (o, ids) => o.buyerIds.some(id => ids.includes(id));
const sameBuyer = (o, ids) => overlapsBuyer(o, ids) &&
  ids.every(id => o.buyerIds.every(known => known === id || namespace(known) !== namespace(id)));
const proofPromptFor = (o, chat, id) => o.proofPrompts?.findLast(p => p.chat === chat && (!id || p.id === id))?.id;
const authorized = (state, id, buyerJid) => {
  const o = state.orders[id];
  if (!o || !sameBuyer(o, [buyerJid])) fail('ORDER_NOT_FOUND');
  return o;
};
const snapshot = o => JSON.stringify(o);

async function privateDir(dir) {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const stat = await fs.lstat(dir);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077)) fail('UNSAFE_RENTAL_DIRECTORY');
}

function createOrders({ dir, capacity = 0, approverJid } = {}) {
  const file = path.join(dir, 'orders.json');
  const approved = privateJid(approverJid);
  async function load() {
    try {
      const s = await read(file);
      if (s.version !== 1 && Object.keys(s).length === 0) {
        // An existing empty object is not a valid ledger; only ENOENT means new.
        try { await fs.lstat(file); } catch (e) { if (e.code === 'ENOENT') return { version: 1, orders: {}, references: {} }; throw e; }
      }
      if (s.version !== 1 || !s.orders || Array.isArray(s.orders) || typeof s.orders !== 'object' ||
          !s.references || Array.isArray(s.references) || typeof s.references !== 'object') fail('INVALID_ORDER_STORE');
      return s;
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof TypeError) fail('INVALID_ORDER_STORE');
      throw error;
    }
  }
  async function change(fn) {
    await privateDir(dir);
    return withLock(file, async () => {
      const state = await load();
      const before = snapshot(state);
      const result = await fn(state);
      if (snapshot(state) !== before) await publish(file, state);
      return result;
    });
  }
  const list = async () => Object.values((await load()).orders);
  const getOrder = async id => ORDER_ID.test(id) ? (await load()).orders[id] || null : null;
  const findOpen = async (ids, now = Date.now()) => (await list()).find(o => openAt(o, now) && sameBuyer(o, ids)) || null;
  async function createOrder({ kind, buyerJid, buyerIds, buyerName = '', groupJid, groupName, packageId, accountId, accountLabel, now = Date.now() }) {
    const pkg = Object.hasOwn(PACKAGES, kind) && PACKAGES[kind].find(p => p.id === packageId);
    if (!pkg || !DIGEST.test(accountId) || buyerJid !== privateJid(buyerJid) ||
        !Array.isArray(buyerIds) || !buyerIds.includes(buyerJid) || buyerIds.some(x => !x || x !== privateJid(x)) ||
        (kind === 'sewa' && !GROUP_ID.test(groupJid))) fail('INVALID_ORDER');
    return change(state => {
      const all = Object.values(state.orders);
      const existing = all.filter(o => overlapsBuyer(o, buyerIds));
      const own = existing.find(o => openAt(o, now));
      if (own) {
        if (!sameBuyer(own, buyerIds)) fail('IDENTITY_CONFLICT');
        return own;
      }
      if (kind === 'sewa' && all.some(o => o.groupJid === groupJid && openAt(o, now))) fail('GROUP_CHECKOUT_PENDING');
      if (kind === 'jadibot') {
        if (existing.some(o => o.kind === kind && o.fulfillment === 'active' && o.expiresAt > now)) fail('ALREADY_ACTIVE');
        if (all.filter(o => o.kind === kind && (openAt(o, now) || (o.fulfillment === 'active' && o.expiresAt > now))).length >= capacity) fail('CAPACITY_FULL');
      }
      let id;
      do { id = `MV-${kind === 'sewa' ? 'SW' : 'JB'}-${randomBytes(6).toString('hex').toUpperCase()}`; } while (state.orders[id]);
      return state.orders[id] = { id, kind, buyerJid, buyerIds: [...new Set(buyerIds)], buyerName,
        ...(kind === 'sewa' && { groupJid, groupName }), packageId, label: pkg.label, days: pkg.days, price: pkg.price,
        accountId, accountLabel, createdAt: now, draftExpiresAt: now + MS_PER_DAY, payment: 'waiting_proof', fulfillment: 'idle' };
    });
  }
  async function recordProof({ id, buyerJid, media, mime, sourceId, promptId, promptChat, now = Date.now() }) {
    return change(async state => {
      const o = authorized(state, id, buyerJid);
      if (o.payment !== 'waiting_proof') fail('PROOF_LOCKED');
      const late = !o.proof && o.draftExpiresAt <= now;
      const bound = promptId && proofPromptFor(o, promptChat, promptId);
      if (late && !bound) fail('DRAFT_EXPIRED');
      if (promptId !== undefined && !bound) fail('STALE_PROMPT');
      if (o.proofSourceIds?.includes(sourceId)) return o;
      if ((o.proofSourceIds?.length || 0) >= 10) fail('PROOF_LIMIT');
      if (!Buffer.isBuffer(media) || !media.length || media.length > MAX_PROOF || !IMAGE_TYPES.includes(mime) ||
          typeof sourceId !== 'string' || !sourceId.length || sourceId.length > 128) fail('INVALID_PROOF');
      const handle = `${randomBytes(16).toString('hex')}.proof`;
      await publishBytes(path.join(dir, handle), media, { exclusive: true });
      o.proof = { handle, mime, size: media.length, digest: hash(media), sourceId, at: now };
      (o.proofSourceIds ||= []).push(sourceId);
      if (late) o.latePayment = true;
      return o;
    });
  }
  async function readProof(proof) {
    if (!HANDLE.test(proof?.handle)) fail('INVALID_PROOF');
    const fd = await fs.open(path.join(dir, proof.handle), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const stat = await fd.stat();
      if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid() || (stat.mode & 0o077) || stat.size !== proof.size || stat.size > MAX_PROOF) fail('INVALID_PROOF');
      const bytes = await fd.readFile();
      if (hash(bytes) !== proof.digest) fail('INVALID_PROOF');
      return bytes;
    } finally { await fd.close(); }
  }
  function collectProofs() {
    // Same lock as publication: a referenced image can never be swept mid-commit.
    return change(async state => {
      const keep = new Set(Object.values(state.orders).map(o => o.proof?.handle));
      for (const name of await fs.readdir(dir)) {
        if ((HANDLE.test(name) && !keep.has(name)) || /^(?:orders\.json|[0-9a-f]{32}\.proof)\.[0-9a-f-]{36}\.tmp$/.test(name)) await fs.unlink(path.join(dir, name));
      }
    });
  }
  function confirmOrder({ id, buyerJid, now = Date.now() }) {
    return change(state => {
      const o = authorized(state, id, buyerJid);
      if (o.payment !== 'waiting_proof') return o;
      if (!o.proof) fail(o.draftExpiresAt <= now ? 'DRAFT_EXPIRED' : 'PROOF_REQUIRED');
      o.payment = 'review';
      o.confirmedAt = now;
      o.notice = { status: 'queued' };
      return o;
    });
  }
  async function reviewOrder({ id, approverJid: actor, decision, verifiedRef, promptId, now = Date.now() }) {
    if (!approved || actor !== approved) fail('FORBIDDEN');
    if (!['approve', 'reject'].includes(decision)) fail('INVALID_DECISION');
    return change(state => {
      const o = Object.hasOwn(state.orders, id) ? state.orders[id] : null;
      if (!o || o.payment === 'waiting_proof') fail('ORDER_NOT_FOUND');
      const payment = decision === 'approve' ? 'verified' : 'rejected';
      if (o.payment === payment) return { order: o, changed: false };
      if (o.payment !== 'review') fail('ALREADY_DECIDED');
      if (payment === 'verified') {
        if (o.latePayment) fail('MANUAL_LATE_PAYMENT');
        if (promptId !== undefined && o.reviewPrompt !== promptId) fail('STALE_PROMPT');
        const ref = typeof verifiedRef === 'string' ? verifiedRef.trim().toUpperCase() : '';
        if (!/^[A-Z0-9][A-Z0-9._/-]{3,95}$/.test(ref)) fail('INVALID_REFERENCE');
        const refKey = hash(`${o.accountId}\0${ref}`);
        if (state.references[refKey]) fail('REFERENCE_USED');
        state.references[refKey] = o.id;
      }
      o.payment = payment;
      o.reviewedAt = now;
      o.fulfillment = payment === 'verified' ? 'needs_retry' : 'idle';
      return { order: o, changed: true };
    });
  }
  function setTenantPhase(id, phase, reason, now = Date.now()) {
    if (!['starting', 'needs_retry', 'expired', 'revoked'].includes(phase)) fail('INVALID_PHASE');
    return change(state => {
      const o = ORDER_ID.test(id) && state.orders[id];
      if (o?.kind !== 'jadibot' || o.payment !== 'verified') return null;
      if (['revoked', 'expired'].includes(o.fulfillment)) return o;
      const due = o.expiresAt && o.expiresAt <= now;
      if (phase === 'expired' && !due) return o;
      o.fulfillment = phase === 'revoked' ? 'revoked' : due ? 'expired' : phase;
      if (reason) o.serviceReason = reason;
      else delete o.serviceReason;
      return o;
    });
  }
  function bindBuyerPhone(id, buyerIds, phoneJid, now = Date.now()) {
    if (!/^[1-9][0-9]{7,14}@s\.whatsapp\.net$/.test(phoneJid) || !buyerIds.includes(phoneJid)) fail('IDENTITY_REQUIRED');
    return change(state => {
      const o = ORDER_ID.test(id) && state.orders[id];
      if (o?.kind !== 'jadibot' || o.payment !== 'verified' || !sameBuyer(o, buyerIds)) fail('ORDER_NOT_FOUND');
      const known = o.buyerIds.find(jid => jid.endsWith('@s.whatsapp.net'));
      if (known && known !== phoneJid) fail('IDENTITY_REQUIRED');
      if (Object.values(state.orders).some(row => row.id !== id && row.kind === 'jadibot' && overlapsBuyer(row, buyerIds) &&
          (openAt(row, now) || (row.fulfillment === 'active' && row.expiresAt > now)))) fail('IDENTITY_CONFLICT');
      if (!known) o.buyerIds.push(phoneJid);
      return o;
    });
  }
  function markActive({ id, activationKey, activatedAt, expiresAt, now = Date.now() }) {
    return change(state => {
      const o = ORDER_ID.test(id) && state.orders[id];
      if (!o || o.payment !== 'verified' || activationKey !== id) fail('NOT_VERIFIED');
      if (o.fulfillment === 'revoked') fail('REVOKED');
      if (!Number.isSafeInteger(activatedAt) || !Number.isSafeInteger(expiresAt) || expiresAt <= activatedAt) fail('INVALID_TERM');
      if (o.activatedAt !== undefined) {
        if (o.expiresAt <= now) o.fulfillment = 'expired';
        else if (o.kind === 'jadibot' && o.fulfillment !== 'expired') {
          o.fulfillment = 'active';
          delete o.serviceReason;
        }
        return o;
      }
      Object.assign(o, { activatedAt, expiresAt, fulfillment: expiresAt > now ? 'active' : 'expired' });
      if (o.fulfillment === 'active') { delete o.serviceReason; o.slip = { status: 'queued' }; }
      return o;
    });
  }
  function setPrompt(id, field, messageId, chat, { confirm, buyerIds = [chat] } = {}) {
    if (!['proofPrompt', 'reviewPrompt'].includes(field) || typeof messageId !== 'string' || !messageId || messageId.length > 128 || !chat || privateJid(chat) !== chat) fail('INVALID_PROMPT');
    return change(state => {
      const o = ORDER_ID.test(id) && state.orders[id];
      if (o && o.payment === (field === 'proofPrompt' ? 'waiting_proof' : 'review')) {
        if (field === 'proofPrompt') {
          if (!buyerIds.includes(chat) || !sameBuyer(o, buyerIds)) fail('ORDER_NOT_FOUND');
          o.buyerIds = [...new Set([...o.buyerIds, ...buyerIds])];
          // shortcut: keep eight prompts for failed redisplays; extend if older replies need recovery.
          o.proofPrompts = [...(o.proofPrompts || []), { id: messageId, chat, confirm }].slice(-8);
        } else {
          o.reviewPrompt = messageId;
          o.reviewPromptChat = chat;
        }
      }
      return o;
    });
  }
  function claimSend(id, channel, jid, messageId) {
    if (!['notice', 'slip'].includes(channel) || jid !== privateJid(jid)) fail('INVALID_SEND');
    return change(state => {
      const o = ORDER_ID.test(id) && state.orders[id];
      if (!o || o[channel]?.status !== 'queued' ||
          (channel === 'notice' && (o.payment !== 'review' || jid !== approved)) ||
          (channel === 'slip' && (o.fulfillment !== 'active' || o.expiresAt <= Date.now() || jid !== o.buyerJid))) return null;
      o[channel] = { status: 'sending', jid, messageId };
      return o;
    });
  }
  function finishSend(id, channel, messageId) {
    if (!['notice', 'slip'].includes(channel)) fail('INVALID_SEND');
    return change(state => {
      const send = ORDER_ID.test(id) && state.orders[id]?.[channel];
      if (!['sending', 'uncertain'].includes(send?.status)) return null;
      send.status = typeof messageId === 'string' && messageId.length > 0 && messageId.length <= 128 && (!send.messageId || send.messageId === messageId) ? 'relayed' : 'uncertain';
      if (send.status === 'relayed') send.messageId = messageId;
      return send;
    });
  }
  function recoverSends() {
    return change(state => {
      for (const o of Object.values(state.orders)) for (const channel of ['notice', 'slip']) {
        if (o[channel]?.status === 'sending') o[channel].status = 'uncertain';
      }
    });
  }
  function noteDelivery(jid, messageId, now = Date.now()) {
    return change(state => {
      for (const o of Object.values(state.orders)) for (const channel of ['notice', 'slip']) {
        const send = o[channel];
        if (['sending', 'uncertain', 'relayed'].includes(send?.status) && send.jid === jid && send.messageId === messageId) send.deliveredAt ??= now;
      }
    });
  }
  return { list, getOrder, findOpen, createOrder, recordProof, readProof, collectProofs, confirmOrder,
    reviewOrder, markActive, setTenantPhase, bindBuyerPhone, setPrompt, claimSend, finishSend, recoverSends, noteDelivery };
}

module.exports = { createOrders, PACKAGES, ORDER_ID, GROUP_ID, MAX_PROOF, IMAGE_TYPES, privateDir, hash, fail, sameBuyer, proofPromptFor };

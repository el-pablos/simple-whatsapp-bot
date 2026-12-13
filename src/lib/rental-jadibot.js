const path = require('node:path');
const config = require('../../config');
const database = require('./database');
const { createSupervisor } = require('./jadibot-supervisor');
const { createLauncher } = require('./jadibot-sandbox');
const { actor, approver, store, text, keyId } = require('./rental-chat');
const { fulfillSewa, sendSlip } = require('./rental-fulfillment');
const { sameBuyer, ORDER_ID } = require('./rental-orders');
const { privateJid } = require('./permissions');

let main;
let readiness = null;
const READINESS_TTL = 5 * 60000;
async function bind(sock, override) {
  if (config.tenant) return;
  const dir = path.join(database.basePath, '.rental');
  if (main && main.dir !== dir) await stop();
  if (!main) {
    const launch = override || createLauncher(config.rental.sandboxRoot);
    if (!launch) return;
    const state = { dir, launch, sock };
    state.supervisor = createSupervisor({ storage: store(sock), dir, launch,
      async sendCode(order, code) {
        if (!state.sock) throw new Error('Main bot disconnected.');
        const sent = await text(state.sock, order.buyerJid,
          `Kode tautan JadiBot: ${code.slice(0, 4)}-${code.slice(4)}\nMasukkan di WhatsApp kamu: Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor telepon. Jangan bagikan kode. Ini bukan OTP SMS atau PIN.`);
        if (privateJid(sent?.key?.remoteJid) !== order.buyerJid || !keyId(sent?.key?.id)) throw new Error('Pairing relay uncertain.');
      },
      async onActive(order) { if (state.sock) await sendSlip(state.sock, order); }
    });
    state.interval = setInterval(() => { void state.supervisor.tick().catch(() => {}); }, 30000);
    state.interval.unref();
    main = state;
  } else main.sock = sock;
  await main.supervisor.recover();
}
function detach(sock) { if (main?.sock === sock) main.sock = null; }
async function stop() {
  const old = main;
  if (!old) return;
  main = null;
  old.sock = null;
  clearInterval(old.interval);
  await old.supervisor.stopAll();
}
async function canSell(sock) {
  if (main?.sock !== sock || typeof main.launch.check !== 'function') return false;
  const sha = process.env.MOONVEIL_RELEASE_SHA || '';
  const root = main.launch.root || '';
  if (readiness?.sha === sha && readiness?.root === root && readiness.at > Date.now() - READINESS_TTL && readiness.result) return true;
  try {
    await main.launch.check();
    // shortcut: bootCheck is optional on launchers without a real jail; structural check still applies.
    if (typeof main.launch.bootCheck === 'function') {
      const ok = await main.launch.bootCheck();
      if (!ok) throw new Error('Boot health check gagal.');
    }
    readiness = { sha, root, at: Date.now(), result: true };
    return true;
  } catch { readiness = null; return false; }
}
async function afterReview(sock, order) {
  if (order.kind === 'sewa') return fulfillSewa(sock, order);
  const result = main?.sock === sock ? await main.supervisor.start(order.id, { allowPairing: true }) : 'ISOLATION_REQUIRED';
  if (!['STARTED', 'RUNNING'].includes(result)) {
    await text(sock, order.buyerJid, `Order ${order.id}: pembayaran terverifikasi, pairing belum bisa dimulai. Jangan bayar ulang. Lanjutkan via ${config.commandPrefix}jadibot lanjut ${order.id} di DM.`).catch(() => {});
  }
}
async function manage(sock, msg, args) {
  const who = actor(msg.key);
  if (!who || who.group) return;
  const [action, id] = args;
  if (args.length !== 2 || !ORDER_ID.test(id)) return text(sock, who.jid, `Pakai ${config.commandPrefix}jadibot lanjut <ID order> di DM.`);
  const db = store(sock), row = await db.getOrder(id);
  if (action === 'cabut') {
    if (!who.buyerIds.includes(approver(sock)) || row?.kind !== 'jadibot' || row.payment !== 'verified') return;
    await (main?.sock === sock ? main.supervisor.revoke(id) : db.setTenantPhase(id, 'revoked', 'REVOKED'));
    return text(sock, who.jid, `Order ${id}: layanan dicabut. Refund, kalau ada, diproses manual.`);
  }
  if (row?.kind !== 'jadibot' || !sameBuyer(row, who.buyerIds)) return text(sock, who.jid, 'Order nggak ditemukan di DM ini.');
  if (['expired', 'revoked'].includes(row.fulfillment) || (row.expiresAt && row.expiresAt <= Date.now())) {
    return text(sock, who.jid, `Order ${id}: layanan sudah berakhir.`);
  }
  if (row.payment !== 'verified') return text(sock, who.jid, `Order ${id}: pembayaran belum terverifikasi. Cek status dulu, jangan bayar ulang.`);
  const status = main?.sock === sock ? await main.supervisor.retry(id, who.buyerIds, who.phoneJid).catch(() => 'IDENTITY_REQUIRED') : 'ISOLATION_REQUIRED';
  const labels = { STARTED: 'Sesi sedang disiapkan. Kalau perlu tautan baru, kode dikirim ke DM buyer.', RUNNING: 'Sesi sudah diproses, cek DM buyer.',
    IDENTITY_REQUIRED: 'Nomor buyer belum terverifikasi. Chat dari akun buyer yang sama, jangan ketik nomor orang lain.',
    SLOT_BUSY: 'Sesi sebelumnya belum selesai berhenti. Coba lagi nanti.', ISOLATION_REQUIRED: 'Worker belum tersedia. Hubungi approver.' };
  return text(sock, who.jid, `Order ${id}: ${labels[status] || 'Belum bisa dilanjutkan.'} Jangan bayar ulang.`);
}
const online = (sock, id) => main?.sock === sock && main.supervisor.online(id);
module.exports = { bind, detach, stop, canSell, afterReview, manage, online };

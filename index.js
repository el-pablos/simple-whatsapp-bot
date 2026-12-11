const {
  makeWASocket,
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');
const chalk = require('chalk');
const axios = require('axios');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');

const config = require('./config');
const { addPoint, withRewardEvent } = require('./src/commands/main/points');
const welcomeCmd = require('./src/commands/main/welcome');
const autoresponderStore = require('./src/lib/autoresponder');
const database = require('./src/lib/database');
const apiManager = require('./src/lib/api-manager');
const cache = require('./src/lib/cache');
const performanceMonitor = require('./src/lib/performance-monitor');
const connectionHealth = require('./src/lib/connection-health');
const { getMessageText } = require('./src/lib/message');
const { getSender, mentionJid } = require('./src/lib/permissions');
const { getDateParts } = require('./src/lib/time');
const aliases = require('./src/lib/command-aliases');
const sambungKata = require('./src/lib/sambung-kata');
const gameAnswers = require('./src/lib/game-answers');
const groupActivity = require('./src/lib/group-activity');
const sewa = require('./src/lib/sewa');
const { hasLinkedSession, pairingOptions, createPairingHandler } = require('./src/lib/pairing');
const { createLimiter, createChatQueue } = require('./src/lib/concurrency');

const ownerAlerts = require('./src/lib/owner-alerts').createOwnerAlerts();

const maxConcurrent = Number(process.env.MAX_CONCURRENT_MESSAGES ?? 4);
const enqueueMessage = createChatQueue(createLimiter(maxConcurrent));

ffmpeg.setFfmpegPath(ffmpegPath);

const CommandLoader = require('./src/lib/command-loader');
const commandsDir = path.join(__dirname, 'src/commands/main');
const commandLoader = new CommandLoader(commandsDir);

const backgroundIntervals = [];
let reconnectTimer = null;
let shuttingDown = false;

// ponytail: auto-clear corrupt sender-key on repeated group decrypt failures.
// Upgrade: move to Baileys native signal-store eviction when available.
const decryptFailures = new Map();
const DECRYPT_FAIL_THRESHOLD = 3;
const DECRYPT_FAIL_WINDOW_MS = 30000;

function clearCorruptSenderKeys(groupJid) {
  const sessionDir = path.join(__dirname, config.sessionName);
  try {
    const files = fs.readdirSync(sessionDir).filter(f =>
      f.startsWith(`sender-key-${groupJid}`) || f.startsWith(`sender-key-memory-${groupJid}`)
    );
    for (const f of files) {
      const fp = path.join(sessionDir, f);
      const bak = path.join(sessionDir, 'sender-key-backup');
      try { fs.mkdirSync(bak, { recursive: true }); fs.copyFileSync(fp, path.join(bak, f)); } catch {}
      fs.unlinkSync(fp);
    }
    console.log(`Sender-key: cleared ${files.length} corrupt file(s) for ${groupJid}`);
    return files.length;
  } catch (e) {
    console.error('Sender-key: clear error:', e.message);
    return 0;
  }
}

function trackDecryptFailure(groupJid) {
  if (!groupJid || !groupJid.endsWith('@g.us')) return;
  const now = Date.now();
  const timestamps = (decryptFailures.get(groupJid) || []).filter(t => now - t < DECRYPT_FAIL_WINDOW_MS);
  timestamps.push(now);
  decryptFailures.set(groupJid, timestamps);
  if (timestamps.length >= DECRYPT_FAIL_THRESHOLD) {
    console.warn(`Sender-key: ${timestamps.length} decrypt failures in ${DECRYPT_FAIL_WINDOW_MS / 1000}s for ${groupJid}, auto-clearing`);
    clearCorruptSenderKeys(groupJid);
    decryptFailures.delete(groupJid);
  }
}

// Scan error log for decrypt failures — Baileys logs them but doesn't emit events.
function startDecryptMonitor(sock) {
  const errorLog = path.join(__dirname, 'logs', 'pm2-error.log');
  let lastSize = 0;
  const interval = setInterval(() => {
    try {
      const stat = fs.statSync(errorLog);
      if (stat.size <= lastSize) { lastSize = stat.size; return; }
      const fd = fs.openSync(errorLog, 'r');
      const buf = Buffer.alloc(stat.size - lastSize);
      fs.readSync(fd, buf, 0, buf.length, lastSize);
      fs.closeSync(fd);
      lastSize = stat.size;
      const lines = buf.toString('utf8').split('\n');
      for (const line of lines) {
        if (!line.includes('failed to decrypt message')) continue;
        const m = line.match(/"remoteJid"\s*:\s*"(12036\d+@g\.us)"/);
        if (m) trackDecryptFailure(m[1]);
      }
    } catch {}
  }, 60000);
  return interval;
}

async function pollBackground(sock) {
  let alertsRunning = false;
  const priceAlertInterval = setInterval(async () => {
    if (alertsRunning) return;
    alertsRunning = true;
    try {
      const db = await database.load('alerts');
      const alertsToCheck = [];
      for (const user of Object.keys(db)) {
        for (const alert of db[user] || []) {
          if (alert?.symbol && Number.isFinite(Number(alert.price))) {
            alertsToCheck.push({ user, alert });
          }
        }
      }
      if (alertsToCheck.length === 0) return;

      const symbols = [...new Set(alertsToCheck.map(item => item.alert.symbol))].join(',');
      const coins = await apiManager.getCoinPrice(symbols);
      const priceMap = new Map();
      (Array.isArray(coins) ? coins : []).forEach(coin => {
        priceMap.set(String(coin.symbol || '').toLowerCase(), coin);
      });

      let changed = false;
      const fired = [];
      for (const { user, alert } of alertsToCheck) {
        const coin = priceMap.get(String(alert.symbol).toLowerCase());
        if (!coin) continue;

        const current = Number(coin.current_price);
        const target = Number(alert.price);
        const triggered = alert.direction === 'below' ? current <= target : current >= target;
        if (!triggered) continue;

        try {
          await sock.sendMessage(user, {
            text: `🚨 ${coin.name} (${String(coin.symbol).toUpperCase()}) is $${current} (${alert.direction || 'above'} alert: $${target})`
          });
          fired.push({ user, alert });
          changed = true;
        } catch (error) {
          console.error(`Error sending price alert to ${user}:`, error.message);
        }
      }

      if (changed) {
        // Muat ulang sebelum ngesave, takut user nambah alert baru pas kita lagi kirim pesan.
        // Kalau pakai db lama, alert yang baru ditambahkan bakal ketimpa.
        const fresh = await database.load('alerts');
        for (const { user, alert } of fired) {
          fresh[user] = (fresh[user] || []).filter(item =>
            !(item.symbol === alert.symbol && item.price === alert.price && item.direction === alert.direction));
          if (fresh[user].length === 0) delete fresh[user];
        }
        database.save('alerts', fresh);
      }
    } catch (error) {
      console.error('Error in price alerts polling:', error.message);
    } finally {
      alertsRunning = false;
    }
  }, config.polling.priceAlerts);
  backgroundIntervals.push(priceAlertInterval);

  const runScheduledMessages = async () => {
    try {
      const db = await database.load('schedules');
      const now = getDateParts(new Date(), config.timezone);
      const sentIds = [];

      for (const jid of Object.keys(db)) {
        for (const schedule of db[jid] || []) {
          if (schedule.time !== now.hhmm || schedule.lastSent === now.date) continue;
          try {
            await sock.sendMessage(jid, { text: `[Scheduled] ${schedule.message}` });
            sentIds.push({ jid, id: schedule.id });
          } catch (error) {
            console.error(`Error sending scheduled message to ${jid}:`, error.message);
          }
        }
      }

      if (sentIds.length) {
        // Muat ulang biar jadwal yang baru ditambahkan user pas kita kirim gak ketimpa.
        const fresh = await database.load('schedules');
        for (const { jid, id } of sentIds) {
          const list = fresh[jid] || [];
          const item = id ? list.find(schedule => schedule.id === id) : null;
          if (item) item.lastSent = now.date;
        }
        database.save('schedules', fresh);
      }
    } catch (error) {
      console.error('Error in scheduled messages polling:', error.message);
    }
  };

  // Check twice per minute so a 60-second interval cannot skip a scheduled
  // minute due to startup offset/drift. `lastSent` prevents duplicates.
  const scheduleInterval = setInterval(runScheduledMessages, Math.min(config.polling.scheduledMessages, 30000));
  backgroundIntervals.push(scheduleInterval);
  await runScheduledMessages();

  const runBirthdayReminders = async () => {
    try {
      const db = await database.load('birthdays');
      const now = getDateParts(new Date(), config.timezone);
      const deliveredUsers = [];

      for (const [rawUser, rawEntry] of Object.entries(db)) {
        const user = rawUser;
        const entry = typeof rawEntry === 'string'
          ? { date: rawEntry, groups: [], lastSent: null }
          : rawEntry;

        if (!entry || entry.date !== now.mmdd || entry.lastSent === now.date) continue;

        const groups = Array.isArray(entry.groups) ? entry.groups : [];
        let delivered = false;

        if (groups.length === 0) {
          try {
            await sock.sendMessage(user, {
              text: `🎂 Selamat ulang tahun, ${mentionJid(user).replace('@', '')}!`
            });
            delivered = true;
          } catch (error) {
            console.error(`Error sending birthday DM to ${user}:`, error.message);
          }
        } else {
          for (const group of groups) {
            try {
              await sock.sendMessage(group, {
                text: `🎂 Selamat ulang tahun ${mentionJid(user)}!`,
                mentions: [user]
              });
              delivered = true;
            } catch (error) {
              console.error(`Error sending birthday message to ${group}:`, error.message);
            }
          }
        }

        if (delivered) deliveredUsers.push(rawUser);
      }

      if (deliveredUsers.length) {
        // Muat ulang biar data ulang tahun yang diedit user pas kita kirim gak ketimpa.
        const fresh = await database.load('birthdays');
        for (const rawUser of deliveredUsers) {
          const current = fresh[rawUser];
          if (current && typeof current === 'object') {
            current.lastSent = now.date;
          } else if (typeof current === 'string') {
            fresh[rawUser] = { date: current, groups: [], lastSent: now.date };
          }
        }
        database.save('birthdays', fresh);
      }
    } catch (error) {
      console.error('Error in birthday reminders polling:', error.message);
    }
  };

  const birthdayInterval = setInterval(runBirthdayReminders, Math.min(config.polling.birthdayReminders, 30000));
  backgroundIntervals.push(birthdayInterval);
  await runBirthdayReminders();
}

function clearBackgroundIntervals() {
  backgroundIntervals.forEach(interval => clearInterval(interval));
  backgroundIntervals.length = 0;
}

async function sendImageFromBase64(sock, jid, base64Data, quotedMsg) {
  const imageBuffer = Buffer.from(base64Data, 'base64');
  await sock.sendMessage(jid, { image: imageBuffer }, { quoted: quotedMsg });
}

async function sendVideoFromBase64(sock, jid, base64Data, quotedMsg) {
  const videoBuffer = Buffer.from(base64Data, 'base64');
  await sock.sendMessage(jid, { video: videoBuffer }, { quoted: quotedMsg });
}

async function sendAudioFromBase64(sock, jid, base64Data, quotedMsg) {
  const audioBuffer = Buffer.from(base64Data, 'base64');
  await sock.sendMessage(jid, { audio: audioBuffer }, { quoted: quotedMsg });
}

async function sendStickerFromBase64(sock, jid, base64Data, quotedMsg) {
  const stickerBuffer = Buffer.from(base64Data, 'base64');
  await sock.sendMessage(jid, { sticker: stickerBuffer }, { quoted: quotedMsg });
}

async function sendStickerFromUrl(sock, jid, url, quotedMsg) {
  let tempInput = null;
  let tempOutput = null;

  try {
    const response = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 30000,
      maxContentLength: 25 * 1024 * 1024
    });
    const buffer = Buffer.from(response.data);

    const tempDir = path.join(__dirname, 'temp');
    await fs.promises.mkdir(tempDir, { recursive: true });
    const unique = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    tempInput = path.join(tempDir, `autoresponder_${unique}.jpg`);
    tempOutput = path.join(tempDir, `autoresponder_${unique}.webp`);
    await fs.promises.writeFile(tempInput, buffer);

    await new Promise((resolve, reject) => {
      ffmpeg(tempInput)
        .outputOptions([
          '-vcodec', 'libwebp',
          '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,fps=15',
          '-lossless', '1',
          '-compression_level', '6',
          '-q:v', '50',
          '-loop', '0',
          '-preset', 'default',
          '-an',
          '-vsync', '0'
        ])
        .toFormat('webp')
        .save(tempOutput)
        .on('end', resolve)
        .on('error', reject);
    });

    const stickerBuffer = await fs.promises.readFile(tempOutput);
    await sock.sendMessage(jid, { sticker: stickerBuffer }, { quoted: quotedMsg });
  } catch (error) {
    console.error('Error creating sticker from URL:', error.message);
    await sock.sendMessage(jid, { text: '❌ Failed to create sticker from URL.' }, { quoted: quotedMsg });
  } finally {
    for (const file of [tempInput, tempOutput]) {
      if (file) await fs.promises.rm(file, { force: true }).catch(() => {});
    }
  }
}

async function sendTriggerResponse(sock, msg, response) {
  const jid = msg.key.remoteJid;

  if (response.startsWith('MEDIA_FILE:')) {
    const media = await autoresponderStore.readMedia(response);
    if (!media) {
      return sock.sendMessage(jid, { text: '❌ Trigger media file is missing. Please re-add the trigger.' }, { quoted: msg });
    }
    if (media.mime === 'image/webp') {
      return sock.sendMessage(jid, { sticker: media.buffer }, { quoted: msg });
    }
    if (media.mime.startsWith('image/')) {
      return sock.sendMessage(jid, { image: media.buffer }, { quoted: msg });
    }
    if (media.mime.startsWith('video/')) {
      return sock.sendMessage(jid, { video: media.buffer, mimetype: media.mime }, { quoted: msg });
    }
    if (media.mime.startsWith('audio/')) {
      return sock.sendMessage(jid, { audio: media.buffer, mimetype: media.mime }, { quoted: msg });
    }
    return sock.sendMessage(jid, { document: media.buffer, mimetype: media.mime, fileName: media.name }, { quoted: msg });
  }

  if (response.startsWith('STICKER:')) {
    return sendStickerFromUrl(sock, jid, response.substring(8).trim(), msg);
  }
  if (response.startsWith('STICKER_BASE64:')) {
    return sendStickerFromBase64(sock, jid, response.substring(15), msg);
  }
  if (response.startsWith('IMAGE_BASE64:')) {
    return sendImageFromBase64(sock, jid, response.substring(13), msg);
  }
  if (response.startsWith('VIDEO_BASE64:')) {
    return sendVideoFromBase64(sock, jid, response.substring(13), msg);
  }
  if (response.startsWith('AUDIO_BASE64:')) {
    return sendAudioFromBase64(sock, jid, response.substring(13), msg);
  }
  if (response.startsWith('FORWARD:')) {
    const forwardData = JSON.parse(response.substring(8));
    return sock.sendMessage(jid, forwardData.message, { quoted: msg });
  }
  if (response.startsWith('STICKER_REF:')) {
    return sock.sendMessage(jid, { text: '❌ This sticker trigger is no longer supported. Please re-add it.' }, { quoted: msg });
  }

  return sock.sendMessage(jid, { text: response }, { quoted: msg });
}

async function handleMessage(sock, msg, type) {
  if (!msg?.message || msg.key?.fromMe) return;

  const jid = msg.key?.remoteJid;
  if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return;

  const startTime = Date.now();

  try {
    performanceMonitor.recordMessage();
    connectionHealth.messageReceived();

    const body = getMessageText(msg.message);
    const sender = getSender(msg) || jid;
    const isCommand = body.startsWith(config.commandPrefix);

    if (!isCommand && jid.endsWith('@g.us')) {
      await groupActivity.record(msg, type).catch(error => {
        console.error('Gagal mencatat aktivitas grup:', error.code || error.name);
      });
    }

    // Passive points are only awarded for normal chat messages, not commands.
    if (!isCommand) {
      // Poin chat pasif tetap dicatat, tapi TIDAK memberi EXP RPG (anti-farming).
      await addPoint(jid, sender, 1, { exp: false });
    }

    if (!isCommand && jid.endsWith('@g.us') && body.trim()) {
      const game = sambungKata.answer(jid, sender, body);
      if (!game.consumed) {
        const reply = await gameAnswers.handle(jid, sender, body);
        if (reply) {
          const mentions = (reply.text.match(/@\d+/g) || []).map(name => name.slice(1) + '@s.whatsapp.net');
          await sock.sendMessage(jid, { text: reply.text, mentions }, { quoted: msg });
          return;
        }
      }
      if (game.consumed) {
        if (game.ok) {
          await sock.sendMessage(jid, {
            text: `✅ @${sender.split('@')[0]} → *${game.word.toUpperCase()}*\nLanjut huruf *${game.next.toUpperCase()}*, giliran @${game.nextPlayer.split('@')[0]}`,
            mentions: [sender, game.nextPlayer]
          }, { quoted: msg });
        } else {
          await sock.sendMessage(jid, { text: game.message }, { quoted: msg });
        }
        return;
      }
    }

    if (!isCommand && body.trim()) {
      const triggers = await autoresponderStore.getTriggers(jid);
      const normalizedBody = body.toLowerCase();
      for (const [trigger, response] of Object.entries(triggers)) {
        if (!trigger || !normalizedBody.includes(trigger.toLowerCase())) continue;
        try {
          await sendTriggerResponse(sock, msg, response);
        } catch (error) {
          console.error('Error sending autoresponder:', error.message);
          await sock.sendMessage(jid, { text: '❌ Failed to send auto-reply.' }, { quoted: msg }).catch(() => {});
        }
        break;
      }
    }

    if (!isCommand) return;

    // Cek sewa: kalau grup expired, tolak semua command kecuali .sewa dan .owner
    if (jid.endsWith('@g.us')) {
      const entry = await sewa.get(jid);
      if (entry && !sewa.isActive(entry) && !['sewa', 'owner', 'help', 'menu'].includes(String(body.slice(config.commandPrefix.length).trim().split(/\s+/)[0] || '').toLowerCase())) {
        return sock.sendMessage(jid, { text: '⏳ Masa sewa bot di grup ini udah habis. Ketik *.sewa* buat lihat paket, atau hubungi owner.' }, { quoted: msg });
      }
    }

    const args = body.slice(config.commandPrefix.length).trim().split(/\s+/).filter(Boolean);
    const command = aliases.resolve(args.shift());
    if (!command || !commandLoader.hasCommand(command)) return;

    console.log('COMMAND TRIGGERED:', command);
    let failed = false;
    const onFailure = () => {
      if (failed) return;
      failed = true;
      performanceMonitor.recordError(`command:${command}`);
      void ownerAlerts.report('command', command, sock);
    };
    try {
      const cmd = await commandLoader.getCommand(command);
      if (!cmd) {
        onFailure();
        return await sock.sendMessage(jid, { text: '❌ Failed to load command.' });
      }
      await cmd.execute(sock, msg, args, onFailure);
      if (!failed) performanceMonitor.recordCommand(command, startTime);
    } catch {
      onFailure();
      await sock.sendMessage(jid, { text: '❌ Perintah gagal. Coba lagi nanti.' }).catch(() => {});
    }
  } catch (error) {
    performanceMonitor.recordError('message_processing');
  }
}

async function startBot({ auth = useMultiFileAuthState, socket = makeWASocket, versionFor = fetchLatestBaileysVersion } = {}) {
  const { state, saveCreds } = await auth(config.sessionName);
  let options;
  try {
    options = pairingOptions({
      creds: state.creds,
      mode: process.env.PAIRING_MODE,
      phone: process.env.PAIRING_PHONE,
      isTTY: process.stdout.isTTY
    });
  } catch (error) {
    console.error(error.message);
    await shutdown(0);
    return;
  }

  let version;
  try {
    ({ version } = await versionFor());
  } catch (error) {
    console.warn('Could not fetch latest Baileys version:', error.message);
  }

  const sock = socket({
    ...(version ? { version } : {}),
    auth: state,
    // WhatsApp validates the companion OS for phone linking, not the bot's display name.
    browser: options?.mode === 'code' ? ['Windows', 'Chrome', '131.0.0'] : [config.botName, 'Chrome', '120.0.0.0'],
    syncFullHistory: false,
    markOnlineOnConnect: false,
    getMessage: async key => require('./src/lib/sound-sticker').getSoundSticker(key)
  });

  // Requesting a code sets a provisional `me.id` before the phone accepts it.
  // Save only linked credentials; omit the temporary code from persisted data.
  let savingCreds = Promise.resolve();
  sock.ev.on('creds.update', () => {
    if (!hasLinkedSession(state.creds)) return;
    delete state.creds.pairingCode;
    savingCreds = saveCreds().catch(error => console.error('Gagal simpan sesi:', error.code || 'unknown'));
  });

  const handlePairing = createPairingHandler({
    options,
    requestCode: phone => sock.requestPairingCode(phone),
    showCode: code => {
      console.log(`Kode pairing: ${code.slice(0, 4)}-${code.slice(4)}`);
      console.log('WhatsApp di HP > Perangkat tertaut > Tautkan perangkat > Tautkan dengan nomor telepon.');
      console.log('Masukkan kode di WhatsApp, bukan di chat.');
    },
    showQr: qr => qrcode.generate(qr, { small: true })
  });

  sock.ev.on('connection.update', async update => {
    const { connection, lastDisconnect } = update;
    const pairing = handlePairing(update).catch(error => {
      console.error(`Pairing gagal (${error.output?.statusCode || 'unknown'}). Jalankan npm start lagi atau pilih PAIRING_MODE=qr.`);
      return shutdown(0);
    });
    if (!connection) return pairing;

    if (connection === 'close') {
      ownerAlerts.close(sock);
      const reason = lastDisconnect?.error?.message || 'unknown';
      connectionHealth.connectionClosed(reason);
      clearBackgroundIntervals();
      connectionHealth.stopMonitoring();

      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (options && !hasLinkedSession(state.creds)) {
        console.error(`Sesi belum tertaut (disconnect ${statusCode || 'unknown'}). Jalankan npm start lagi untuk kode atau QR baru.`);
        await shutdown(0);
        return;
      }
      await savingCreds; // Baileys may close with 515 immediately after successful pairing.
      if (shuttingDown) return;
      const loggedOut = statusCode === DisconnectReason.loggedOut;
      if (loggedOut) {
        console.log(chalk.red('Logged out. Not reconnecting.'));
        // Keluar kode 0 = pm2 berhenti (stop_exit_codes), karena sesi udah mati
        // dan harus pairing ulang manual. Kalau di-restart, dia bakal logout terus.
        await shutdown(0);
        return;
      }

      if (!connectionHealth.shouldReconnect()) {
        console.log(chalk.red('Max reconnect attempts reached.'));
        // Keluar kode 1 = pm2 restart proses, biar dicoba lagi dari state bersih.
        await shutdown(1);
        return;
      }

      const delay = connectionHealth.getReconnectDelay();
      console.log(chalk.yellow(`Reconnecting in ${delay}ms...`));
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        startBot({ auth, socket, versionFor }).catch(error => console.error('Reconnect failed:', error.message));
      }, delay);
      return;
    }

    if (connection === 'open') {
      await savingCreds;
      if (shuttingDown) return;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      ownerAlerts.open(sock);
      connectionHealth.connectionOpened();
      console.log(chalk.green(`${config.botName} is ready!`));

      await commandLoader.initialize();
      await commandLoader.preloadCommands(['help', 'menu', 'ping', 'points', 'coin']);
      await database.preload();

      performanceMonitor.start();
      connectionHealth.startMonitoring(sock);

      clearBackgroundIntervals();
      await pollBackground(sock);

      // ponytail: force group resync biar sender-key fresh setelah restart.
      try {
        await sock.groupFetchAllParticipating?.();
        console.log('Group sync: all participating groups refreshed');
      } catch (e) {
        console.warn('Group sync failed:', e.message);
      }

      // ponytail: auto-heal sender-key corruption via decrypt failure monitoring.
      const decryptInterval = startDecryptMonitor(sock);
      backgroundIntervals.push(decryptInterval);

      // Cek sewa expired saat startup, leave grup yang udah lewat masa aktif.
      try {
        const expired = await sewa.expired();
        for (const item of expired) {
          console.log(`Sewa expired: ${item.jid}, bot leaving...`);
          await sock.sendMessage(item.jid, { text: '⏳ Masa sewa grup ini udah habis. Bot akan keluar. Sewa lagi di .sewa ya!' }).catch(() => {});
          await sock.groupLeave(item.jid).catch(() => {});
          await sewa.remove(item.jid);
        }
        const soon = await sewa.expiringSoon();
        for (const item of soon) {
          const days = sewa.daysLeft(item);
          await sock.sendMessage(item.jid, { text: `⚠️ Sewa grup ini sisa ${days} hari. Perpanjang di .sewa ya!` }).catch(() => {});
        }
      } catch (e) { console.error('Sewa check error:', e.message); }
    }
  });

  sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
    if (!['add', 'remove'].includes(action)) return;

    const messageTemplate = action === 'add'
      ? await welcomeCmd.getWelcome(id)
      : await welcomeCmd.getGoodbye(id);
    if (!messageTemplate) return;

    // Ambil nama grup sekali di awal biar @group nunjukin nama, bukan angka jid mentah.
    let groupName = id.split('@')[0];
    try {
      const metadata = await sock.groupMetadata(id);
      if (metadata?.subject) groupName = metadata.subject;
    } catch {
      // Kalau metadata gagal, fallback ke angka jid.
    }

    for (const user of participants || []) {
      try {
        const text = messageTemplate
          .replace(/@user/g, mentionJid(user))
          .replace(/@group/g, groupName);
        await sock.sendMessage(id, { text, mentions: [user] });
      } catch (error) {
        console.error(`Error sending ${action} message to ${user}:`, error.message);
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    // "append" contains history/backlog; only "notify" is a new message.
    if (type && type !== 'notify') return;
    await Promise.all((messages || []).map(message =>
      enqueueMessage(message?.key?.remoteJid || 'unknown', () =>
        withRewardEvent(message, () => handleMessage(sock, message, type))
      ).catch(error => {
        performanceMonitor.recordError('message_processing');
      })
    ));
  });

  return sock;
}

async function stopBackground() {
  ownerAlerts.close();
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  clearBackgroundIntervals();
  performanceMonitor.stop();
  connectionHealth.stopMonitoring();
  await commandLoader.shutdown();
}

async function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log(chalk.yellow('\nShutting down bot...'));
  await stopBackground();

  await database.flush();
  await cache.shutdown();
  apiManager.shutdown();

  console.log(chalk.blue('Shutdown complete'));
  process.exit(exitCode);
}

function installProcessErrorHandlers(process, report, stop) {
  process.on('unhandledRejection', () => {
    console.error('Unhandled rejection');
    void report('rejection');
  });
  process.on('uncaughtException', async () => {
    console.error('Uncaught exception');
    try { await report('fatal'); }
    finally { await stop(1).catch(() => process.exit(1)); }
  });
}

if (require.main === module) {
  installProcessErrorHandlers(process, ownerAlerts.report, shutdown);
  process.once('SIGINT', () => shutdown());
  process.once('SIGTERM', () => shutdown());
  startBot().catch(error => {
    console.error(chalk.red('Failed to start bot.'));
    void ownerAlerts.report('fatal');
    process.exitCode = 1;
  });
}

module.exports = { startBot, stopBackground, installProcessErrorHandlers };

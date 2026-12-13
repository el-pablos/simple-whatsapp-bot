const tenant = process.env.MOONVEIL_TENANT === '1';
if (!tenant) require('dotenv').config();

function envList(name) {
  return String(process.env[name] || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);
}

const ownerNumber = String(process.env.OWNER_NUMBER || '').trim().replace(/^\+/, '');

module.exports = {
  tenant,
  botName: process.env.BOT_NAME || 'Moonveil',
  ownerName: process.env.OWNER_NAME || 'Moonveil',
  // Human owner's number. The bot account is also treated as an owner fallback.
  ownerNumber: /^[1-9]\d{0,14}$/.test(ownerNumber) ? ownerNumber : '',
  ownerErrorAlerts: process.env.OWNER_ERROR_ALERTS !== 'false',
  ownerJids: envList('OWNER_JIDS'),
  ownerGithub: process.env.OWNER_GITHUB || 'el-pablos',
  commandPrefix: process.env.COMMAND_PREFIX || '.',
  sessionName: process.env.SESSION_NAME || 'session',
  sewaAutoLeave: !tenant && process.env.SEWA_AUTO_LEAVE === 'true',
  sewaBillingOwnerJid: tenant ? '' : (process.env.SEWA_BILLING_OWNER_JID || '').trim(),
  sewaInvoiceAdmins: tenant ? [] : envList('SEWA_INVOICE_ADMINS'),
  timezone: process.env.TIMEZONE || 'Asia/Jakarta',
  rental: {
    sewa: process.env.SEWA_CHECKOUT === 'true',
    jadibot: process.env.JADIBOT_CHECKOUT === 'true',
    approverJid: process.env.RENTAL_APPROVER_JID || '',
    capacity: Number(process.env.JADIBOT_CAPACITY || 0),
    sandboxRoot: process.env.JADIBOT_SANDBOX_ROOT || '',
    accounts: [
      { id: 'gopay', label: 'GoPay', number: process.env.RENTAL_GOPAY || '', holder: process.env.RENTAL_ACCOUNT_HOLDER || '' },
      { id: 'bca', label: 'BCA', number: process.env.RENTAL_BCA || '', holder: process.env.RENTAL_ACCOUNT_HOLDER || '' }
    ]
  },

  // Runtime JSON files. These are created automatically and must never be committed.
  databaseFiles: {
    alerts: 'alerts.json',
    schedules: 'schedules.json',
    birthdays: 'birthdays.json',
    points: 'points.json',
    messageCounts: 'message-counts.json',
    autoresponder: 'autoresponder.json',
    welcome: 'welcome.json',
    polls: 'polls.json',
    portfolio: 'portfolio.json',
    warnings: 'warnings.json',
    sewa: 'sewa.json',
    notes: 'notes.json',
    rpgUser: 'rpg-user.json',
    rpgGuilds: 'rpg-guilds.json'
  },

  // Background polling intervals (in milliseconds)
  polling: {
    priceAlerts: 60 * 1000, // 1 minute
    scheduledMessages: 60 * 1000, // 1 minute
    birthdayReminders: 60 * 1000 // 1 minute
  },

  // Game settings
  games: {
    tictactoe: {
      turnTimeout: 60 * 1000, // 60 seconds per turn
      pointsForWin: 5
    },
    quiz: {
      timeout: 30 * 1000, // 30 seconds
      pointsForCorrect: 3
    },
    tebakangka: {
      timeout: 30 * 1000, // 30 seconds
      pointsForCorrect: 2
    },
    tebakkata: {
      timeout: 60 * 1000, // 60 seconds
      pointsForCorrect: 3
    }
  },

  // API settings
  api: {
    coingecko: {
      baseUrl: 'https://api.coingecko.com/api/v3',
      timeout: 10000 // 10 seconds
    },
    imageDownload: {
      timeout: 30000 // 30 seconds
    }
  },

  // Input validation limits
  validation: {
    maxMessageLength: 1000,
    maxGreetingLength: 4000,
    maxTriggerLength: 100,
    maxResponseLength: 1000,
    maxSymbolLength: 10,
    minPrice: 0.01
  },

  // File processing
  fileProcessing: {
    maxFileSize: 100 * 1024 * 1024, // 100MB (WhatsApp limit)
    supportedImageFormats: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
    supportedVideoFormats: ['mp4', 'avi', 'mov', 'mkv']
  }
};

const database = require('../../lib/database');
const config = require('../../../config');
const { getMessageText } = require('../../lib/message');
const { isGroup, isOwnerOrGroupAdmin } = require('../../lib/permissions');

async function setWelcome(chatId, message) {
  const db = await database.load('welcome');
  db[chatId] = db[chatId] || {};
  db[chatId].welcome = message;
  database.save('welcome', db);
}

async function setGoodbye(chatId, message) {
  const db = await database.load('welcome');
  db[chatId] = db[chatId] || {};
  db[chatId].goodbye = message;
  database.save('welcome', db);
}

async function getWelcome(chatId) {
  const db = await database.load('welcome');
  return db[chatId]?.welcome || null;
}

async function getGoodbye(chatId) {
  const db = await database.load('welcome');
  return db[chatId]?.goodbye || null;
}

module.exports = {
  name: 'welcome',
  description: 'Show or set welcome/goodbye messages (group admin only)',
  usage: '.welcome [goodbye] [reset] | .setwelcome <message> | .setgoodbye <message>',
  getWelcome,
  getGoodbye,
  setWelcome,
  setGoodbye,
  async execute(sock, msg, args) {
    const chatId = msg.key.remoteJid;
    try {
      if (!isGroup(chatId)) {
        return sock.sendMessage(chatId, { text: 'Command ini cuma bisa di grup.' }, { quoted: msg });
      }

      const cmd = args[0]?.toLowerCase();
      const resetWelcome = cmd === 'reset' && args.length === 1;
      const resetGoodbye = cmd === 'goodbye' && args[1]?.toLowerCase() === 'reset' && args.length === 2;
      const isSetCommand = ['setwelcome', 'setgoodbye'].includes(cmd);
      if (isSetCommand || resetWelcome || resetGoodbye) {
        if (!(await isOwnerOrGroupAdmin(sock, msg, chatId))) {
          return sock.sendMessage(chatId, { text: 'Only admins can use this command.' }, { quoted: msg });
        }

        if (resetWelcome || resetGoodbye) {
          if (resetWelcome) await setWelcome(chatId, null);
          else await setGoodbye(chatId, null);
          return sock.sendMessage(chatId, { text: `${resetWelcome ? 'Welcome' : 'Goodbye'} dinonaktifkan di grup ini.` }, { quoted: msg });
        }

        const raw = getMessageText(msg.message).slice(config.commandPrefix.length).trimStart();
        const afterCommand = raw.replace(/^\S+/, '');
        const payload = /^welcome(?:\s|$)/i.test(raw)
          ? afterCommand.trimStart().replace(/^\S+/, '')
          : afterCommand;
        // Consume the command separator, not indentation on the template lines.
        const message = payload.replace(/^[^\S\r\n]*(?:\r\n|\r|\n)|^[^\S\r\n]+/, '');
        if (!message.trim()) {
          return sock.sendMessage(chatId, { text: `Usage: .${cmd} <message>` }, { quoted: msg });
        }
        if (message.length > config.validation.maxGreetingLength) {
          return sock.sendMessage(chatId, {
            text: `Message too long. Maximum ${config.validation.maxGreetingLength} characters.`
          }, { quoted: msg });
        }

        if (cmd === 'setwelcome') {
          await setWelcome(chatId, message);
          return sock.sendMessage(chatId, { text: 'Welcome message set.' }, { quoted: msg });
        }
        await setGoodbye(chatId, message);
        return sock.sendMessage(chatId, { text: 'Goodbye message set.' }, { quoted: msg });
      }

      const type = cmd === 'goodbye' || cmd === 'setgoodbye' ? 'goodbye' : 'welcome';
      const message = type === 'goodbye' ? await getGoodbye(chatId) : await getWelcome(chatId);
      return sock.sendMessage(chatId, {
        text: message || `No ${type} message set.`
      }, { quoted: msg });
    } catch (error) {
      console.error('Welcome command error:', error);
      return sock.sendMessage(msg.key.remoteJid, { text: '❌ Failed to process welcome command.' }, { quoted: msg });
    }
  }
};

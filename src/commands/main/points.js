const database = require('../../lib/database');
const rpg = require('../../lib/rpg-engine');
const tx = require('../../lib/rpg-transaction');
const { AsyncLocalStorage } = require('node:async_hooks');
const rewardEvent = new AsyncLocalStorage();
const { normalizeJid, getSender, getTargetJid } = require('../../lib/permissions');

function key(jid) {
  return normalizeJid(jid) || String(jid || '');
}

async function addPoint(jid, user, amount = 1, { exp = true, outcome = null, txId } = {}) {
  const chatId = key(jid);
  const userId = key(user);
  if (!chatId || !userId || !Number.isSafeInteger(amount) || amount < 0 || (amount === 0 && !outcome)) return;

  if (exp) {
    return rpg.awardPlay(userId, { amount, outcome, chatId, txId: rewardEvent.getStore() || txId });
  }
  try {
    const db = await database.load('points');
    db[chatId] = db[chatId] || {};
    db[chatId][userId] = (db[chatId][userId] || 0) + amount;
    database.save('points', db);
  } catch (error) {
    console.error('Error adding point:', error);
  }
}

function withRewardEvent(msg, fn) {
  return rewardEvent.run(tx.transactionId(msg, 'message'), fn);
}

async function groupPoints(jid) {
  const chat = key(jid);
  const base = (await database.load('points'))[chat];
  const snapshot = await tx.read(database.getFilePath('rpgUser'));
  const combined = { ...base };
  for (const [user, amount] of Object.entries(snapshot[tx.META]?.gamePoints?.[chat] || {})) {
    combined[user] = (combined[user] || 0) + amount;
  }
  return combined;
}

async function getPoint(jid, user) {
  try {
    return (await groupPoints(jid))[key(user)] || 0;
  } catch (error) {
    console.error('Error getting point:', error);
    return 0;
  }
}

async function getLeaderboard(jid, top = 10) {
  try {
    return Object.entries(await groupPoints(jid))
      .sort((a, b) => b[1] - a[1])
      .slice(0, top);
  } catch (error) {
    console.error('Error getting leaderboard:', error);
    return [];
  }
}

module.exports = {
  addPoint,
  withRewardEvent,
  getPoint,
  getLeaderboard,
  name: 'points',
  description: 'Cek poin kamu atau leaderboard grup',
  usage: '.points [@user] | .points top',
  async execute(sock, msg, args) {
    try {
      const id = msg.key.remoteJid;

      if (args[0] === 'top' || args[0] === 'leaderboard') {
        const top = await getLeaderboard(id, 10);
        if (!top.length) {
          return sock.sendMessage(id, { text: 'Belum ada poin di grup ini.' }, { quoted: msg });
        }
        let text = '*🏆 Leaderboard Grup:*\n';
        top.forEach(([user, point], index) => {
          text += `${index + 1}. @${user.split('@')[0]}: ${point} poin\n`;
        });
        return sock.sendMessage(id, {
          text,
          mentions: top.map(([user]) => user)
        }, { quoted: msg });
      }

      const target = getTargetJid(msg, args) || getSender(msg) || id;
      const point = await getPoint(id, target);
      return sock.sendMessage(id, {
        text: `Poin @${target.split('@')[0]}: ${point}`,
        mentions: [target]
      }, { quoted: msg });
    } catch (error) {
      console.error('Points command error:', error);
      return sock.sendMessage(msg.key.remoteJid, { text: '❌ Error: Failed to process points command.' }, { quoted: msg });
    }
  }
};

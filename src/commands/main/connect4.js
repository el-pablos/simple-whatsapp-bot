const { addPoint } = require('./points');
const { getSender, normalizeJid, isGroup } = require('../../lib/permissions');
const config = require('../../../config');

const ROWS = 6, COLS = 7;
const games = {}, timers = {};

function createBoard() { return Array.from({ length: ROWS }, () => Array(COLS).fill(null)); }
function dropPiece(board, col, piece) {
  for (let r = ROWS - 1; r >= 0; r--) { if (!board[r][col]) { board[r][col] = piece; return r; } }
  return -1;
}
function checkWin(board, row, col, piece) {
  const dirs = [[0,1],[1,0],[1,1],[1,-1]];
  for (const [dr, dc] of dirs) {
    let count = 1;
    for (let i = 1; i < 4; i++) { const r=row+dr*i, c=col+dc*i; if (r<0||r>=ROWS||c<0||c>=COLS||board[r][c]!==piece) break; count++; }
    for (let i = 1; i < 4; i++) { const r=row-dr*i, c=col-dc*i; if (r<0||r>=ROWS||c<0||c>=COLS||board[r][c]!==piece) break; count++; }
    if (count >= 4) return true;
  }
  return false;
}
function render(board) {
  return board.map(row => row.map(c => c || '⚪').join('')).join('\n') + '\n' + Array.from({length: COLS}, (_, i) => i + 1).join('');
}

module.exports = {
  name: 'connect4',
  description: 'Connect 4: susun 4 bidak berurutan (PvP di grup)',
  usage: '.connect4 start | .connect4 join | .connect4 <col 1-7>',
  async execute(sock, msg, args) {
    const id = msg.key.remoteJid;
    const sender = normalizeJid(getSender(msg));
    const cmd = args[0]?.toLowerCase();
    if (!isGroup(id)) return sock.sendMessage(id, { text: 'Connect 4 cuma bisa di grup.' }, { quoted: msg });
    if (cmd === 'start' || !games[id]) {
      games[id] = { board: createBoard(), turn: '🔴', players: [sender], started: false };
      return sock.sendMessage(id, { text: `Connect 4 dimulai!\nP1: 🔴 @${sender.split('@')[0]}\nP2, ketik *.connect4 join*`, mentions: [sender] }, { quoted: msg });
    }
    if (cmd === 'join') {
      if (games[id].started) return sock.sendMessage(id, { text: 'Game udah jalan.' }, { quoted: msg });
      if (games[id].players.includes(sender)) return sock.sendMessage(id, { text: 'Udah join.' }, { quoted: msg });
      games[id].players.push(sender); games[id].started = true;
      return sock.sendMessage(id, { text: `P2 join! 🔴 vs 🟡\nGiliran: 🔴\n${render(games[id].board)}`, mentions: games[id].players }, { quoted: msg });
    }
    if (!games[id].started) return sock.sendMessage(id, { text: 'Tunggu P2 join: *.connect4 join*' }, { quoted: msg });
    const col = parseInt(args[0]) - 1;
    if (!Number.isInteger(col) || col < 0 || col >= COLS) return sock.sendMessage(id, { text: 'Pilih kolom 1-7.' }, { quoted: msg });
    const pIdx = games[id].turn === '🔴' ? 0 : 1;
    if (sender !== games[id].players[pIdx]) return sock.sendMessage(id, { text: 'Bukan giliranmu.' }, { quoted: msg });
    const row = dropPiece(games[id].board, col, games[id].turn);
    if (row < 0) return sock.sendMessage(id, { text: 'Kolom penuh.' }, { quoted: msg });
    if (checkWin(games[id].board, row, col, games[id].turn)) {
      addPoint(id, games[id].players[pIdx], 5, { outcome: 'win', txId: `c4-${id}-${msg.key.id}` }).catch(() => {});
      const winText = `🎉 ${games[id].turn} menang! (+5 poin)\n${render(games[id].board)}`;
      delete games[id];
      return sock.sendMessage(id, { text: winText }, { quoted: msg });
    }
    games[id].turn = games[id].turn === '🔴' ? '🟡' : '🔴';
    return sock.sendMessage(id, { text: `Giliran: ${games[id].turn}\n${render(games[id].board)}` }, { quoted: msg });
  }
};

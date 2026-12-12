const fs = require('fs');
const path = require('path');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { getQuotedMessage } = require('../../lib/message');
const { getOwnMedia } = require('../../lib/media-input');

ffmpeg.setFfmpegPath(ffmpegPath);

module.exports = {
  name: 'tomp3',
  description: 'Convert a video or voice note to MP3 audio',
  usage: '.tomp3 (kirim video/voice note dengan caption ini atau reply medianya)',
  async execute(sock, msg, args, onFailure) {
    const chatId = msg.key.remoteJid;
    let tempInput = null;
    let tempOutput = null;

    try {
      const own = getOwnMedia(msg, ['videoMessage', 'audioMessage']);
      const quoted = getQuotedMessage(msg);
      const source = own || (quoted ? { key: quoted.key, message: quoted.message } : null);
      const mediaType = own
        ? (own.type === 'videoMessage' ? 'video' : 'audio')
        : quoted?.message.videoMessage ? 'video' : quoted?.message.audioMessage ? 'audio' : null;
      if (!source || !mediaType) {
        return sock.sendMessage(chatId, {
          text: 'Kirim video/voice note dengan caption .tomp3, atau reply medianya.'
        }, { quoted: msg });
      }

      const buffer = await downloadMediaMessage(source, 'buffer', {}, sock);
      if (!buffer || buffer.length === 0) throw new Error('Empty media');

      const tempDir = require('../../../config').tenant ? '/state/tmp' : path.join(__dirname, '../temp');
      await fs.promises.mkdir(tempDir, { recursive: true });
      const unique = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      tempInput = path.join(tempDir, `${unique}.${mediaType === 'video' ? 'mp4' : 'ogg'}`);
      tempOutput = path.join(tempDir, `${unique}.mp3`);
      await fs.promises.writeFile(tempInput, buffer);

      await new Promise((resolve, reject) => {
        ffmpeg(tempInput)
          .toFormat('mp3')
          .save(tempOutput)
          .on('end', resolve)
          .on('error', reject);
      });

      const mp3Buffer = await fs.promises.readFile(tempOutput);
      await sock.sendMessage(chatId, {
        document: mp3Buffer,
        mimetype: 'audio/mpeg',
        fileName: 'audio.mp3'
      }, { quoted: msg });
    } catch {
      onFailure?.();
      await sock.sendMessage(chatId, { text: 'Failed to convert media to MP3.' });
    } finally {
      for (const file of [tempInput, tempOutput]) {
        if (file) await fs.promises.rm(file, { force: true }).catch(() => {});
      }
    }
  }
};
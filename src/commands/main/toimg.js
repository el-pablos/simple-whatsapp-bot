const fs = require('fs');
const path = require('path');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { getQuotedMessage } = require('../../lib/message');
const { getOwnMedia } = require('../../lib/media-input');

ffmpeg.setFfmpegPath(ffmpegPath);

module.exports = {
  name: 'toimg',
  description: 'Convert a sticker to an image (PNG or JPG)',
  usage: '.toimg [png|jpg] (reply sticker, atau kirim sticker dengan caption ini) | alias .img',
  async execute(sock, msg, args, onFailure) {
    const chatId = msg.key.remoteJid;
    let tempInput = null;
    let tempOutput = null;

    try {
      const own = getOwnMedia(msg, ['stickerMessage']);
      const quoted = getQuotedMessage(msg);
      const sticker = own || (quoted?.message.stickerMessage ? { key: quoted.key, message: quoted.message } : null);
      if (!sticker) {
        return sock.sendMessage(chatId, {
          text: 'Reply sticker dengan .toimg [png|jpg], atau kirim stickernya dengan caption ini.'
        }, { quoted: msg });
      }

      const format = ['jpg', 'jpeg'].includes((args[0] || '').toLowerCase()) ? 'jpg' : 'png';
      const buffer = await downloadMediaMessage(
        sticker,
        'buffer',
        {},
        sock
      );
      if (!buffer || buffer.length === 0) throw new Error('Empty sticker');

      const tempDir = require('../../../config').tenant ? '/state/tmp' : path.join(__dirname, '../temp');
      await fs.promises.mkdir(tempDir, { recursive: true });
      const unique = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      tempInput = path.join(tempDir, `${unique}.webp`);
      tempOutput = path.join(tempDir, `${unique}.${format}`);
      await fs.promises.writeFile(tempInput, buffer);

      await convert(tempInput, tempOutput, format);
      await sock.sendMessage(chatId, {
        image: await fs.promises.readFile(tempOutput),
        caption: 'Here is your image.'
      }, { quoted: msg });
    } catch {
      onFailure?.();
      await sock.sendMessage(chatId, { text: 'Failed to convert sticker to image.' });
    } finally {
      for (const file of [tempInput, tempOutput]) {
        if (file) await fs.promises.rm(file, { force: true }).catch(() => {});
      }
    }
  }
};

function convert(input, output, format) {
  return new Promise((resolve, reject) => {
    ffmpeg(input)
      .outputOptions('-frames:v', '1')
      .videoCodec(format === 'jpg' ? 'mjpeg' : 'png')
      .toFormat('image2')
      .save(output)
      .on('end', resolve)
      .on('error', reject);
  });
}
const fs = require('fs');
const { formatError, formatLoading, isValidYouTubeUrl } = require('../../lib/response-helper');
const ytdlp = require('../../lib/ytdlp');

module.exports = {
  name: 'yt',
  description: 'Download a YouTube video (requires yt-dlp)',
  usage: '.yt <youtube_url>',
  async execute(sock, msg, args, onFailure) {
    const chatId = msg.key.remoteJid;
    const url = args[0];
    if (!url || !isValidYouTubeUrl(url)) {
      return sock.sendMessage(chatId, {
        text: formatError('Invalid YouTube URL', 'Usage: .yt https://youtu.be/...')
      }, { quoted: msg });
    }

    let downloaded = null;
    try {
      if (!(await ytdlp.isAvailable())) {
        return sock.sendMessage(chatId, {
          text: 'YouTube video download is disabled because *yt-dlp* is not installed.\n\nInstall yt-dlp or use *.ytmp3* for audio.'
        }, { quoted: msg });
      }

      await sock.sendMessage(chatId, { text: formatLoading('Downloading video...') }, { quoted: msg });
      downloaded = await ytdlp.downloadVideo(url);

      const buffer = await fs.promises.readFile(downloaded.path);
      await sock.sendMessage(chatId, {
        video: buffer,
        mimetype: 'video/mp4',
        fileName: 'youtube.mp4',
        caption: 'YouTube video'
      }, { quoted: msg });
    } catch (error) {
      onFailure?.();
      const loginRequired = /sign in to confirm|login required|log in to access/i.test(error.stderr || error.message || '');
      const message = loginRequired
        ? 'YouTube meminta login dari server ini. Video belum bisa diunduh.'
        : error.code === 'YT_DLP_NOT_INSTALLED'
          ? 'YouTube video download requires *yt-dlp* on the server.'
          : formatError('Video YouTube tidak bisa diunduh atau dikirim.');
      await sock.sendMessage(chatId, { text: message });
    } finally {
      if (downloaded) await downloaded.cleanup().catch(() => {});
    }
  }
};
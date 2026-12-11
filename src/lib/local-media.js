const { execFile } = require('node:child_process');
const { accessSync, constants } = require('node:fs');
const { basename, join, dirname } = require('node:path');
const { promisify } = require('node:util');
const bundled = require('ffmpeg-static');
const exec = promisify(execFile);

function binary(name, explicit) {
  if (explicit) return explicit;
  const ffmpeg = process.env.FFMPEG_BIN || bundled;
  if (ffmpeg) {
    const candidate = name === 'ffmpeg' ? ffmpeg : join(dirname(ffmpeg), basename(ffmpeg).replace(/^ffmpeg/, 'ffprobe'));
    if (name === 'ffmpeg' || candidate !== ffmpeg) {
      try { accessSync(candidate, constants.X_OK); return candidate; } catch {}
    }
  }
  return name;
}

function ffmpeg(input, args, format) {
  return exec(binary('ffmpeg', process.env.FFMPEG_BIN), ['-nostdin', '-hide_banner', '-loglevel', 'error', '-threads', '1', '-filter_threads', '1', '-protocol_whitelist', 'file', ...(format ? ['-f', format] : []), '-i', input, ...args], { timeout: 20000, killSignal: 'SIGKILL', maxBuffer: 131072 });
}

async function probe(file, format) {
  const { stdout } = await exec(binary('ffprobe', process.env.FFPROBE_BIN), ['-v', 'error', '-protocol_whitelist', 'file', ...(format ? ['-f', format] : []), '-show_entries', 'stream=codec_type,codec_name,width,height,duration:format=duration,format_name', '-of', 'json', file], { timeout: 8000, killSignal: 'SIGKILL', maxBuffer: 131072 });
  return JSON.parse(stdout);
}

module.exports = { ffmpeg, probe };

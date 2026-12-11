const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createDecipheriv, createCipheriv, createHmac, createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const { join } = require('node:path');
const { Readable } = require('node:stream');
const { Reader } = require('protobufjs/minimal');
const { proto, getMediaKeys, encodeWAMessage } = require('@whiskeysockets/baileys');
const { probe } = require('../src/lib/local-media');
const fixture = require('./support/chat-fixture');
const { getSoundSticker } = require('../src/lib/sound-sticker');
const run = (...args) => execFileSync(process.env.FFMPEG_BIN || 'ffmpeg', ['-v','error',...args], {timeout:10000});

function fields(buffer) {
  const r=Reader.create(buffer), out=new Map();
  while(r.pos<r.len) {
    const key=r.uint32(), type=key&7;
    if(type===2) out.set(key>>>3,r.bytes());
    else if(type===0) out.set(key>>>3,r.uint32());
    else r.skipType(type);
  }
  return out;
}

async function setup(t) {
  const f=await fixture(t);
  const dir=f.dir;
  const video=join(dir,'video.mp4'), silent=join(dir,'silent.mp4');
  run('-f','lavfi','-i','testsrc2=s=80x60:r=15:d=5.4','-f','lavfi','-i','sine=frequency=440:duration=5.4','-shortest','-c:v','libx264','-c:a','aac',video);
  run('-i',video,'-an','-c:v','copy',silent);
  const src=new Map();
  const axios=(await import('axios')).default;
  t.mock.method(axios,'get',async (url,opts)=>{ assert.ok(src.has(url)); assert.equal(opts.responseType,'stream'); return {data:Readable.from([src.get(url)])}; });
  async function attachment(file, name) {
    const bytes=await fs.readFile(file), key=Buffer.alloc(32,2);
    const { iv,cipherKey,macKey }=await getMediaKeys(key,'video');
    const cipher=createCipheriv('aes-256-cbc',cipherKey,iv), ct=Buffer.concat([cipher.update(bytes),cipher.final()]);
    const url=`https://mmg.whatsapp.net/${name}`;
    src.set(url,Buffer.concat([ct,createHmac('sha256',macKey).update(iv).update(ct).digest().subarray(0,10)]));
    return {url,mediaKey:key,fileLength:bytes.length,mimetype:'video/mp4'};
  }
  const uploads=new Map(), relays=[];
  f.sock.waUploadToServer=async (file,{mediaType})=>{
    uploads.set(mediaType,await fs.readFile(file)); return {mediaUrl:`https://mmg.whatsapp.net/test-${mediaType}`,directPath:`/test-${mediaType}`};
  };
  f.sock.relayMessage=async (jid,message,{messageId})=>{ relays.push({jid,message,id:messageId}); };
  return {f,video:await attachment(video,'video'),silent:await attachment(silent,'silent'),uploads,relays};
}

async function plain(ciphertext, meta, type) {
  const { iv,cipherKey }=await getMediaKeys(meta.mediaKey,type);
  const d=createDecipheriv('aes-256-cbc',cipherKey,iv);
  return Buffer.concat([d.update(ciphertext.subarray(0,-10)),d.final()]);
}

test('.s attaches playable Opus inside native sticker wire envelope and retains reply and retry', async t => {
  const {f,video,uploads,relays}=await setup(t);
  const replies=await f.send('.s',{id:'caption-id',message:{videoMessage:{...video,caption:'.s'}}});
  assert.equal(relays.length,1,JSON.stringify(replies));
  assert.equal(replies.length,0);
  assert.equal(relays[0].jid,f.group);
  const {message,id,jid}=relays[0];
  const padded=encodeWAMessage(message);
  const top=fields(padded.subarray(0,-padded.at(-1)));
  assert.ok(!top.has(26));
  const rawSticker=fields(fields(top.get(134)).get(1)).get(26);
  assert.equal(fields(rawSticker).get(24),0);
  const visual=proto.Message.StickerMessage.decode(rawSticker);
  const audio=proto.Message.AudioMessage.decode(fields(rawSticker).get(26));
  assert.equal(visual.contextInfo.stanzaId,'caption-id');
  assert.equal(visual.isAnimated,true);
  assert.equal(visual.width,512);
  const ogg=await plain(uploads.get('audio'),audio,'audio');
  const webp=await plain(uploads.get('sticker'),visual,'sticker');
  assert.ok(webp.includes(Buffer.from('ANMF')) && webp.length<=500000);
  const cipher = uploads.get('audio').subarray(0,-10);
  const { iv,macKey }=await getMediaKeys(audio.mediaKey,'audio');
  assert.deepEqual(Buffer.from(audio.streamingSidecar),createHmac('sha256',macKey).update(iv).update(cipher).digest().subarray(0,10));
  assert.deepEqual(Buffer.from(audio.fileEncSha256),createHash('sha256').update(uploads.get('audio')).digest());
  assert.equal(audio.ptt,false); assert.equal(audio.seconds,5);
  assert.equal(audio.mimetype,'audio/ogg; codecs=opus');
  const file=join(f.dir,'recovered.ogg'); await fs.writeFile(file,ogg);
  const info=await probe(file,'ogg');
  assert.deepEqual(info.streams.map(x=>x.codec_name),['opus']);
  assert.ok(Number(info.format.duration)>4.9 && Number(info.format.duration)<5.1);
  const pcm = run('-i',file,'-f','s16le','pipe:1');
  assert.ok(pcm.length>400000 && pcm.some(x=>x!==0),'silent PCM');
  assert.equal(getSoundSticker({remoteJid:jid,id,fromMe:true}),message);
  assert.equal(getSoundSticker({remoteJid:'other',id,fromMe:true}),undefined);
  const device=fields(proto.Message.encode({deviceSentMessage:{destinationJid:jid,message}}).finish());
  const normal=proto.Message.encode({stickerMessage:{width:512}}).finish();
  const synced = fields(fields(device.get(31)).get(2));
  assert.deepEqual(synced.get(134),top.get(134));
  assert.equal(getSoundSticker({remoteJid:jid,id,fromMe:false}),undefined);
  assert.ok(fields(normal).has(26) && !fields(normal).has(134));
});

test('.sticker without audio and .s --mute keep existing silent route', async t => {
  const {f,video,silent,uploads,relays}=await setup(t);
  const quoted={participant:f.member,stanzaId:'clip',quotedMessage:{videoMessage:video}};
  const [muted]=await f.send('.s --mute',{quoted});
  assert.ok(Buffer.isBuffer(muted.sticker),muted.text);
  const [quiet]=await f.send('.sticker',{message:{videoMessage:{...silent, caption:'.sticker'}}});
  assert.ok(Buffer.isBuffer(quiet.sticker),quiet.text);
  assert.equal(relays.length,0); assert.equal(uploads.size,0);
});

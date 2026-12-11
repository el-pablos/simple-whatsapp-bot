const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const fs = require('node:fs/promises');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const { join } = require('node:path');
const fixture = require('./support/chat-fixture');
const { probe } = require('../src/lib/local-media');
const input = 'https://www.pinterest.com/pin/123456789/';
const v = id => `https://v1.pinimg.com/videos/${id}.mp4`;
const image = 'https://i.pinimg.com/originals/a.png';
const meta = row => ({data:{resource_response:{data:{id:'123456789',...row}}}});

test('pinterest pin.it resolves canonical ID and sends PNG through .pin', async t => {
  const f = await fixture(t);
  const png = await exec(process.env.FFMPEG_BIN || 'ffmpeg',['-v','error','-f','lavfi','-i','color=s=32x32:d=1','-frames:v','1','-c:v','png','-f','image2pipe','pipe:1'],{encoding:'buffer'});
  const get = t.mock.method(axios,'get',async (url,opts) => {
    assert.equal(opts.maxRedirects,0);
    if (url==='https://pin.it/abc') return {headers:{location:'https://api.pinterest.com/url_shortener/abc/redirect/'}};
    if (url==='https://api.pinterest.com/url_shortener/abc/redirect/') return {headers:{location:input+'sent/?invite_code=sample'}};
    if (url===image) return {data:png.stdout,headers:{'content-type':'image/png'}};
    assert.equal(JSON.parse(opts.params.data).options.id,'123456789');
    return meta({images:{orig:{url:image}}});
  });
  const [r] = await f.send('.pin https://pin.it/abc');
  assert.deepEqual(r.image,png.stdout);
  assert.equal(r.mimetype,'image/png');
  assert.equal(get.mock.callCount(),4);
});

test('pinterest prefers a real audio rendition over higher-resolution silent MP4', async t => {
  const f = await fixture(t);
  const ff = process.env.FFMPEG_BIN || 'ffmpeg';
  const base = ['-v','error','-f','lavfi','-i','color=s=64x64:d=0.5'];
  const silent=join(f.dir,'silent.mp4'), sounded=join(f.dir,'sounded.mp4');
  await exec(ff,[...base,'-c:v','libx264',silent]);
  await exec(ff,[...base,'-f','lavfi','-i','sine=frequency=523:duration=0.5','-c:v','libx264','-c:a','aac','-shortest',sounded]);
  const row={videos:{video_list:{hi:{url:v('silent'),width:640},lo:{url:v('sound'),width:320}}},images:{orig:{url:image}}};
  const get=t.mock.method(axios,'get',async url => {
    if (url===v('silent') || url===v('sound')) return {data:await fs.readFile(url===v('sound')?sounded:silent),headers:{'content-type':'video/mp4'}};
    assert.match(url,/PinResource/); return meta(row);
  });
  const [r]=await f.send('.pinterest '+input);
  assert.ok(Buffer.isBuffer(r.video)); assert.equal(r.caption,undefined);
  const out=join(f.dir,'out.mp4'); await fs.writeFile(out,r.video);
  assert.deepEqual((await probe(out,'mov')).streams.map(x=>x.codec_name),['h264','aac']);
  assert.equal(get.mock.callCount(),3);
  delete row.videos.video_list.lo;
  const [quiet] = await f.send('.pin '+input);
  assert.match(quiet.caption,/tidak punya track audio/);
  assert.deepEqual(quiet.video,await fs.readFile(silent));
});

test('pinterest rejects foreign redirect, mismatched ids and invalid CDN without thumbnail fallback', async t => {
  const f=await fixture(t);
  let row={id:'wrong'};
  const get=t.mock.method(axios,'get',async (url) => {
    if (url.startsWith('https://pin.it/')) return {headers:{location:'https://evil.test/pin/123456789/'}};
    assert.match(url,/^https:\/\/www\.pinterest\.com\/resource\//); return meta(row);
  });
  assert.match((await f.send('.pin https://pin.it/a'))[0].text,/tidak mengarah/);
  assert.match((await f.send('.pin https://pinterest.com.evil.test/pin/123456789/'))[0].text,/link Pin/);
  assert.match((await f.send('.pin '+input))[0].text,/tanpa login/);
  row={videos:{video_list:{x:{url:'https://evil.test/a.mp4'}}},images:{orig:{url:image}}};
  const [r]=await f.send('.pin '+input);
  assert.match(r.text,/tidak diganti dengan thumbnail/);
  assert.equal(get.mock.callCount(),3);
});

test('Pin HLS menggabungkan video dan audio dari dua track CDN', async t => {
  const f=await fixture(t);
  const ff=process.env.FFMPEG_BIN || 'ffmpeg';
  const video=join(f.dir,'fmp4-video'), audio=join(f.dir,'fmp4-audio');
  const frag=['-movflags','frag_keyframe+empty_moov','-f','mp4'];
  await exec(ff,['-v','error','-f','lavfi','-i','testsrc2=s=64x64:d=1','-c:v','libx264',...frag,video]);
  await exec(ff,['-v','error','-f','lavfi','-i','sine=frequency=600:duration=1','-c:a','aac',...frag,audio]);
  const here='https://v1.pinimg.com/videos/';
  const master='#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="g",URI="audio.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=800000,AUDIO="g"\nvideo.m3u8';
  let audioURI='source.cmfa';
  const sub=name=>`#EXTM3U\n#EXT-X-MAP:URI="${name}",BYTERANGE="16@0"\n#EXTINF:1\n#EXT-X-BYTERANGE:100@16\n${name}\n#EXT-X-ENDLIST`;
  const get=t.mock.method(axios,'get',async(url,opts)=>{
    assert.equal(opts.maxRedirects,0);
    if (url.endsWith('/get/')) return meta({story_pin_data:{pages:[{blocks:[{video:{video_list:{hls:{url:here+'master.m3u8'}}}}]}]}});
    if (url===here+'master.m3u8') return {data:master};
    if (url===here+'video.m3u8') return {data:sub('source.cmfv')};
    if (url===here+'audio.m3u8') return {data:sub(audioURI)};
    if (url===here+'source.cmfv') return {data:await fs.readFile(video),headers:{}};
    if (url===here+'source.cmfa') return {data:await fs.readFile(audio),headers:{}};
    assert.fail('unexpected outbound call: '+url);
  });
  const [p]=await f.send('.pin '+input);
  assert.ok(Buffer.isBuffer(p.video),p.text);
  const out=join(f.dir,'muxed.mp4'); await fs.writeFile(out,p.video);
  assert.deepEqual((await probe(out,'mov')).streams.map(x=>x.codec_name),['h264','aac']);
  const { stdout }=await exec(ff,['-v','error','-i',out,'-map','0:a:0','-f','s16le','pipe:1'],{encoding:'buffer'});
  assert.ok(stdout.length>30000 && stdout.some(x=>x!==0));
  audioURI='https://other.test/source.cmfa';
  const [blocked]=await f.send('.pin '+input);
  assert.match(blocked.text,/Media tidak bisa diunduh/);
  assert.ok(get.mock.calls.every(call=>!call.arguments[0].includes('other.test')));
});

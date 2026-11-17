import { chromium } from 'playwright';
import fs from 'fs';
const OUT = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:5198/about');
await page.waitForTimeout(1500);
const results = await page.evaluate(async () => {
  const sfx = await import('/src/services/audio/balatroSfx.ts');
  const mus = await import('/src/services/audio/balatroMusic.ts');
  const SR = 44100;
  const toWav = (buf) => {
    const ch = buf.numberOfChannels, len = buf.length;
    const data = new DataView(new ArrayBuffer(44 + len * 2 * 2));
    const w = (o, s) => [...s].forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)));
    w(0,'RIFF'); data.setUint32(4, 36 + len*4, true); w(8,'WAVEfmt '); data.setUint32(16,16,true);
    data.setUint16(20,1,true); data.setUint16(22,2,true); data.setUint32(24,SR,true); data.setUint32(28,SR*4,true);
    data.setUint16(32,4,true); data.setUint16(34,16,true); w(36,'data'); data.setUint32(40,len*4,true);
    const L = buf.getChannelData(0), R = buf.getChannelData(ch > 1 ? 1 : 0);
    for (let i = 0; i < len; i++) { for (const [k, d] of [[0, L], [1, R]]) { const v = Math.max(-1, Math.min(1, d[i])); data.setInt16(44 + (i*2+k)*2, v * 32767, true); } }
    return btoa(String.fromCharCode(...new Uint8Array(data.buffer)).slice(0)); // small files only
  };
  const toB64 = (buf) => { // chunked base64
    const ch = buf.numberOfChannels, len = buf.length;
    const bytes = new Uint8Array(44 + len * 4); const data = new DataView(bytes.buffer);
    const w = (o, s) => [...s].forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)));
    w(0,'RIFF'); data.setUint32(4, 36 + len*4, true); w(8,'WAVEfmt '); data.setUint32(16,16,true);
    data.setUint16(20,1,true); data.setUint16(22,2,true); data.setUint32(24,SR,true); data.setUint32(28,SR*4,true);
    data.setUint16(32,4,true); data.setUint16(34,16,true); w(36,'data'); data.setUint32(40,len*4,true);
    const L = buf.getChannelData(0), R = buf.getChannelData(ch > 1 ? 1 : 0);
    for (let i = 0; i < len; i++) { data.setInt16(44+i*4, Math.max(-1,Math.min(1,L[i]))*32767, true); data.setInt16(46+i*4, Math.max(-1,Math.min(1,R[i]))*32767, true); }
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const stats = (buf) => { let peak = 0, sum = 0, nan = false; const d = buf.getChannelData(0); for (const v of d) { if (Number.isNaN(v)) nan = true; peak = Math.max(peak, Math.abs(v)); sum += v*v; } return { peak: +peak.toFixed(3), rms: +Math.sqrt(sum/d.length).toFixed(4), nan, secs: +(d.length/SR).toFixed(2) }; };
  const mkChain = (ctx) => {
    const master = ctx.createGain(); master.gain.value = 0.6;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value=-10; comp.knee.value=8; comp.ratio.value=4; comp.attack.value=0.003; comp.release.value=0.2;
    master.connect(comp); comp.connect(ctx.destination);
    const out = ctx.createGain(); out.gain.value = 1.7; out.connect(master); const mbus = ctx.createGain(); mbus.gain.value = 0.7; mbus.connect(master);
    const verb = ctx.createConvolver(); const len = Math.round(SR*1.1); const ir = ctx.createBuffer(2,len,SR);
    for (let c=0;c<2;c++){const d=ir.getChannelData(c);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,4);} verb.buffer=ir;
    const wet = ctx.createGain(); wet.gain.value=0.22; wet.connect(verb); verb.connect(out);
    const noise = ctx.createBuffer(1,SR,SR); const nd=noise.getChannelData(0); for(let i=0;i<SR;i++)nd[i]=Math.random()*2-1;
    return { ctx, out, wet, noise, master: mbus };
  };
  const res = {};
  const names = ['move','capture','card-draw','special-card','king-capture','victory','defeat','button-click','copy-code','opponent-joined','check','wild-draw','wild-apply','wild-deck','draw','timer-warning','block','reverse','skip','draw-two'];
  for (const n of names) {
    const ctx = new OfflineAudioContext(2, SR * 3, SR); const b = mkChain(ctx);
    sfx.playSfx(b, n, 0.02, n === 'capture' ? 0 : 0);
    const buf = await ctx.startRendering(); res['sfx-' + n] = { ...stats(buf), wav: toB64(buf) };
  }
  // cartas: todas las combinaciones representativas
  for (const color of ['red','blue','green','yellow']) for (const card of [{type:'number',value:0},{type:'number',value:5},{type:'number',value:9},{type:'reverse'},{type:'skip'},{type:'draw-two'}]) {
    const ctx = new OfflineAudioContext(2, SR * 2, SR); const b = mkChain(ctx);
    sfx.playCard(b, { ...card, color }, 0.02);
    const buf = await ctx.startRendering(); res[`card-${color}-${card.type}${card.value ?? ''}`] = { ...stats(buf), wav: toB64(buf) };
  }
  { const ctx = new OfflineAudioContext(2, SR*2, SR); const b = mkChain(ctx); sfx.playCard(b,{type:'wild',color:'red'},0.02); const buf = await ctx.startRendering(); res['card-wild'] = {...stats(buf), wav: toB64(buf)}; }
  // capturas encadenadas (subida de tono)
  { const ctx = new OfflineAudioContext(2, SR*4, SR); const b = mkChain(ctx); for (let i=0;i<6;i++) sfx.playSfx(b,'capture',0.05+i*0.5,i); const buf = await ctx.startRendering(); res['sfx-capture-streak'] = {...stats(buf), wav: toB64(buf)}; }
  for (const id of ['main','game','ai','ranking']) {
    const secsPerBar = 4*60/({main:98,game:116,ai:104,ranking:86}[id]);
    const bars = 28; const ctx = new OfflineAudioContext(2, Math.ceil(SR*(bars*secsPerBar+2)), SR);
    const b = mkChain(ctx); mus.scheduleOffline(ctx, b.master, id, bars);
    const buf = await ctx.startRendering(); res['music-' + id] = { ...stats(buf), wav: toB64(buf) };
  }
  return res;
});
for (const [k, v] of Object.entries(results)) { fs.writeFileSync(`${OUT}/${k}.wav`, Buffer.from(v.wav, 'base64')); delete v.wav; console.log(k.padEnd(28), JSON.stringify(v)); }
console.log('errors:', errors);
await browser.close();

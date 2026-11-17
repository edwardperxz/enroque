import { chromium } from 'playwright';
const browser = await chromium.launch(); const page = await browser.newPage();
await page.goto('http://localhost:5198/about'); await page.waitForTimeout(1000);
console.log(await page.evaluate(async () => {
  const sfx = await import('/src/services/audio/balatroSfx.ts');
  const SR = 44100; const out = [];
  const run = async (label, opts, fn) => {
    let worst = 0, at = 0;
    for (let k=0;k<6;k++){
      const ctx = new OfflineAudioContext(2, SR, SR);
      let dest = ctx.destination;
      if (opts.comp) { const c = ctx.createDynamicsCompressor(); c.threshold.value=-10; c.knee.value=8; c.ratio.value=4; c.attack.value=0.003; c.release.value=0.2; c.connect(ctx.destination); dest = c; }
      const g = ctx.createGain(); g.gain.value = 1.7*0.6; g.connect(dest);
      const wet = ctx.createGain(); wet.gain.value = 0.22;
      if (opts.verb) { const v = ctx.createConvolver(); const len=Math.round(SR*1.1); const ir=ctx.createBuffer(2,len,SR); for(let c=0;c<2;c++){const d=ir.getChannelData(c);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,4);} v.buffer=ir; wet.connect(v); v.connect(g); }
      const noise = ctx.createBuffer(1,SR,SR); const nd=noise.getChannelData(0); for(let i=0;i<SR;i++)nd[i]=Math.random()*2-1;
      fn({ ctx, out: g, wet, noise }); const buf = await ctx.startRendering(); const d = buf.getChannelData(0);
      d.forEach((v,i)=>{if(Math.abs(v)>worst){worst=Math.abs(v);at=i;}});
    }
    out.push(`${label} worst=${worst.toFixed(3)} at ${(at/SR*1000).toFixed(2)}ms`);
  };
  const o={};
  await run("chip at 0.02+0.07", o, b => sfx.chip(b, 0.02+0.07, 62));
  await run("chip at 0.09", o, b => sfx.chip(b, 0.09, 62));
  await run("fwip+chip(0.02+0.07)", o, b => { sfx.fwip(b, 0.02); sfx.chip(b, 0.02+0.07, 62); });
  await run("fwip(0.02)+chip(0.09)", o, b => { sfx.fwip(b, 0.02); sfx.chip(b, 0.09, 62); });
  return out.join('\n');
}));
await browser.close();

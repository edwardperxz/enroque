import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message));
const probe = () => page.evaluate(async () => {
  const url = (n) => performance.getEntriesByType('resource').map(e => e.name).find(x => x.includes(n));
  const { music } = await import(url('/services/audio/music.ts'));
  const { soundManager } = await import(url('/services/soundManager.ts'));
  return { track: music.current(), prefs: soundManager.getPrefs(), ctx: soundManager.getMusicOutput()?.ctx.state };
});
await page.goto('http://localhost:5198/rules'); await page.waitForTimeout(1200);
await page.mouse.click(600, 400); await page.waitForTimeout(600);
console.log('/rules', await probe());
await page.goto('http://localhost:5198/rankings'); await page.mouse.click(600, 400); await page.waitForTimeout(800);
console.log('/rankings', await probe());
await page.goto('http://localhost:5198/probar'); await page.waitForTimeout(2500); await page.mouse.click(5, 5); await page.waitForTimeout(600);
console.log(page.url().replace(/\d+$/, 'N'), await probe());
// clic en el botón de sonido del header de escritorio
const btn = page.locator('button.btn-icon[aria-label*="—"]');
console.log('botón header:', await btn.count());
if (await btn.count()) { await btn.first().click(); await page.waitForTimeout(500); console.log(' tras 1 clic', await probe()); await btn.first().click(); await btn.first().click(); await page.waitForTimeout(500); console.log(' tras 3 clics', await probe()); }
await page.screenshot({ path: process.argv[2] + '/game-desktop.png' });
await page.goto('http://localhost:5198/about'); await page.waitForTimeout(1500); await page.mouse.click(600, 400); await page.waitForTimeout(600);
console.log('/about', await probe());
await page.screenshot({ path: process.argv[2] + '/about-desktop.png' });
console.log('errors', errors);
await browser.close();

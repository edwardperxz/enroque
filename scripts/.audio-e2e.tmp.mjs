import { chromium } from 'playwright';
const SHOT = process.argv[2];
const browser = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const state = () => page.evaluate(async () => {
  const { soundManager } = await import('/src/services/soundManager.ts');
  const m = soundManager.getMusicOutput();
  return { ctx: m?.ctx.state, prefs: soundManager.getPrefs(), btn: !!document.querySelector('.music-toggle'), off: !!document.querySelector('.music-toggle.is-off') };
});
await page.goto('http://localhost:5198/rules'); await page.waitForTimeout(1500);
console.log('antes del gesto', await state());
await page.mouse.click(200, 300); await page.waitForTimeout(800);
console.log('tras gesto', await state());
await page.screenshot({ path: SHOT + '/rules-mobile.png' });
await page.click('.music-toggle'); await page.waitForTimeout(300);
console.log('tras silenciar música', await state());
await page.reload(); await page.waitForTimeout(1200);
console.log('tras recargar (persistencia)', await state());
await page.click('.music-toggle'); await page.waitForTimeout(300);
// Partida contra la IA como invitado
await page.goto('http://localhost:5198/probar'); await page.waitForTimeout(3000);
console.log('url', page.url(), await state());
const nav = page.locator('.gp-nav-btn[aria-pressed]');
console.log('botón partida:', await nav.count(), await nav.first().getAttribute('aria-label').catch(()=>null));
for (let i = 0; i < 3; i++) {
  await nav.first().click({ force: true }); await page.waitForTimeout(200);
  console.log(' ciclo', i + 1, (await state()).prefs, await nav.first().innerText().catch(()=>''));
}
await page.screenshot({ path: SHOT + '/game-mobile.png' });
console.log('errors', errors);
await browser.close();

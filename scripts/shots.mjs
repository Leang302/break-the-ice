// Captures the running dev server in real Chrome (GPU). node scripts/shots.mjs <outDir> name:WxH[:scene[:artifact]] ...
import { chromium } from 'playwright';
import fs from 'node:fs';
const [out = 'shots', ...jobs] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const list = jobs.length ? jobs : ['desktop:1600x900', 'mobile:390x844'], url = process.env.URL || 'http://localhost:5199/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const SCENES = {
  start: '', hit: 'await strike(1)', hit3: 'await strike(3)', burst: 'await strike(3); F.strike(); await go(1.5)', free: 'await strike(4); await go(2.6)', play: 'await strike(4); await go(6)', settled: 'await strike(4); await go(14)',
  vortex: 'await strike(4); await go(4); F.C.vortex=true; F.S.g=0; await go(7)', rain: 'await strike(4); await go(9)', snow: 'await strike(4); await go(4); F.C.rain=false; F.C.snow=true; await go(14)', bolt: 'await strike(4); await go(6); F.bolt(new F.V(1.2,0.02,0.9)); await go(0.06)', torn: 'await strike(4); await go(4); F.C.torn=true; F.S.tx=0.6; F.S.tz=0.5; await go(5)',
  rewind: 'await strike(4); await go(7); F.scrubTo(F.tl.end-1-30*7.6); await go(0.05)', gild: 'await strike(4); await go(5); for(const n of ["hammer","goblet","candelabra","pine cone","crystal glass","book"]) for(const t of F.W.things.filter(t=>t.name===n)) F.gild(t,t.obj.position); F.tap(null,new F.V(0.3,0,1)); await go(4)', feed: 'await strike(4); await go(5)', end: 'await strike(4); await go(4); F.S.hs=2.41; await go(2.9)', reborn: 'await strike(4); await go(4); F.S.hs=2.41; await go(12)',
  journal: 'F.openJournal(); await go(2)', plates: 'F.save.disc.gravity=F.save.disc.chronos=Date.now(); F.openJournal(); await go(2); F.flip(1); await go(1.2)', plates2: 'F.openJournal(); await go(2); F.flip(1); await go(1); F.flip(1); await go(1)', turn: 'F.openJournal(); await go(2); F.flip(1); await go(.35)', dark: 'for(const c of F.candles.list) c.t.lit=0; await go(7)', both: 'await strike(4); await go(5); F.summon("storm"); await go(8)', bothgold: 'await strike(4); await go(4); F.summon("midas"); await go(3); let k=0; for(const t of F.W.things) if(t.on&&t.mass<3&&t.name!=="paper"&&k++<14&&!t.tags.has("relic")) F.gild(t,t.obj.position); F.C.vortex=true; await go(8)',
};
await Promise.all(list.map(async (j) => {
  const [name, wh, scene = 'start', art = ''] = j.split(':'), [width, height] = wh.split('x').map(Number), mobile = width < 700; const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: +(process.env.DPR || (mobile ? 2 : 1)), isMobile: mobile, hasTouch: mobile }), p = await ctx.newPage(), seen = new Set();
  const log = (...a) => { const s = a.join(' ').slice(0, 1100); if (!seen.has(s)) { seen.add(s); console.log(name, s); } }; p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) log(m.type(), m.text()); }); p.on('pageerror', (e) => log('PAGEERROR', e.message, (e.stack || '').split('\n')[1]));
  try {
    await p.goto(`${url}?still=1${art ? '&art=' + art : ''}`); await p.waitForFunction(() => window.__fw?.phase === 'ice', null, { timeout: 45000 });
    const phase = await p.evaluate(async (code) => { const F = window.__fw; F.V = F.cam.position.constructor; const go = async (s) => { for (let i = 0; i < s * 45; i++) { F.step(1 / 45); if (i % 3 === 0) await new Promise((r) => setTimeout(r)); else await Promise.resolve(); } }; const strike = async (n) => { F.pickUp(); await go(0.9); for (let i = 0; i < n; i++) { F.strike(); await go(1.15); } }; await (new Function('F', 'go', 'strike', `return (async()=>{${code}})()`))(F, go, strike); F.draw(); return F.phase; }, SCENES[scene]);
    if (!['free','end'].includes(scene)) await p.addStyleTag({ content: '#card{display:none}' }); await p.waitForTimeout(1200); await p.evaluate(() => window.__fw.draw()); await p.screenshot({ path: `${out}/${name}.png` }); if (process.env.V) console.log(name, phase);
  } catch (e) { log('FAIL', e.message); } await ctx.close();
}));
await b.close();

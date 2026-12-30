// Drives the built app in Chrome at phone size: import, invite, offline edits. Uses the made-up trip in sample-trip.json.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync, existsSync, mkdirSync} from 'node:fs';
import {chromium} from 'playwright-core';
const MIME = {html: 'text/html', js: 'text/javascript', json: 'application/json', png: 'image/png', webmanifest: 'application/manifest+json'};
const FILE = process.env.TRIP_FILE || 'test/sample-trip.json', SHOT = process.env.SHOTS;
let srv, br, bump = false; const URL0 = 'http://localhost:5055/';
before(async () => {
  srv = createServer((q, r) => { let p = new URL(q.url, URL0).pathname; if (p === '/') p = '/index.html'; const f = 'dist-test' + p; if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': MIME[f.split('.').pop()] || ''}); let d = readFileSync(f); if (bump && /\.(js|json)$/.test(f)) d = String(d).replaceAll(JSON.parse(readFileSync('dist-test/version.json')).version, 'nextversion1'); r.end(d); }).listen(5055);
  br = await chromium.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  if (SHOT) mkdirSync(SHOT, {recursive: true});
});
after(async () => { await br?.close(); srv?.close(); srv?.closeAllConnections?.(); });
async function phone(name, path = '') {
  const cx = await br.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul'});
  cx.setDefaultTimeout(15000);
  const p = await cx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(String(e)));
  await p.goto(URL0 + path); await p.waitForSelector('#login:not([hidden])');
  if (SHOT) await p.waitForTimeout(400), await p.screenshot({path: `${SHOT}/login-${name}.png`});
  await p.evaluate(n => window.__login(n + Date.now(), n), name); await p.waitForSelector('#app:not([hidden])');
  return p;
}
const shot = (p, n) => SHOT && p.screenshot({path: `${SHOT}/${n}.png`});
const tidy = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
test('import, invite a companion, edit together, open offline', async () => {
  const a = await phone('A');
  await a.click('#b-me'); await a.setInputFiles('#ds input[type=file]', FILE);
  await a.waitForSelector('#tabs button'); await a.waitForFunction(() => document.querySelectorAll('#secs *').length > 40);
  for (const t of ['plan', 'info', 'todo', 'pay', 'help']) { await a.click('#t-' + t); await shot(a, t); assert.ok(await tidy(a), t + ' is wider than the phone'); }
  await a.emulateMedia({colorScheme: 'dark'}); await a.click('#t-plan'); await shot(a, 'dark'); await a.emulateMedia({colorScheme: 'light'});
  await a.evaluate(() => scrollTo(0, 620)); await a.waitForTimeout(150); await shot(a, 'plan2'); await a.setViewportSize({width: 1100, height: 844}); await a.evaluate(() => scrollTo(0, 0)); await shot(a, 'wide'); await a.setViewportSize({width: 390, height: 844}); assert.ok(await tidy(a));
  await a.click('#b-me'); await shot(a, 'settings'); await a.click('#ds [data-close]');
  await a.evaluate(() => { navigator.share = async d => { window.shared = d.url; }; });
  await a.click('#b-share'); await a.waitForFunction(() => window.shared);
  const b = await phone('B', new URL(await a.evaluate(() => window.shared)).search);
  await b.waitForSelector('#t-todo'); await b.click('#t-todo'); await b.waitForSelector('.td input');
  await b.locator('.td input').first().check();
  await a.click('#t-todo'); await a.waitForFunction(() => document.querySelector('.td input').checked);
  await a.evaluate(() => navigator.serviceWorker.ready); await a.reload(); await a.waitForSelector('#t-pay'); await a.waitForTimeout(500);
  await a.context().setOffline(true); await a.reload(); await a.waitForSelector('#t-pay');
  await a.click('#t-pay'); await a.waitForSelector('.tot');
  await a.click('text=+ 쓴 돈 적기'); await a.fill('#q-name', '오프라인 커피'); await a.fill('#q-amt', '500'); await a.click('#q-go');
  await a.waitForSelector('text=오프라인 커피'); await shot(a, 'offline');
  await b.click('#t-pay'); assert.equal(await b.locator('text=오프라인 커피').count(), 0);
  await a.context().setOffline(false); await b.waitForSelector('text=오프라인 커피', {timeout: 40000});
  await a.click('#b-me'); await a.click('text=내보내기'); await a.click('#toast button');
  await b.waitForFunction(() => /아직 여행이 없어요/.test(document.getElementById('title').textContent));
  await b.click('#b-new'); await b.fill('#n-city', '후쿠오카'); await b.fill('#n-start', '2027-03-01'); await b.fill('#n-end', '2027-03-03'); await b.click('#n-go');
  await b.waitForFunction(() => /후쿠오카/.test(document.getElementById('title').textContent)); await b.click('#t-todo'); await b.waitForSelector('.td input'); await shot(b, 'new');
  await b.click('#b-me'); await b.setInputFiles('#ds input[type=file]', 'test/sample-trip.json'); await b.waitForFunction(() => document.querySelectorAll('#trips button').length === 2); await b.click('#t-info'); await shot(b, 'two'); assert.ok(await tidy(b));
  // a newer build comes out: the button in settings fetches it and the trip is still there
  const upd = async () => { await a.click('#b-me'); await a.click('text=업데이트 확인'); };
  await a.evaluate(() => document.querySelector('#ds').close()); await upd(); await a.waitForSelector('text=이미 최신 버전이에요'); await shot(a, 'update');
  await a.click('#ds [data-close]'); bump = true;
  await Promise.all([a.waitForEvent('load'), upd()]); await a.waitForSelector('#t-pay');
  assert.deepEqual((await a.evaluate(() => caches.keys())).filter(k => k.startsWith('app-')), ['app-nextversion1']);
  assert.match(await a.textContent('#title'), new RegExp(JSON.parse(readFileSync(FILE)).trips[0].name));
  bump = false; await a.reload(); await a.waitForSelector('#toast button:has-text("업데이트")');
  assert.deepEqual([...a.errs, ...b.errs], []);
});

test('a restaurant is shut: find another nearby and swap it in', async () => {
  const c = await phone('C'), here = {latitude: 33.6095, longitude: 130.4};
  await c.clock.setFixedTime(new Date('2027-03-01T18:30:00+09:00'));
  await c.click('#b-me'); await c.setInputFiles('#ds input[type=file]', 'test/sample-trip.json'); await c.waitForSelector('.pl');
  const names = () => c.locator('.nr h3').allTextContents();
  await c.click('.pl >> text=다른 식당 찾기'); await c.waitForSelector('.nr');
  assert.deepEqual(await names(), ['가까운 덮밥', '먼 우동', '아침 식당']); // from the shut place; closed today is left out, out of hours goes last
  assert.match(decodeURIComponent(await c.getAttribute('#ds a.p', 'href')), /query=지금 영업 중인 맛집$/);
  await c.context().grantPermissions(['geolocation']); await c.context().setGeolocation(here);
  await c.click('text=가까운 순으로 보기'); await c.waitForSelector('text=지금 있는 곳에서');
  assert.deepEqual(await names(), ['먼 우동', '가까운 덮밥', '아침 식당']); assert.equal(await c.locator('.nr .pr').first().textContent(), '60m');
  await shot(c, 'near'); assert.ok(await tidy(c));
  await c.locator('.nr >> text=일정 바꾸기').first().click(); await c.waitForSelector('.pl h3:has-text("먼 우동")'); await shot(c, 'swapped');
  await c.click('#toast button'); await c.waitForSelector('.pl h3:has-text("예시 라멘")'); assert.equal(await c.locator('.pl h3:has-text("먼 우동")').count(), 0);
  await c.click('#t-info'); await c.click('#s-eat .links button'); await c.waitForSelector('.nr'); assert.equal(await c.locator('.nr >> text=일정 바꾸기').count(), 0);
  await c.click('#ds [data-close]');
  // the same trip imported again only fills in missing places
  await c.locator('article:has-text("먼 우동") >> text=수정').click(); await c.fill('#e-geo', ''); await c.click('#e-go');
  await c.click('#b-me'); await c.setInputFiles('#ds input[type=file]', 'test/sample-trip.json'); await c.waitForSelector('text=식당 위치 1곳만 채웠어요');
  assert.deepEqual(c.errs, []);
});
test('importing a newer file swaps only the untouched old suggestions of that day', async () => {
  const j = JSON.parse(readFileSync('test/sample-trip.json')), D = '2027-03-02', put = async (p, o, n) => { await p.click('#b-me'); await p.setInputFiles('#ds input[type=file]', {name: n, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(o))}); };
  const pl = (id, time, name, sure = false) => ({id, trip: 'x', kind: 'plan', day: D, time, end: '', name, note: '', q: name, sure, ref: ''});
  j.items.push(pl('o1', '09:00', '옛 시장'), pl('o2', '11:00', '옛 신사'), pl('o3', '15:00', '옛 찻집'));
  const k = structuredClone(j), sg = {id: 'b1', fid: 'b1', trip: 'x', kind: 'move', city: '', name: '돌아오는 버스', note: '', when: '', q: '버스터미널', status: 'need', src: [{t: '버스 예약하기', u: 'https://example.com/'}]};
  k.items = k.items.filter(i => !['o1', 'o2', 'o3'].includes(i.id)).concat(sg, {...pl('v1', '08:50', '새 버스', true), fid: 'v1'}, {...pl('v2', '12:35', '복귀 버스', true), fid: 'v2', ref: 'b1'});
  k.changes = [{trip: 'x', day: D, drop: j.items.slice(-3).map(({day, time, name, note, sure}) => ({day, time, name, note, sure})), add: ['b1', 'v1', 'v2'], set: []}];
  const d = await phone('D'); await put(d, j, 'old.json'); await d.waitForSelector('#t-plan'); await d.click('#t-plan');
  const day = n => d.locator('.days button').nth(n).click(), names = async want => { await d.waitForFunction(w => JSON.stringify([...document.querySelectorAll('.pl h3')].map(e => e.textContent)) === w, JSON.stringify(want)); };
  await day(1); await d.waitForSelector('.pl h3:has-text("옛 신사")');
  await d.locator('.pl:has-text("옛 신사") >> text=수정').click(); await d.fill('#q-note', '직접 적은 메모'); await d.click('#q-go'); await d.waitForSelector('text=직접 적은 메모');
  await d.click('#t-pay'); await d.click('text=+ 쓴 돈 적기'); await d.fill('#q-name', '커피'); await d.fill('#q-amt', '500'); await d.click('#q-go'); await d.waitForSelector('.pay:has-text("커피")');
  await put(d, k, 'new.json'); await d.waitForSelector('text=3/2 일정을 새로 바꿨어요');
  await names(['새 버스', '옛 신사', '복귀 버스']);
  assert.equal(await d.locator('.pl:has-text("복귀 버스") .st').textContent(), '예약 필요'); assert.equal(await d.locator('.pl >> text=버스 예약하기').count(), 1);
  await d.click('#toast button'); await d.waitForSelector('.pl h3:has-text("옛 시장")'); await names(['옛 시장', '옛 신사', '옛 찻집']);
  await put(d, k, 'new.json'); await d.waitForSelector('.pl h3:has-text("새 버스")');
  await put(d, k, 'new.json'); await d.waitForSelector('text=이미 최신이에요'); await names(['새 버스', '옛 신사', '복귀 버스']);
  await day(0); await names(['예시 라멘', '오호리 공원']);
  await d.click('#t-pay'); assert.equal(await d.locator('.pay:has-text("커피")').count(), 1); assert.deepEqual(d.errs, []);
});

// Browser checks for the review fixes. Run with the Playwright MCP browser_run_code_unsafe tool
// against 'python3 -m http.server 8765' in this folder.
async (page) => {
  const R = {};
  // the local server allows caching; always load the current files
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const fresh = async (seed) => {
    await page.goto('http://localhost:8765/');
    await page.evaluate((s) => { localStorage.clear(); if (s) localStorage.setItem('angnav.courses.v1', JSON.stringify(s)); }, seed);
    await page.reload();
    await page.waitForTimeout(1200);
  };
  const box = async () => page.locator('#map').boundingBox();
  // 1. too-long warning survives the autosave
  const long = Array.from({ length: 900 }, (_, i) => ({ lat: 21.3 + (i % 2) * 0.0005, lon: -157.9 + i * 0.0003 }));
  await fresh([{ id: 'L', name: 'Long', points: long, turnDeg: 20, updated: 1 }]);
  await page.fill('#name', 'Long course');
  await page.waitForTimeout(1400);
  R.f1_status = await page.textContent('#status');
  R.f1_tooLongKept = R.f1_status.includes('Too long');
  // 2. edit then switch course within 1 s keeps the edit
  await fresh([{ id: 'A', name: 'A', points: [{ lat: 21.285, lon: -157.84 }, { lat: 21.285, lon: -157.805 }], turnDeg: 20, updated: 2 }]);
  let b = await box();
  await page.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.7);
  await page.waitForTimeout(400);
  await page.click('#open-courses');
  await page.click('#new');
  await page.waitForTimeout(1400);
  R.f2_editKept = await page.evaluate(() => JSON.parse(localStorage.getItem('angnav.courses.v1')).find(c => c.id === 'A').points.length === 3);
  // 3. double-tap zooms and adds no point
  await fresh([{ id: 'B', name: 'B', points: [{ lat: 21.285, lon: -157.84 }, { lat: 21.285, lon: -157.805 }], turnDeg: 20, updated: 3 }]);
  b = await box();
  const n0 = await page.$$eval('.mk', m => m.length);
  await page.mouse.dblclick(b.x + b.width * 0.5, b.y + b.height * 0.6);
  await page.waitForTimeout(900);
  R.f3_noPointOnDoubleTap = (await page.$$eval('.mk', m => m.length)) === n0;
  // 4. a tap west of 180 stores a wrapped longitude
  // one point just east of the date line; the map centres on it at zoom 14
  await fresh([{ id: 'C', name: 'C', points: [{ lat: -18, lon: -179.9995 }], turnDeg: 20, updated: 4 }]);
  b = await box();
  await page.mouse.click(b.x + b.width * 0.1, b.y + b.height * 0.5);
  await page.waitForTimeout(1400);
  R.f4_lon = await page.evaluate(() => JSON.parse(localStorage.getItem('angnav.courses.v1')).find(c => c.id === 'C').points.map(p => p.lon));
  R.f4_wrapped = R.f4_lon.length === 2 && Math.abs(R.f4_lon[1]) > 179.9 && Math.abs(R.f4_lon[1]) <= 180;
  return R;
}

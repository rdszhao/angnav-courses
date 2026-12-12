// Browser checks for the course maker. Run with the Playwright MCP browser_run_code_unsafe tool
// against 'python3 -m http.server 8765' in this folder, at a 390x844 viewport.
async (page) => {
  const R = {};
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const URL = 'http://localhost:8765/';
  const gpx = (pts) => ({ name: 'test.gpx', mimeType: 'application/gpx+xml',
    buffer: Buffer.from('<gpx><rte>' + pts.map(([a, b]) => `<rtept lat="${a}" lon="${b}"/>`).join('') + '</rte></gpx>') });
  const load = async (pts) => {
    await page.click('#open-courses');
    await page.setInputFiles('#file', gpx(pts));
    await page.waitForTimeout(500);
  };
  const tap = async (fx, fy) => { const b = await page.locator('#map').boundingBox(); await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy); };
  const legs = () => page.$$eval('#legs tr', r => r.length);
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(1000);

  // starts with the example, and keeps nothing in browser storage
  R.example = (await page.inputValue('#name')) === 'Example course' && (await legs()) === 3;
  await tap(0.3, 0.7); await page.waitForTimeout(450);
  R.tapAdds = (await legs()) === 4;
  await page.click('#undo'); await page.waitForTimeout(200);
  R.undo = (await legs()) === 3;
  await tap(0.3, 0.7); await page.waitForTimeout(450);
  R.nothingStored = await page.evaluate(() => localStorage.length === 0);
  await page.reload(); await page.waitForTimeout(1000);
  R.reloadForgets = (await page.inputValue('#name')) === 'Example course' && (await legs()) === 3;

  // copy gives the watch text
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URL.slice(0, -1) });
  await page.click('#copy');
  R.copy = (await page.evaluate(() => navigator.clipboard.readText())) === '21.28500,-157.84000;21.28500,-157.80500;21.24000,-157.77000;21.28000,-157.73000';

  // GPX import, then New course needs a second tap to clear it
  await load([[21.285, -157.84], [21.2851, -157.8225], [21.285, -157.805]]);
  R.importAllWaypoints = (await page.$$eval('.mk.wp', m => m.length)) === 1 && (await legs()) === 2;
  R.markerNames = (await page.$$eval('.leaflet-marker-icon', m => m.map(x => x.title).join())) === 'Start,Waypoint 1,Finish';
  await page.click('#open-courses'); await page.click('#new');
  R.newNeedsSecondTap = (await page.textContent('#new')).includes('Tap again') && (await legs()) === 2;
  await page.click('#new'); await page.waitForTimeout(200);
  R.newClears = (await page.$$eval('.mk', m => m.length)) === 0;

  // warnings: too close together, and too long for the setting
  await load([[21.285, -157.84], [21.285, -157.84]]);
  R.tooClose = (await page.isDisabled('#copy')) && (await page.textContent('#status')).includes('too close together');
  await load(Array.from({ length: 900 }, (_, i) => [21.3 + (i % 2) * 0.0005, -157.9 + i * 0.0003]));
  R.tooLong = (await page.isDisabled('#copy')) && (await page.textContent('#status')).includes('Too long');

  // over 150 waypoints: a note for small-memory watches; over 1,000 points: cut to the watch's waypoints
  await load(Array.from({ length: 200 }, (_, i) => [21.3, -157.8 + i * 0.0003]));
  R.smallNote = (await page.isVisible('#small-note')) && !(await page.isDisabled('#copy'));
  await load(Array.from({ length: 5000 }, (_, i) => [21.3 + (i % 2) * 0.0005, -157.9 + i * 0.0003]));
  R.thinned = (await page.textContent('#status')).includes('more points than the watch') && (await page.$$eval('.mk', m => m.length)) <= 501;

  // double-tap zooms without adding points; copy button stays on screen
  await load([[21.285, -157.84], [21.285, -157.805]]);
  const n0 = await page.$$eval('.mk', m => m.length);
  const b = await page.locator('#map').boundingBox();
  await page.mouse.dblclick(b.x + b.width * 0.5, b.y + b.height * 0.6); await page.waitForTimeout(800);
  R.doubleTap = (await page.$$eval('.mk', m => m.length)) === n0;
  const cb = await page.locator('#copy').boundingBox();
  R.copyVisible = cb.y + cb.height <= 844;

  R.all = Object.entries(R).filter(([k]) => k !== 'all').every(([, v]) => v === true);
  return R;
}

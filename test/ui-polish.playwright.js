// Browser checks for the polish fixes. Run with the Playwright MCP browser_run_code_unsafe tool
// against 'python3 -m http.server 8765' in this folder, at a 390x844 viewport.
async (page) => {
  const R = {};
  // the local server allows caching; always load the current files
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const URL = 'http://localhost:8765/';
  const two = [{ lat: 21.285, lon: -157.84 }, { lat: 21.285, lon: -157.805 }];
  const fresh = async (seed) => {
    await page.goto(URL);
    await page.evaluate((s) => { localStorage.clear(); if (s) localStorage.setItem('angnav.courses.v1', JSON.stringify(s)); }, seed);
    await page.reload();
    await page.waitForTimeout(1000);
  };
  const tap = async (fx, fy) => { const b = await page.locator('#map').boundingBox(); await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy); };
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('angnav.courses.v1') || '[]'));

  // g1: "Copied." does not survive a later edit
  await fresh([{ id: 'A', name: 'A', points: two, turnDeg: 20, updated: 1 }]);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URL.slice(0, -1) });
  await page.click('#copy');
  await tap(0.3, 0.7);
  await page.waitForTimeout(400);
  R.g1_copiedCleared = !(await page.textContent('#status')).startsWith('Copied');

  // g2: location button waits, and a late result does not land in another course
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok({ coords: { latitude: 21.3, longitude: -157.8, accuracy: 5 } }), 1500);
  });
  await fresh([{ id: 'B', name: 'B', points: two, turnDeg: 20, updated: 2 }]);
  await page.click('#here');
  R.g2_disabledWhileWaiting = await page.isDisabled('#here');
  await page.click('#open-courses');
  await page.click('#new');
  await page.waitForTimeout(2000);
  R.g2_newCourseEmpty = (await page.$$eval('.mk', m => m.length)) === 0;
  R.g2_enabledAfter = !(await page.isDisabled('#here'));

  // g3: copy blocked when the watch would reject the course
  await fresh([{ id: 'C', name: 'C', points: [two[0], { ...two[0] }], turnDeg: 20, updated: 3 }]);
  R.g3_copyDisabled = await page.isDisabled('#copy');
  R.g3_reason = (await page.textContent('#status')).includes('too close together');

  // g4: undo of the first edit returns to the example and leaves no saved copy
  await fresh(null);
  await tap(0.3, 0.7);
  await page.waitForTimeout(1500);
  await page.click('#undo');
  await page.waitForTimeout(1500);
  R.g4_backToExample = (await page.inputValue('#name')) === 'Example course' && !(await page.isHidden('#example-note'));
  R.g4_noSavedCopy = (await saved()).length === 0;

  // g5: the example cannot be deleted
  await page.click('#open-courses');
  R.g5_deleteUnavailable = (await page.isHidden('#delete')) || (await page.isDisabled('#delete'));
  await page.click('#close');

  // g6: grey bend dots are not draggable; turns are
  await fresh([{ id: 'D', name: 'D', points: [two[0], { lat: 21.28501, lon: -157.8225 }, two[1]], turnDeg: 20, updated: 4 }]);
  R.g6_bendFixed = await page.$eval('.mk.bend', m => !m.parentElement.classList.contains('leaflet-marker-draggable'));
  R.g6_endsDraggable = await page.$eval('.mk.end', m => m.parentElement.classList.contains('leaflet-marker-draggable'));

  // g7: a tapped point is stored at the watch's 5 decimals
  await fresh([{ id: 'E', name: 'E', points: two, turnDeg: 20, updated: 5 }]);
  await tap(0.4, 0.6);
  await page.waitForTimeout(1500);
  const e = (await saved()).find(c => c.id === 'E').points[2];
  R.g7_snapped = e && Number(e.lat.toFixed(5)) === e.lat && Number(e.lon.toFixed(5)) === e.lon;

  // g8: the copy button is on screen without scrolling
  const six = [[21.285,-157.84],[21.285,-157.805],[21.24,-157.77],[21.28,-157.73],[21.30,-157.70],[21.27,-157.66]].map(([lat, lon]) => ({ lat, lon }));
  await fresh([{ id: 'F', name: 'F', points: six, turnDeg: 20, updated: 6 }]);
  const cb = await page.locator('#copy').boundingBox();
  R.g8_copyVisible = cb.y + cb.height <= 844;

  R.all = Object.entries(R).filter(([k]) => k !== 'all').every(([, v]) => v === true);
  return R;
}

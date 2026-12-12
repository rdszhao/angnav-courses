# Angular Nav Courses

A phone web page for making courses for the [Angular Nav](https://github.com/rdszhao/angular-nav)
data field for Garmin watches. The field's code, and a guide to reading its screen, are in that
repository.

Open it at https://rdszhao.github.io/angnav-courses/ and add it to your home screen.

- Tap the map to add waypoints. Drag a point to move it, tap it to delete it.
- "Add at my position" adds a point where you stand.
- Every point is a waypoint, so you can set your own ideal line. The watch steers from each
  waypoint to the next. A grey dot is under 10 m from the point before it, and the watch skips it.
- "Open GPX file" imports a route, waypoints or a recorded track. A recorded track is reduced to its
  corners. A file of more than 1,000 points (more than the setting can hold) is cut to the waypoints
  the watch would keep. Files up to 100 MB are read.
- Over 150 waypoints, the page notes that watches with little memory will skip some of them.
- "Copy for watch" copies the course as `lat,lon;lat,lon;...`. Paste it into the field's Course
  setting in the Connect IQ app.

Nothing is saved: a course lasts only while the page is open, so copy it for the watch before you
leave. Nothing is sent to a server.

The waypoint rules in `js/geo.js` are a port of `source/Course.mc` in the data field. Run the tests
with `npm test` (Node 20 or later): `test/app.test.mjs` runs `js/app.js` against a small fake of
the page and Leaflet (`test/support/fake-page.mjs`); `test/ui.playwright.js` is for a real browser.

## License

MIT. See [LICENSE](LICENSE).

# Angular Nav Courses

A phone web page for making courses for the [Angular Nav](https://github.com/rdszhao/angular-nav)
data field for Garmin watches. The field's code, and a guide to reading its screen, are in that
repository.

Open it at https://rdszhao.github.io/angnav-courses/ and add it to your home screen.

- Tap the map to add waypoints. Drag a point to move it, tap it to delete it.
- Tap the course line to add a point on that leg. Undo takes back any edit.
- "Reverse" turns the course around: the finish becomes the start.
- "Search for a place" moves the map to a beach, bay or town (search by OpenStreetMap's Nominatim).
  The locate button on the map shows where you are without adding a point; "Add my position" adds
  a point where you stand.
- The leg table and total show kilometres, nautical miles or miles, the same choices as the
  watch's Units setting.
- Every point is a waypoint, so you can set your own ideal line. The watch steers from each
  waypoint to the next. A grey dot is under 10 m from the point before it, and the watch skips it.
- "Open GPX file" (in the Course menu) imports a route, waypoints or a recorded track. A recorded
  track is reduced to its corners. A file of more than 1,000 points (more than the setting can
  hold) is cut to the waypoints the watch would keep. Files up to 100 MB are read.
- Over 150 waypoints, the page notes that watches with little memory will skip some of them.
- "Copy for watch" copies the course as `lat,lon;lat,lon;...`. Paste it into the field's Course
  setting in the Connect IQ app.
- "Share link" sends a link that opens the same course, for the rest of the group. The course
  travels in the link itself (`#n=<name>&p=<points>`), so nothing is stored anywhere.

Nothing is saved: a course lasts only while the page is open, so copy it for the watch or share its
link before you leave. Nothing is sent to a server except place searches (to Nominatim) and map
tiles. The unit choice also lasts only while the page is open.

## Share links

`p` is the polyline algorithm used by Google's encoded polylines (5 decimals, the watch's
precision; deltas; zigzag; 5-bit chunks), with each 6-bit chunk written in the URL-safe base64
alphabet (`A-Z a-z 0-9 - _`) instead of as `chr(63 + chunk)`, so links need no escaping in chat
apps. `n` is the course name, URL-encoded. A link of more than 20,000 characters or 1,000 points,
or one that does not decode, says why and opens the example course (or keeps the one already open). Editing a course opened from a
link removes the link from the address bar, so a reload never brings back an older version.

## Place search

Searches wait for a 0.7 s pause in typing, need 3 characters, send at most one request a second and
cancel a request whose answer is no longer wanted. Note that Nominatim's usage policy asks clients
not to search as you type; to search only on Enter, remove the `input` handler's `search.type` call
in `js/app.js` (Enter and the keyboard's search key already call `search.submit`).

## Code and tests

- `js/geo.js` - the waypoint rules, a port of `source/Course.mc` in the data field. Change both
  together.
- `js/format.js` - the watch text, GPX import and the checks that stop a course going to the watch.
- `js/share.js` - share links; `js/units.js` - distance units; `js/edit.js` - insert on a leg and
  reverse; `js/search.js` - place search requests.
- `js/app.js` - the page.

Run the tests with `npm test` (Node 20 or later). `test/app.test.mjs` runs `js/app.js` against a
small fake of the page and Leaflet (`test/support/fake-page.mjs`); the other files test the modules.
`test/ui.playwright.js` is for a real browser: serve this folder with `python3 -m http.server 8765`
and run it with the Playwright MCP `browser_run_code_unsafe` tool at 390x844 and at 1280x800. It
answers place searches with a stub, so it sends nothing to Nominatim.

## License

MIT. See [LICENSE](LICENSE).

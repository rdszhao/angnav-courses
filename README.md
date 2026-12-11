# Angular Nav Courses

A phone web page for making courses for the Angular Nav data field (Garmin fenix 7X).

Open it at https://rdszhao.github.io/angnav-courses/ and add it to your home screen.

- Tap the map to add waypoints. Drag a point to move it, tap it to delete it.
- "Add at my position" adds a point where you stand.
- Every point is a waypoint, so you can set your own ideal line. The watch steers from each
  waypoint to the next. A grey dot is under 10 m from the point before it, and the watch skips it.
- "Open GPX file" imports a route, waypoints or a recorded track. A recorded track is reduced to its
  corners.
- "Copy for watch" copies the course as `lat,lon;lat,lon;...`. Paste it into the field's Course
  setting in the Garmin Connect app.

Courses are saved in this phone's browser only. Nothing is sent to a server.

The waypoint rules in `js/geo.js` are a port of `source/Course.mc` in the data field. Run the tests
with `npm test` (Node 20 or later).

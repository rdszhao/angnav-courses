# Angular Nav Courses

A phone web page for making courses for the Angular Nav data field (Garmin fenix 7X).

Open it at https://rdszhao.github.io/angnav-courses/ and add it to your home screen.

- Tap the map to add points. Drag a numbered point, S or F to move it. Tap any point to delete it.
  Grey dots stay put, so you can pan the map from them.
- "Add at my position" adds a point where you stand.
- Turns are shown exactly as the watch will use them: corners sharper than the turn angle
  (20 degrees by default) are numbered; grey dots are bends the watch steers straight past.
- "Open GPX file" imports a route or track and reduces it to its corners.
- "Copy for watch" copies the course as `lat,lon;lat,lon;...`. Paste it into the field's Course
  setting in the Garmin Connect app.

Courses are saved in this phone's browser only. Nothing is sent to a server.

The turn rule in `js/geo.js` is a port of `source/Course.mc` in the data field. Run the tests
with `npm test` (Node 20 or later).

// ---------- my location: the view goes to the phone's own position and stays with it. The position is sent nowhere; only the map pieces around it are loaded. claude.ai blocks location for pages, so there the button stays hidden
const GPS = { on: false, x: 0, y: 0, acc: 0, px: 0, py: 0, id: null, go: false, first: false, walk: false, fix: null };
const gpsKeep = v => { try { v ? localStorage.setItem('gps', '1') : localStorage.removeItem('gps'); } catch (e) { } };
function gpsUi() { $('gpsB').setAttribute('aria-pressed', GPS.on); $('gpsB').setAttribute('aria-label', GPS.on ? 'Stop following my location' : 'Follow my location'); $('gpsB').classList.toggle('busy', GPS.on && GPS.first); }
function gpsOff(note) { if (GPS.id != null) navigator.geolocation.clearWatch(GPS.id); Object.assign(GPS, { on: false, id: null, go: false, first: false }); gpsUi(); if (note) say(note, 5000); }
function gpsWatch() { if (GPS.id == null) GPS.id = navigator.geolocation.watchPosition(gpsGot, gpsErr, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }); }
function gpsOn() { Object.assign(GPS, { on: true, first: true, go: false, fix: null }); gpsUi(); say('Finding your location', 0); gpsWatch(); }
function gpsErr(e) {
  if (!GPS.on) return; if (e.code === 1) { gpsKeep(false); gpsOff('Location is not allowed. Allow it for this site in your browser’s settings, then tap again.'); }
  else if (GPS.first) say('Still looking for your location. It is quicker outdoors or near a window.', 6000);
}
function gpsGot(p) {
  if (!GPS.on || !ready) return; const { latitude: la, longitude: lo, accuracy: a } = p.coords, [x, y] = LCC.xy(la, lo); if (!inMap(x, y)) { gpsKeep(false); gpsOff('You are outside this map, which covers Korea and the seas around it.'); return; }
  if (GPS.fix && Math.hypot(x - GPS.fix[0], y - GPS.fix[1]) * 1000 < clamp(a * .35, 4, 40)) return;      // a resting phone jitters by some metres
  GPS.fix = [x, y]; GPS.acc = a; gpsAim(); if (cmp) return;
  const d = Math.hypot(GPS.x - S.x, GPS.y - S.y), far = GPS.first ? d > .3 : d > 2;
  if (GPS.first) say(a > 300 ? `Following you, but only to within about ${kmT(a / 1000)}` : 'Following your location', 4000);
  if (far) { place(GPS.x, GPS.y, S.walk); S.orb = null; nightHere(); M.x = S.x; M.y = S.y; M.z = Math.max(M.z, Math.min(zMax(), 9 / mapMin())); mapDraw(); }
  GPS.first = false; GPS.go = true; GPS.px = S.x; GPS.py = S.y; GPS.walk = S.walk; gpsUi(); ui(); wake();
}
function gpsAim() {      // on foot indoors the view waits on the nearest street
  let [x, y] = GPS.fix; if (S.walk && !inTown(x, y) && solid(x, y)) { const q = roadNear(x, y, 80); if (q) { x = q.x; y = q.y; } } GPS.x = x; GPS.y = y;
}
function gpsStep(dt, push) {      // before every step of the camera: true while it moves
  if (!GPS.on || GPS.first) return false;
  if (S.walk !== GPS.walk) { if (S.fly) { GPS.px = S.x; GPS.py = S.y; return false; } GPS.walk = S.walk; GPS.px = S.x; GPS.py = S.y; gpsAim(); GPS.go = true; }      // Walk and Fly keep following
  if (S.fly && S.fly.b.walk) { GPS.px = S.x; GPS.py = S.y; return false; }
  if (push || S.fly || S.orb || Math.hypot(S.x - GPS.px, S.y - GPS.py) > .0008) { gpsOff('Stopped following you. Tap the location button to come back.'); return false; }
  if (!GPS.go) return false; const dx = GPS.x - S.x, dy = GPS.y - S.y, k = 1 - Math.exp(-dt * 1.6); if (Math.hypot(dx, dy) < .0003) { GPS.go = false; return false; }
  S.x += dx * k; S.y += dy * k; GPS.px = S.x; GPS.py = S.y; return true;
}
$('gpsB').onclick = () => { if (GPS.on) { gpsKeep(false); gpsOff('Stopped following you.'); } else { gpsKeep(true); if (cmp) endCmp(); gpsOn(); } };
document.addEventListener('visibilitychange', () => { if (!GPS.on) return; if (document.hidden) { if (GPS.id != null) navigator.geolocation.clearWatch(GPS.id); GPS.id = null; } else gpsWatch(); });      // saves the battery
const gpsCan = () => { const p = document.permissionsPolicy || document.featurePolicy; return !self.claude && isSecureContext && 'geolocation' in navigator && (!p || !p.allowsFeature || p.allowsFeature('geolocation')); };
$('gpsB').hidden = !gpsCan();
const gpsStart = () => { let v = null; try { v = localStorage.getItem('gps'); } catch (e) { } if (v && gpsCan()) gpsOn(); };      // it was on last time: go straight there

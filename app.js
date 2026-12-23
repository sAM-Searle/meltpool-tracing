{
const $ = id => document.getElementById(id), KEY = 'meltpool-tracing', MIN_POINTS = 5;
const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
let state = null, ready = false, shownAt = 0, sending = false;

// state = {id, name, startedAt, index, clicks, done:[{image, seconds, clicks}]}
// clicks = every click on the current image: {x, y, t, undone}; undone clicks stay in the log.
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
const forget = () => { try { localStorage.removeItem(KEY); } catch {} };
const kept = () => state.clicks.filter(c => !c.undone);
const elapsed = () => Math.round((performance.now() - shownAt) / 10) / 100;
function show(id) { for (const s of ['intro', 'trace', 'thanks']) $(s).hidden = s !== id; scrollTo(0, 0); }

function draw() {
  const pts = kept().map(c => [c.x, c.y]), { width, height } = IMAGES[state.index];
  const scale = width / ($('stage').clientWidth || width), f = v => v.toFixed(2), seg = closedSpline(pts);
  $('overlay').setAttribute('viewBox', `0 0 ${width} ${height}`);
  $('curve').setAttribute('d', seg
    ? `M${pts[0].map(f)}` + seg.map(s => `C${s.slice(1).map(p => p.map(f)).join(' ')}`).join('') + 'Z'
    : pts.length ? 'M' + pts.map(p => p.map(f)).join('L') : '');
  $('dots').innerHTML = pts.map(p => `<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${f(4 * scale)}"/>`).join('');
  $('undo').disabled = !pts.length;
  $('confirm').disabled = !ready || pts.length < MIN_POINTS;
  $('hint').textContent = !ready ? 'Loading image…' : pts.length < MIN_POINTS
    ? `Start at the front of the melt pool and click along its boundary (at least ${MIN_POINTS} points).` : `${pts.length} points`;
}

function openImage() {
  if (state.index >= IMAGES.length) return finish();
  const im = IMAGES[state.index], photo = $('photo');
  show('trace'); ready = false;
  $('count').textContent = `Image ${state.index + 1} of ${IMAGES.length}`;
  $('confirm').textContent = state.index === IMAGES.length - 1 ? 'Confirm and finish' : 'Confirm and go to next';
  photo.width = im.width; photo.height = im.height; photo.style.height = 'auto'; photo.style.visibility = 'hidden';
  photo.onload = () => {
    photo.style.visibility = ''; ready = true;
    shownAt = performance.now() - 1000 * (state.clicks.at(-1)?.t || 0);   // carry on the clock after a reload
    draw();
    if (IMAGES[state.index + 1]) new Image().src = IMAGES[state.index + 1].file;
    else $('video').preload = 'auto';      // fetch the thank-you video during the last image
  };
  photo.onerror = () => { $('hint').textContent = 'The image did not load. Please reload the page.'; };
  photo.src = im.file;
  draw();
}

$('stage').addEventListener('click', e => {
  if (!ready) return;
  const box = $('photo').getBoundingClientRect(), im = IMAGES[state.index];
  const x = (e.clientX - box.left) / box.width * im.width, y = (e.clientY - box.top) / box.height * im.height;
  if (x < 0 || y < 0 || x > im.width || y > im.height) return;
  const last = kept().at(-1);
  if (e.detail > 1 && last && Math.hypot(x - last.x, y - last.y) < 3) return;   // second half of a double click
  state.clicks.push({ x: +x.toFixed(2), y: +y.toFixed(2), t: elapsed(), undone: false });
  store(); draw();
});
function undo() { const last = kept().at(-1); if (last) { last.undone = true; store(); draw(); } }
$('undo').addEventListener('click', undo);
addEventListener('keydown', e => {
  if (!$('trace').hidden && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
});
$('confirm').addEventListener('click', () => {
  if (!ready || kept().length < MIN_POINTS) return;
  ready = false;
  state.done.push({ image: IMAGES[state.index].id, seconds: elapsed(), clicks: state.clicks });
  state.clicks = []; state.index++; store(); openImage();
});
addEventListener('resize', () => { if (state && !$('trace').hidden) draw(); });

const payload = () => ({ id: state.id, name: state.name, startedAt: state.startedAt, screen: `${innerWidth}x${innerHeight}`, images: state.done });
async function finish() {
  if (sending) return;
  sending = true; show('thanks'); $('failed').hidden = true;
  $('endTitle').textContent = 'Saving your outlines…'; $('endText').textContent = 'Please keep this page open.';
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 45000);
  try {
    // A plain-text body avoids a CORS preflight, which Apps Script cannot answer.
    const r = await fetch(SCRIPT_URL, { method: 'POST', body: JSON.stringify(payload()), signal: stop.signal });
    const answer = await r.json();
    if (!answer.ok) throw new Error(answer.error || 'refused');
    forget();
    $('endTitle').textContent = 'Thank you!';
    $('endText').textContent = 'Your 6 outlines are saved. You can close this page.';
    $('video').hidden = false;
    $('video').play().catch(() => {});     // muted, so browsers allow it; the controls remain if one refuses
  } catch (err) {
    console.error(err);
    $('endTitle').textContent = 'Your outlines are not saved yet';
    $('endText').textContent = 'All 6 images are done and your clicks are still in this browser.';
    $('error').textContent = 'The connection to the results sheet failed. Please try again. If it keeps failing, download your results and send the file to the person who invited you.';
    $('failed').hidden = false;
  }
  clearTimeout(timer); sending = false; $('endTitle').focus();
}
$('retry').addEventListener('click', finish);
$('download').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(payload(), null, 1)], { type: 'application/json' }));
  a.download = `meltpool_tracing_${state.id}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('form').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('name').value.trim();
  if (!SCRIPT_URL || !name) return $('name').focus();
  state = { id: newId(), name, startedAt: new Date().toISOString(), index: 0, clicks: [], done: [] };
  store(); openImage();
});

if (!SCRIPT_URL) { $('setup').hidden = false; $('start').disabled = true; }
else {
  try { state = JSON.parse(localStorage.getItem(KEY)); } catch {}      // continue after an accidental reload
  if (state) openImage();
}
}

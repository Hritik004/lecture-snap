const btn = document.createElement('button');
btn.style.cssText = 'position:fixed;z-index:2147483647;padding:5px 11px;border:1px solid #ffffff33;border-radius:999px;background:#111827b3;color:#fff;font:500 12px/16px system-ui;backdrop-filter:blur(10px);box-shadow:0 2px 8px #0004;cursor:pointer;opacity:.8;transition:opacity .15s';
btn.onmouseenter = () => (btn.style.opacity = 1);
btn.onmouseleave = () => (btn.style.opacity = .8);
btn.textContent = '◉ Snap';
['click', 'mousedown', 'mouseup', 'dblclick', 'pointerdown', 'pointerup'].forEach(type =>
  btn.addEventListener(type, e => { e.stopPropagation(); if (type === 'click') snap(); }));

// YouTube puts "ytp-autohide" on the player while the title and progress bar are hidden
let player, flashing;
const observer = new MutationObserver(showWithControls);
function showWithControls() {
  // stays while the pointer is on it, or while it is showing the result of a snap
  const visible = !player?.classList.contains('ytp-autohide') || btn.matches(':hover') || flashing;
  btn.style.visibility = visible ? 'visible' : 'hidden';
}
btn.addEventListener('mouseleave', () => setTimeout(showWithControls, 100));

// Keep the button at the top-right corner of the video, in any view
function place() {
  const video = findVideo(), fs = document.fullscreenElement;
  const current = video?.closest('.html5-video-player');
  if (current !== player) {
    player = current;
    observer.disconnect();
    if (player) observer.observe(player, { attributes: true, attributeFilter: ['class'] });
  }
  const r = video?.getBoundingClientRect();
  const hidden = !r || r.bottom < 100 || r.top > innerHeight - 100 ||
    (fs && (['VIDEO', 'IFRAME'].includes(fs.tagName) || !fs.contains(video)));
  if (hidden) return btn.remove();
  const parent = fs || document.documentElement;
  if (btn.parentNode !== parent) parent.appendChild(btn);
  btn.style.top = `${Math.max(r.top + 56, 8)}px`;
  btn.style.right = `${Math.max(document.documentElement.clientWidth - r.right + 12, 8)}px`;
  showWithControls();
}
setInterval(place, 500);
addEventListener('scroll', place, true);
addEventListener('resize', place);
document.addEventListener('fullscreenchange', place);

// Alt+S also works
document.addEventListener('keydown', e => {
  if (e.altKey && e.code === 'KeyS' && findVideo()) { e.preventDefault(); snap(); }
}, true);

// The largest video on screen (skips thumbnails and previews)
function findVideo() {
  const area = v => v.clientWidth * v.clientHeight;
  return [...document.querySelectorAll('video')]
    .filter(v => v.readyState >= 2 && v.clientWidth > 300).sort((a, b) => area(b) - area(a))[0];
}

let busy = false;
async function snap() {
  const video = findVideo();
  if (!video || busy) return;
  busy = true;
  const time = new Date(video.currentTime * 1000).toISOString().slice(11, 19);
  const caption = `${document.title.replace(' - YouTube', '')}  @ ${time}`;
  try {
    const image = compose(video, 0, 0, video.videoWidth, video.videoHeight, caption);
    const res = await chrome.runtime.sendMessage({ type: 'add', image });
    if (res.error) throw new Error(res.error);
    flash(`✓ ${res.name}: ${res.count}`);
  } catch (err) {
    console.error('Lecture Snap:', err);
    flash(err.message === 'PDF finished' ? 'Finished: reopen it first' : 'Snap failed. Reload the page');
  }
  busy = false;
}

// Draws the frame with its title and timestamp underneath
function compose(source, sx, sy, sw, sh, caption) {
  const w = Math.round(sw), h = Math.round(sh); // full resolution, no downscaling
  const bar = Math.max(40, Math.round(w / 32));
  const c = document.createElement('canvas');
  c.width = w; c.height = h + bar;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
  g.fillStyle = '#000'; g.font = `${Math.round(bar * 0.45)}px system-ui`;
  g.fillText(caption, 12, h + bar * 0.67, w - 24);
  return { data: c.toDataURL('image/jpeg', 0.97).split(',')[1], w: c.width, h: c.height };
}

function flash(text) {
  btn.textContent = text;
  clearTimeout(flashing);
  flashing = setTimeout(() => { flashing = 0; btn.textContent = '◉ Snap'; showWithControls(); }, 1500);
  showWithControls();
}
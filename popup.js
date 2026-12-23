const $ = id => document.getElementById(id);
let connected = false;
async function send(msg) {
  const res = await chrome.runtime.sendMessage(msg);
  if (res.error) {
    if (msg.type !== 'state') await send({ type: 'state' }); // put the switches back to what is really set
    return ($('count').textContent = res.error);
  }
  findPdf(res);
  shots = res.count; isFinished = res.finished; hideConfirm();
  connected = res.connected;
  $('to-disk').checked = res.disk;
  $('to-drive').checked = res.wantsDrive;
  $('drive').textContent = connected ? 'Google Drive: on (click to disconnect)' : 'Connect Google Drive (optional)';
  $('docs').replaceChildren(...res.docs.map(d => new Option(d, d, false, d === res.name)));
  $('count').textContent = res.finished ? 'Finished. Reopen it to add pages.'
    : `${res.count} screenshot(s)` + (res.wantsDrive && !connected ? '. Drive is not connected: nothing uploads there yet'
      : res.disk || res.drive ? '' : '. Sync is off: kept in the browser only');
  for (const id of ['undo', 'finish', 'to-disk', 'to-drive']) $(id).disabled = res.finished;
  fromDrive = res.finished && res.wantsDrive && !res.disk;
  $('reopen').textContent = fromDrive ? `Reopen "${res.name}" from Google Drive` : 'Reopen a finished PDF';
}
$('docs').onchange = () => send({ type: 'select', name: $('docs').value });
$('create').onclick = () => { send({ type: 'select', name: $('name').value }); $('name').value = ''; };
for (const key of ['disk', 'drive'])
  $(`to-${key}`).onchange = e => send({ type: 'target', key, on: e.target.checked });
$('undo').onclick = () => send({ type: 'undo' });
$('finish').onclick = () => send({ type: 'finish' });
// Two-step delete: confirm first; unfinished screenshots also require typing the name
let shots = 0, isFinished = false;
const hideConfirm = () => { $('drive-confirm').hidden = true; $('confirm').hidden = true; $('delete').hidden = false; $('confirm-input').value = ''; };
$('delete').onclick = () => {
  const name = $('docs').value;
  const risky = shots > 0 && !isFinished;
  $('confirm-msg').textContent = risky
    ? `"${name}" has ${shots} unfinished screenshot(s) that will be permanently deleted. A PDF already saved on your device is not removed. Type the name to confirm.`
    : `Remove "${name}" from this list? A PDF already saved on your device is not removed.`;
  $('confirm-input').hidden = !risky;
  $('confirm-ok').disabled = risky;
  $('confirm').hidden = false; $('delete').hidden = true;
  (risky ? $('confirm-input') : $('confirm-cancel')).focus();
};
$('confirm-input').oninput = () => { $('confirm-ok').disabled = $('confirm-input').value.trim() !== $('docs').value; };
$('confirm-cancel').onclick = hideConfirm;
$('confirm-ok').onclick = () => { hideConfirm(); send({ type: 'delete' }); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && (!$('confirm').hidden || !$('drive-confirm').hidden)) { hideConfirm(); $('drive').hidden = false; } });
// Connecting is one click; disconnecting asks a second time
$('drive').onclick = () => {
  if (!connected) return send({ type: 'drive', on: true });
  $('drive-confirm').hidden = false; $('drive').hidden = true;
  $('drive-confirm-cancel').focus();
};
$('drive-confirm-cancel').onclick = () => { $('drive-confirm').hidden = true; $('drive').hidden = false; };
$('drive-confirm-ok').onclick = () => { $('drive').hidden = false; send({ type: 'drive', on: false }); };
// A finished drive-only PDF reopens straight from Drive; others are picked from disk
let fromDrive = false;
$('reopen').onclick = async () => {
  if (!fromDrive) return $('file').click();
  $('reopen').disabled = true;
  $('status').textContent = 'Reopening from Google Drive…';
  const error = await send({ type: 'reopen-drive' });
  $('status').textContent = error ? '' : 'Reopened. Keep snapping.';
  $('reopen').disabled = false;
};
// Look the file up beforehand, so opening happens directly on the click
// Drive-only PDFs (or ones with no local file to open) are viewed in Google Drive
let pdfId;
async function findPdf({ name, disk, drive }) {
  pdfId = undefined;
  $('view').disabled = true;
  const items = drive && !disk ? [] : await chrome.downloads.search({
    filenameRegex: `YouTube_Lecture_Snaps[\\\\/]${name}\\.pdf$`, orderBy: ['-startTime']
  });
  pdfId = items.find(i => i.state === 'complete' && i.exists)?.id;
  const viaDrive = pdfId === undefined && drive;
  $('view').disabled = pdfId === undefined && !viaDrive;
  $('view').title = viaDrive ? 'Opens the copy in Google Drive' : pdfId === undefined ? 'No saved file found yet' : '';
}
$('view').onclick = () => pdfId === undefined ? send({ type: 'view' }) : chrome.downloads.open(pdfId);
send({ type: 'state' });
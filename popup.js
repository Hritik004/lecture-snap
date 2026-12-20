const $ = id => document.getElementById(id);
let driveOn = false;
async function send(msg) {
  const res = await chrome.runtime.sendMessage(msg);
  if (res.error) return ($('count').textContent = res.error);
  findPdf(res.name);
  shots = res.count; isFinished = res.finished; hideConfirm();
  driveOn = res.drive;
  $('drive').textContent = driveOn ? 'Google Drive: on (click to disconnect)' : 'Connect Google Drive (optional)';
  $('docs').replaceChildren(...res.docs.map(d => new Option(d, d, false, d === res.name)));
  $('count').textContent = res.finished ? 'Finished. Reopen it to add pages.' : `${res.count} screenshot(s)`;
  for (const id of ['undo', 'finish']) $(id).disabled = res.finished;
}
$('docs').onchange = () => send({ type: 'select', name: $('docs').value });
$('create').onclick = () => { send({ type: 'select', name: $('name').value }); $('name').value = ''; };
$('undo').onclick = () => send({ type: 'undo' });
$('finish').onclick = () => send({ type: 'finish' });
// Two-step delete: confirm first; unfinished screenshots also require typing the name
let shots = 0, isFinished = false;
const hideConfirm = () => { $('confirm').hidden = true; $('delete').hidden = false; $('confirm-input').value = ''; };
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
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('confirm').hidden) hideConfirm(); });
$('drive').onclick = () => send({ type: 'drive', on: !driveOn });
$('reopen').onclick = () => $('file').click();
// Look the file up beforehand, so opening happens directly on the click
let pdfId;
async function findPdf(name) {
  pdfId = undefined;
  $('view').disabled = true;
  const items = await chrome.downloads.search({
    filenameRegex: `YouTube_Lecture_Snaps[\\\\/]${name}\\.pdf$`, orderBy: ['-startTime']
  });
  pdfId = items.find(i => i.state === 'complete' && i.exists)?.id;
  $('view').disabled = pdfId === undefined;
  $('view').title = pdfId === undefined ? 'No saved file found yet' : '';
}
$('view').onclick = () => chrome.downloads.open(pdfId);
send({ type: 'state' });

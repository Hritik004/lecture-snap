const FOLDER = 'YouTube_Lecture_Snaps'; // same folder name on disk and in Drive

// Storage: docs = [names], active = name, "shot|<doc>|<time>" = image
async function state() {
  const all = await chrome.storage.local.get(null);
  const docs = all.docs || ['My Notes'];
  const active = all.active || docs[0];
  const keys = Object.keys(all).filter(k => k.startsWith(`shot|${active}|`)).sort();
  return { all, docs, active, keys };
}

// Minimal PDF writer: one JPEG per page
function makePdf(shots) {
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  const obj = (id, body) => { offsets[id] = pdf.length; pdf += `${id} 0 obj\n${body}\nendobj\n`; };
  const stream = (dict, data) => `<<${dict} /Length ${data.length}>>\nstream\n${data}\nendstream`;
  obj(1, '<</Type /Catalog /Pages 2 0 R>>');
  obj(2, `<</Type /Pages /Count ${shots.length} /Kids [${shots.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  shots.forEach(({ data, w, h }, i) => {
    const p = 3 + i * 3;
    obj(p, `<</Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources <</XObject <</I ${p + 2} 0 R>>>> /Contents ${p + 1} 0 R>>`);
    obj(p + 1, stream('', `q ${w} 0 0 ${h} 0 0 cm /I Do Q`));
    obj(p + 2, stream(`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, atob(data)));
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<</Size ${offsets.length} /Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return pdf;
}

async function savePdf() {
  const { all, active, keys } = await state();
  if (!keys.length) return;
  await chrome.downloads.setUiOptions({ enabled: false }); // no popup over the video
  const pdf = makePdf(keys.map(k => all[k]));
  const id = await chrome.downloads.download({
    url: 'data:application/pdf;base64,' + btoa(pdf),
    filename: `${FOLDER}/${active}.pdf`,
    conflictAction: 'overwrite',
    saveAs: false
  });
  setTimeout(() => chrome.downloads.setUiOptions({ enabled: true }), 3000);
  return { id, pdf };
}

// ---- Google Drive (scope drive.file: the extension only sees what it created)
async function drive(url, opts = {}, retry = true) {
  const token = await chrome.identity.getAuthToken({ interactive: false }).then(r => r.token ?? r);
  const res = await fetch(url, { ...opts, headers: { ...opts.headers, Authorization: `Bearer ${token}` } });
  if (res.status === 401 && retry) { // expired token: drop it and try once more
    await chrome.identity.removeCachedAuthToken({ token });
    return drive(url, opts, false);
  }
  if (!res.ok) throw new Error(`Drive ${res.status}`);
  return res.json();
}

const find = async q => (await drive('https://www.googleapis.com/drive/v3/files?fields=files(id)&q=' +
  encodeURIComponent(q + ' and trashed=false'))).files[0]?.id;

// Finds or creates the Drive folder, then creates or replaces <name>.pdf inside it
async function uploadToDrive(name, pdf) {
  const bytes = Uint8Array.from(pdf, c => c.charCodeAt(0));
  const folder = await find(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder'`) ||
    (await drive('https://www.googleapis.com/drive/v3/files', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' })
    })).id;
  const file = await find(`name='${name}.pdf' and '${folder}' in parents`);
  if (file) {
    await drive(`https://www.googleapis.com/upload/drive/v3/files/${file}?uploadType=media`,
      { method: 'PATCH', headers: { 'Content-Type': 'application/pdf' }, body: bytes });
  } else {
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify({ name: `${name}.pdf`, parents: [folder] })], { type: 'application/json' }));
    form.append('file', new Blob([bytes], { type: 'application/pdf' }));
    await drive('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', { method: 'POST', body: form });
  }
}

// Drive uploads run one at a time, in the background, so snapping never waits on them
let driveQueue = Promise.resolve();
const syncDrive = (name, pdf) => (driveQueue = driveQueue.catch(() => {}).then(() => uploadToDrive(name, pdf)));
const syncQuietly = (name, r, on) => on && r && syncDrive(name, r.pdf).catch(e => console.error('Lecture Snap Drive:', e));

// Delete the images only after the PDF is safely on disk
async function finish() {
  const { all, active, keys } = await state();
  if (!keys.length) throw new Error('No screenshots to finish');
  const { id, pdf } = await savePdf();
  let item;
  do {
    await new Promise(r => setTimeout(r, 300));
    [item] = await chrome.downloads.search({ id });
  } while (item?.state === 'in_progress');
  if (item?.state !== 'complete') throw new Error('PDF not saved. Images kept. Close the PDF and retry');
  try { if (all.driveOn) await syncDrive(active, pdf); }
  catch (e) { throw new Error(`Saved to disk, but Drive upload failed (${e.message}). Images kept. Retry`); }
  await chrome.storage.local.set({ finished: [...(all.finished || []), active] });
  await chrome.storage.local.remove(keys);
}

async function handle(msg, sender) {
  let { all, docs, active, keys } = await state();
  const finished = all.finished || [];
  if (msg.type === 'add') {
    if (finished.includes(active)) throw new Error('PDF finished');
    await chrome.storage.local.set({ docs, active, [`shot|${active}|${Date.now()}`]: msg.image });
    syncQuietly(active, await savePdf(), all.driveOn);
  } else if (msg.type === 'select') {
    const name = msg.name.replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').trim();
    if (name) {
      // same name in another case would overwrite the same file
      const match = docs.find(d => d.toLowerCase() === name.toLowerCase());
      if (!match) docs.push(name);
      await chrome.storage.local.set({ docs, active: match || name });
    }
  } else if (msg.type === 'undo' && keys.length) {
    await chrome.storage.local.remove(keys.at(-1));
    syncQuietly(active, await savePdf(), all.driveOn); // if it was the only shot, the old file stays until the next snap
  } else if (msg.type === 'drive') {
    // Optional: Drive stays off (disk only) until the user connects it
    if (msg.on) await chrome.identity.getAuthToken({ interactive: true }); // sign-in prompt
    else await chrome.identity.clearAllCachedAuthTokens?.();
    await chrome.storage.local.set({ driveOn: !!msg.on });
  } else if (msg.type === 'finish') {
    await finish();
  } else if (msg.type === 'delete') {
    // Forgets the name and its stored images; the PDF file on disk is not touched
    const rest = docs.filter(d => d !== active);
    if (!rest.length) rest.push('My Notes');
    await chrome.storage.local.remove([...keys, `drive|${active}`]);
    await chrome.storage.local.set({ docs: rest, active: rest[0], finished: finished.filter(d => d !== active) });
  } else if (msg.type === 'reopened') {
    if (!docs.includes(msg.name)) docs.push(msg.name);
    await chrome.storage.local.set({ docs, active: msg.name, finished: finished.filter(d => d !== msg.name) });
  }
  const s = await state();
  return { docs: s.docs, name: s.active, count: s.keys.length, finished: (s.all.finished || []).includes(s.active), drive: !!s.all.driveOn };
}

// Run requests one at a time so quick snaps don't collide
let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  queue = queue.then(() => handle(msg, sender)).then(reply, e => reply({ error: e.message }));
  return true;
});

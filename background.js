const FOLDER = 'YouTube_Lecture_Snaps'; // same folder name on disk and in Drive

// Storage: docs = [names], active = name, "shot|<doc>|<time>" = image,
// sync = {name: {disk, drive}}, driveOn = Google account connected
async function state() {
  const all = await chrome.storage.local.get(null);
  const docs = all.docs || ['My Notes'];
  const active = all.active || docs[0];
  const keys = Object.keys(all).filter(k => k.startsWith(`shot|${active}|`)).sort();
  return { all, docs, active, keys };
}

// Where one PDF is saved. Both switches are on by default; Drive uploads only once an account is connected
const targets = (all, name) => {
  const wantsDrive = all.sync?.[name]?.drive ?? true;
  return { disk: all.sync?.[name]?.disk ?? true, wantsDrive, drive: !!all.driveOn && wantsDrive };
};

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

// Chrome's download bubble stays hidden until the file is fully written (not just for a fixed time)
let uiHolds = 0;
const holdUi = async () => { if (uiHolds++ === 0) await chrome.downloads.setUiOptions({ enabled: false }); };
const releaseUi = () => setTimeout(() => {
  if (--uiHolds <= 0) { uiHolds = 0; chrome.downloads.setUiOptions({ enabled: true }).catch(() => {}); }
}, 2000);
const showDownloadsAgain = () => chrome.downloads.setUiOptions({ enabled: true }).catch(() => {});
chrome.runtime.onStartup.addListener(showDownloadsAgain);
chrome.runtime.onInstalled.addListener(showDownloadsAgain);

async function waitForDownload(id) {
  for (let i = 0; i < 200; i++) { // up to ~60 s
    const [item] = await chrome.downloads.search({ id });
    if (!item || item.state !== 'in_progress') return item;
    await new Promise(r => setTimeout(r, 300));
  }
}

async function saveToDisk(name, pdf) {
  await holdUi(); // no popup over the video
  try {
    const id = await chrome.downloads.download({
      url: 'data:application/pdf;base64,' + btoa(pdf),
      filename: `${FOLDER}/${name}.pdf`,
      conflictAction: 'overwrite',
      saveAs: false
    });
    waitForDownload(id).catch(() => {}).finally(releaseUi);
    return id;
  } catch (e) { releaseUi(); throw e; }
}

// Writes the current PDF to whichever places are switched on for it
async function update() {
  const { all, docs, active, keys } = await state();
  const to = targets(all, active);
  // never write a PDF for a deleted or empty name
  if (!keys.length || !docs.includes(active) || !(to.disk || to.drive)) return;
  const pdf = makePdf(keys.map(k => all[k]));
  if (to.drive) syncDrive(active, pdf).catch(e => console.error('Lecture Snap Drive:', e));
  if (to.disk) await saveToDisk(active, pdf);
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
  return opts.raw ? res.arrayBuffer() : res.json();
}

const find = async q => (await drive('https://www.googleapis.com/drive/v3/files?fields=files(id)&q=' +
  encodeURIComponent(q + ' and trashed=false'))).files[0]?.id;

const findFolder = () => find(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder'`);

// The Drive file for a PDF, looked up after any upload still in progress
async function findInDrive(name) {
  await driveQueue.catch(() => {});
  const folder = await findFolder();
  return folder && find(`name='${name}.pdf' and '${folder}' in parents`);
}

async function viewInDrive(name) {
  const file = await findInDrive(name);
  if (!file) throw new Error('Not in Drive yet. Snap once, then try again');
  await chrome.tabs.create({ url: `https://drive.google.com/file/d/${file}/view` });
}

// Downloads a finished PDF from Drive and restores its pages, so snapping can continue
async function reopenFromDrive(name, finished) {
  const file = await findInDrive(name);
  if (!file) throw new Error(`"${name}.pdf" was not found in Drive`);
  const bytes = new Uint8Array(await drive(`https://www.googleapis.com/drive/v3/files/${file}?alt=media`, { raw: true }));
  let pdf = '';
  for (let i = 0; i < bytes.length; i += 0x8000) pdf += String.fromCharCode(...bytes.subarray(i, i + 0x8000));

  // reads the JPEG pages back out, the same way reopen.js does for a file from disk
  const header = /\/Subtype \/Image \/Width (\d+) \/Height (\d+)[^>]*\/Length (\d+)>>\nstream\n/g;
  const shots = {}, start = Date.now();
  let m, i = 0;
  while ((m = header.exec(pdf))) {
    shots[`shot|${name}|${start + i++}`] = { data: btoa(pdf.substr(header.lastIndex, +m[3])), w: +m[1], h: +m[2] };
    header.lastIndex += +m[3];
  }
  if (!i) throw new Error('The Drive file is not an unedited Lecture Snap PDF');
  await chrome.storage.local.set({ ...shots, finished: finished.filter(d => d !== name) });
}

// Finds or creates the Drive folder, then creates or replaces <name>.pdf inside it
async function uploadToDrive(name, pdf) {
  const bytes = Uint8Array.from(pdf, c => c.charCodeAt(0));
  const folder = await findFolder() ||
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
// Removes this extension's download entries for a PDF (they hold a copy of it). Files stay on disk
async function forgetDownloads(name) {
  const items = await chrome.downloads.search({ filenameRegex: `${FOLDER}[\\\\/]${name}\\.pdf$`, limit: 0 });
  for (const item of items)
    if (item.byExtensionId === chrome.runtime.id) await chrome.downloads.erase({ id: item.id });
}

// Clears a finished PDF from the browser. The "purge" note survives a crash, so it always completes
async function purge() {
  const { purge: job } = await chrome.storage.local.get('purge');
  if (!job) return;
  await chrome.storage.local.remove(job.keys);
  if (Object.keys(await chrome.storage.local.get(job.keys)).length) throw new Error('Cache not cleared. Retry');
  await forgetDownloads(job.name);
  await chrome.storage.local.remove('purge');
}

// Delete the images only after the PDF is safely in every place that is switched on
async function finish() {
  const { all, active, keys } = await state();
  if (!keys.length) throw new Error('No screenshots to finish');
  const to = targets(all, active);
  if (!to.disk && !to.drive) throw new Error('Turn on Disk or Drive sync first. Images kept');
  const pdf = makePdf(keys.map(k => all[k]));
  if (to.disk) {
    const id = await saveToDisk(active, pdf);
    let item;
    do {
      await new Promise(r => setTimeout(r, 300));
      [item] = await chrome.downloads.search({ id });
    } while (item?.state === 'in_progress');
    if (item?.state !== 'complete') throw new Error('PDF not saved. Images kept. Close the PDF and retry');
  }
  if (to.drive) {
    try { await syncDrive(active, pdf); }
    catch (e) { throw new Error(`${to.disk ? 'Saved to disk, but ' : ''}Drive upload failed (${e.message}). Images kept. Retry`); }
  }
  await chrome.storage.local.set({ finished: [...(all.finished || []), active], purge: { name: active, keys } });
  await purge();
}

async function handle(msg, sender) {
  await purge(); // completes a cleanup that was interrupted
  let { all, docs, active, keys } = await state();
  const finished = all.finished || [];
  if (msg.type === 'add') {
    if (finished.includes(active)) throw new Error('PDF finished');
    await chrome.storage.local.set({ docs, active, [`shot|${active}|${Date.now()}`]: msg.image });
    await update();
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
    await update(); // if it was the only shot, the old file stays until the next snap
  } else if (msg.type === 'drive') {
    // Optional: Drive stays off (disk only) until the user connects it
    // Only the switch changes here: connecting or disconnecting never writes or uploads any PDF
    if (msg.on) await chrome.identity.getAuthToken({ interactive: true }); // sign-in prompt
    else await chrome.identity.clearAllCachedAuthTokens?.();
    await chrome.storage.local.set({ driveOn: !!msg.on });
  } else if (msg.type === 'target' && !finished.includes(active)) {
    // Per-PDF switch: takes effect from the next snap, undo or finish
    const choice = { [msg.key]: !!msg.on };
    if (msg.key === 'drive' && msg.on && !all.driveOn) {
      await chrome.identity.getAuthToken({ interactive: true });
      await chrome.storage.local.set({ driveOn: true });
    }
    await chrome.storage.local.set({ sync: { ...all.sync, [active]: { ...all.sync?.[active], ...choice } } });
  } else if (msg.type === 'view') {
    await viewInDrive(active);
  } else if (msg.type === 'reopen-drive' && finished.includes(active)) {
    if (!all.driveOn) throw new Error('Connect Google Drive first');
    await reopenFromDrive(active, finished);
  } else if (msg.type === 'finish') {
    await finish();
  } else if (msg.type === 'delete') {
    // Forgets the name and its stored images; the PDF file on disk is not touched
    const rest = docs.filter(d => d !== active);
    if (!rest.length) rest.push('My Notes');
    const sync = { ...all.sync };
    delete sync[active];
    await chrome.storage.local.remove([...keys, `drive|${active}`]);
    await chrome.storage.local.set({ sync });
    await chrome.storage.local.set({ docs: rest, active: rest[0], finished: finished.filter(d => d !== active) });
  } else if (msg.type === 'reopened') {
    if (!docs.includes(msg.name)) docs.push(msg.name);
    await chrome.storage.local.set({ docs, active: msg.name, finished: finished.filter(d => d !== msg.name) });
  }
  const s = await state();
  return { docs: s.docs, name: s.active, count: s.keys.length, finished: (s.all.finished || []).includes(s.active),
    connected: !!s.all.driveOn, ...targets(s.all, s.active) };
}

// Run requests one at a time so quick snaps don't collide
let queue = Promise.resolve().then(purge).catch(e => console.error('Lecture Snap:', e));
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  queue = queue.then(() => handle(msg, sender)).then(reply, e => reply({ error: e.message }));
  return true;
});
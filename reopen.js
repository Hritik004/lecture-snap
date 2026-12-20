const file = document.getElementById('file');
const status = text => (document.getElementById('status').textContent = text);

file.onchange = () => {
  const f = file.files[0];
  if (!f) return;
  status('Reopening…');
  const reader = new FileReader();
  reader.onload = () => restore(f.name, reader.result).catch(e => status(e.message));
  reader.readAsBinaryString(f);
  file.value = ''; // lets the same file be picked again
};

// Reads the JPEG pages back out of a PDF made by Lecture Snap
async function restore(fileName, pdf) {
  const name = fileName.replace(/\.pdf$/i, '').replace(/ \(\d+\)$/, '')
    .replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').trim();
  const header = /\/Subtype \/Image \/Width (\d+) \/Height (\d+)[^>]*\/Length (\d+)>>\nstream\n/g;
  const pages = [];
  let m;
  while ((m = header.exec(pdf))) {
    const data = pdf.substr(header.lastIndex, +m[3]);
    pages.push({ data: btoa(data), w: +m[1], h: +m[2] });
    header.lastIndex += +m[3];
  }
  if (!name || !pages.length) throw new Error('This is not an unedited Lecture Snap PDF.');

  const all = await chrome.storage.local.get(null);
  const doc = (all.docs || []).find(d => d.toLowerCase() === name.toLowerCase()) || name;
  if (Object.keys(all).some(k => k.startsWith(`shot|${doc}|`)))
    throw new Error(`"${doc}" is already open. Select it in the popup.`);

  const start = Date.now() - pages.length;
  await chrome.storage.local.set(Object.fromEntries(pages.map((p, i) => [`shot|${doc}|${start + i}`, p])));
  const res = await chrome.runtime.sendMessage({ type: 'reopened', name: doc });
  if (res.error) throw new Error(res.error);
  status(`Reopened "${doc}" with ${pages.length} page(s). Keep snapping.`);
  send({ type: 'state' });
}

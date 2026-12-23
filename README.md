<p align="center">
  <img src="icon128.png" alt="Lecture Snap logo" width="128" height="128">
</p>

<h1 align="center">Lecture Snap</h1>

<p align="center">
  Snap lecture slides from YouTube videos straight into one running PDF.<br>
  Saved on your device, in Google Drive, or both.
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-3730a3">
  <img alt="Version" src="https://img.shields.io/badge/version-2.5-3730a3">
  <img alt="Platform" src="https://img.shields.io/badge/Chrome-extension-3730a3">
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-none-3730a3">
</p>

---

## What it does

Watching a recorded lecture and want the slides? Lecture Snap adds a **◉ Snap** button to the corner of any YouTube video. Each click (or **Alt+S**) captures the current frame at full resolution, labels it with the video title and timestamp, and appends it as a new page in a PDF you name yourself, such as *Gen AI* or *Linear Algebra*.

When you're done, press **Finish PDF**. You get a single, ordered PDF of your notes, with no copy-pasting screenshots into a document.

## Features

- **One-click capture**: a floating **◉ Snap** button sits on the video's top-right corner, in normal, theater and fullscreen views.
- **Keyboard shortcut**: press **Alt+S** while watching.
- **Full-resolution frames**: no downscaling, saved as high-quality JPEG (97%).
- **Captions on every page**: the video title and `HH:MM:SS` timestamp are printed under each slide, so you can find the moment again.
- **Multiple PDFs**: keep separate notebooks for different courses and switch between them from the popup.
- **Autosave**: the PDF is updated after every snap, on disk, in Drive or both.
- **Sync switches for each PDF**: turn **Sync to disk** and **Sync to Google Drive** on or off separately. Both are on by default.
- **Undo**: remove the last screenshot if you captured the wrong frame.
- **Reopen finished PDFs**: load a PDF made by Lecture Snap and keep adding pages to it.
- **Reopen from Drive**: a finished drive-only PDF reopens straight from Google Drive, with no download.
- **Stays out of the way**: the Snap button shows and hides with YouTube's own controls. **Alt+S** works either way.
- **Clean finish**: finishing removes that PDF's screenshots and download history entries from the browser.
- **Optional Google Drive sync**: PDFs go to a `YouTube_Lecture_Snaps` folder in your Drive. Drive-only PDFs can be viewed from the popup.
- **Safe deletion**: two-step confirmation, and unfinished screenshots require typing the name to confirm. Deleting a name never removes a PDF already saved on your device or in Drive.
- **Light and dark popup** that follows your system theme.
- **Zero dependencies**: plain JavaScript with a small built-in PDF writer. No build step.

## Installation

Lecture Snap is not on the Chrome Web Store, so you load it as an unpacked extension.

1. Download or clone this folder.
2. Open `chrome://extensions` in Chrome (or any Chromium browser such as Edge, Brave or Arc).
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select the `lecture-snap` folder.
5. Pin the extension from the puzzle-piece menu so the popup is one click away.

## Usage

1. Click the Lecture Snap icon and create a PDF under **New PDF** (for example, `Gen AI`).
2. Open a YouTube lecture and play it.
3. Press **◉ Snap** or **Alt+S** whenever a slide you want appears. A short toast confirms it, such as `✓ Gen AI: 7`.
4. Open the popup to check progress:
   - **View PDF** opens the saved file, or the Drive copy (see [Sync options](#sync-options)).
   - **Remove last screenshot** undoes the previous snap.
   - **Finish PDF** writes the final PDF to every place that is switched on, then clears it from the browser.
5. Find your files in `YouTube_Lecture_Snaps/<name>.pdf`, under your browser's download folder or in your Drive.

To add more pages to a finished PDF, select it in the popup. Snaps are rejected until you reopen it.

- **Drive-only PDF:** click **Reopen "name" from Google Drive**. Nothing needs downloading.
- **Any other PDF:** click **Reopen a finished PDF** and pick the file from your disk.

This only works on unedited PDFs created by Lecture Snap.

> **Tip:** If a snap fails with "Snap failed. Reload the page", refresh the YouTube tab. This usually happens right after installing or updating the extension.

## Sync options

Each PDF has two switches in the popup. Both are on by default.

| Disk | Drive | After each snap | View PDF opens |
| --- | --- | --- | --- |
| On | On | Both copies are updated | The disk file, or the Drive copy if there is no local file to open |
| On | Off | Only the disk file is updated | The disk file |
| Off | On | Only the Drive copy is updated | The Drive copy |
| Off | Off | Pages stay in the browser only | An older disk file, if there is one |

- A change applies from the next snap, removal or finish. It does not delete or upload anything by itself.
- To keep a new PDF off your disk, turn **Sync to disk** off before the first snap.
- If you delete the disk file while disk sync is off, it is not recreated. Turn disk sync on again and the next snap writes all the pages.
- **Finish PDF** needs at least one place to save to. The switches are locked once a PDF is finished.

## Google Drive sync (optional)

The Drive switch is on by default, but **nothing is uploaded until you connect your account**. Click **Connect Google Drive (optional)** in the popup to sign in. Uploads then happen in the background, so snapping never waits on the network. Click the button again to disconnect.

> **Note:** While Drive is not connected, **Finish PDF** saves to disk only and then clears the screenshots. Connect first if you want a Drive copy.

The extension uses the narrow `drive.file` scope, so it can only see files and folders it created itself. It cannot read the rest of your Drive.

### Setting up your own OAuth client

To use Drive sync with your own copy of the extension, supply your own client ID:

1. In the [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Google Drive API**.
2. Configure the OAuth consent screen and add the scope `https://www.googleapis.com/auth/drive.file`.
3. Create an **OAuth client ID** of type **Chrome extension**, using your extension's ID from `chrome://extensions`.
4. Replace the `client_id` value in `manifest.json` with your client ID:

   ```json
   "oauth2": {
     "client_id": "YOUR_CLIENT_ID.apps.googleusercontent.com",
     "scopes": ["https://www.googleapis.com/auth/drive.file"]
   }
   ```
5. Reload the extension.

Local saving works without any of this.

## Permissions

| Permission | Why it's needed |
| --- | --- |
| `storage`, `unlimitedStorage` | Hold screenshots and sync settings. Slides at full resolution add up quickly. |
| `downloads`, `downloads.open`, `downloads.ui` | Save the PDF to disk, open it from the popup, hide the download bubble, and clear download history entries on finish. |
| `identity` | Google sign-in for the optional Drive backup. |
| `https://www.youtube.com/*` | Add the Snap button and read frames from the video. |
| `https://www.googleapis.com/*` | Upload to Google Drive and find the Drive copy to view. |

## Privacy

- Everything stays **on your device** unless you connect Google Drive.
- There is no analytics, tracking or third-party server.
- With Drive connected, PDFs go only to your own Drive, in the `YouTube_Lecture_Snaps` folder.

## How it works

| File | Role |
| --- | --- |
| `manifest.json` | Manifest V3 configuration, permissions and OAuth settings. |
| `content.js` | Injected into YouTube. Draws the Snap button, handles Alt+S, picks the largest video, and renders the frame plus caption onto a canvas. |
| `background.js` | Service worker. Stores screenshots, builds the PDF (one JPEG per page), saves it to disk and Drive as switched, and clears finished PDFs. Requests are queued so rapid snaps never collide. |
| `popup.html` / `popup.js` | The popup UI: choose, create, view, finish and delete PDFs, and set the sync switches. |
| `reopen.js` | Parses a Lecture Snap PDF and restores its pages so you can continue. |
| `icon16.png`, `icon48.png`, `icon128.png` | Extension icons. |

Screenshots are removed only after the PDF is confirmed saved to every place that is switched on, so a failed save keeps your work. If the browser closes during cleanup, it completes the next time the extension runs. Cleanup covers what the extension stores, not Chrome's internal memory or disk caches.

## Limitations

- Captures the **video frame only**, not on-screen overlays or subtitles.
- Works on `youtube.com` only.
- Videos protected by DRM may produce blank frames.
- Reopening works only for unedited PDFs created by Lecture Snap.
- The Snap button appears only for videos wider than 300px that are playing or loaded.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| No Snap button | Reload the YouTube tab and make sure the video has started loading. |
| "Snap failed. Reload the page" | Refresh the tab, which reconnects the page to the extension. |
| "Finished: reopen it first" | That PDF was finished. Use **Reopen a finished PDF** or create a new one. |
| "PDF not saved. Images kept." | Close the PDF if it's open in a viewer, then try **Finish PDF** again. |
| View PDF is greyed out | There is no saved file to open and Drive is not connected. |
| "Not in Drive yet" | Nothing has been uploaded for this PDF. Snap once, then try again. |
| "Turn on Disk or Drive sync first" | Turn a switch on. For Drive, connect your account too. |
| Drive upload failed | Reconnect Drive in the popup and check the OAuth client ID. If it happened during **Finish PDF**, your images are kept, so retry. |
# Daymark Personal Dashboard

A private, offline-ready personal dashboard built with vanilla HTML, CSS, and JavaScript. No framework, package manager, build step, backend, or external runtime dependency is required.

## Features

- **Overview:** live clock, task and study summaries, weekly charts, deadlines, agenda, recent notes/documents, and quick actions.
- **Tasks:** create, edit, complete, filter, sort, search, categorize, prioritize, schedule, repeat, and track subtasks in List or Kanban views.
- **Notes:** categories, search, pinning, basic Markdown-style formatting, and automatic local saving.
- **Docs:** drag/drop or select PDF, DOC/DOCX, TXT, XLS/XLSX, and PPT/PPTX files; folders, search, grid/list, rename, download, preview supported types, and delete confirmation.
- **Study:** Pomodoro, custom timer, stopwatch, pause/resume, reload recovery, session history, subjects, goals, weekly stats, and streaks.
- **Calendar:** day/week/month views with events and task deadlines.
- **Preferences:** persisted System/Light/Dark themes, accent color, and profile.
- **Data:** schema-validated JSON export/import for dashboard state and locally stored document Blobs in IndexedDB.
- **PWA:** installable on supported browsers, app-shell caching, offline launch, and a user-confirmed update flow.

## Project structure

```text
Personal Dashboard App/
├── .gitignore
├── README.md
├── app.js
├── icon.svg
├── index.html
├── manifest.json
├── netlify.toml
├── style.css
└── sw.js
```

`index.html` is the root entry point. All application assets use relative paths, so the site works from the Netlify site root and does not need SPA rewrites.

## Run locally

Service workers and PWA installation require HTTPS or a secure localhost origin. From this directory:

```powershell
py -m http.server 8000
```

Open `http://localhost:8000`. Do not use `file://`; the service worker and IndexedDB features require an HTTP origin.

## GitHub

Review the project and secrets before staging. This folder was not previously a Git repository; initialize it when ready:

```powershell
git init -b main
git add .gitignore README.md app.js icon.svg index.html manifest.json netlify.toml style.css sw.js
git status --short
git diff --cached --check
git diff --cached
```

After reviewing the staged diff and confirming it contains no private data or credentials, create a GitHub repository and connect/push it:

```powershell
git remote add origin https://github.com/<OWNER>/<REPOSITORY>.git
git commit -m "Prepare Daymark dashboard for deployment"
git push -u origin main
```

Do not commit `.env` files, secrets, private backups, or browser data. `.gitignore` excludes common credential, OS/editor, generated-test, and private-data files; it is not a substitute for reviewing `git status` and the staged diff.

## Netlify

1. Import the GitHub repository into Netlify, or use Netlify Drop to upload this folder.
2. Set **Publish directory** to `.` (the project root). Leave **Build command** empty.
3. `netlify.toml` supplies compatible security headers and disables caching of `sw.js`. No functions, environment variables, or SPA fallback are needed.
4. Enable **Force HTTPS** in Netlify domain settings, then visit the HTTPS site while online once to install the service worker.

The app uses hash-based navigation (`#overview`, `#tasks`, etc.); it does not need a catch-all SPA rewrite. Do not configure a CDN or proxy to cache `sw.js` indefinitely. If changing the app shell, publish all changed files together and increment `CACHE_NAME` in `sw.js`. The new worker pre-caches the shell before activation; failed pre-cache attempts remove the incomplete cache and leave the active version in service. Users receive an in-app prompt to activate a successfully installed update.

## PWA install and updates

- Open the HTTPS site in a supported browser and use its **Install app** / **Add to Home Screen** action.
- The manifest defines the app name, standalone display, scope, start URL, and SVG icon.
- The service worker caches `index.html`, `style.css`, `app.js`, `manifest.json`, and `icon.svg`. The app shell can load offline after the first successful online visit.
- For a release, increment the cache version in `sw.js` and deploy the complete set of assets. The waiting worker is activated only after user confirmation; the page reloads when the new worker takes control.
- If an update cannot pre-cache all required resources, its partial cache is deleted and the previously active app remains usable. Check DevTools → Application → Service Workers and Cache Storage when troubleshooting.

## Storage, privacy, and limits

- Tasks, notes, calendar events, settings, study sessions, and timer state are stored in this browser's `localStorage`; document Blobs are stored in IndexedDB. Data is local to this browser profile and device.
- JSON backups cover the schema-versioned dashboard state, but **do not contain document bytes**. Download important documents separately before changing devices or clearing browser data.
- Docs accepts only the listed extensions, with a maximum of 20 MiB per file. Type is assigned from the extension; the browser does not verify the file's actual contents. Uploaded files are stored as data, not evaluated as app code. Only TXT is rendered as text and PDF preview uses the browser's native PDF viewer; other formats download only. IndexedDB quotas vary by browser/device.
- There is no encryption, cloud authentication/authorization, or configured cloud sync. The optional sync adapter is only an integration hook and does not provide conflict handling or security. Anyone with access to the browser profile or developer tools can inspect or change local data. Do not store secrets or sensitive/regulated records.
- Browser notifications and reminders run only while the app is open; there are no push notifications or background alarms. Browser-side validation is not a security boundary for a future remote service.
- The CSP is intentionally same-origin. A future remote integration requires a deliberate CSP update and a trusted server-side design; never embed privileged credentials in client code.

## Verification checklist

- [ ] Check the six views and theme controls at mobile, tablet, and desktop sizes.
- [ ] Exercise task, note, calendar, and study timer create/edit/delete or completion flows; reload and check persistence.
- [ ] Test allowed and rejected document types, size limits, preview safety, IndexedDB persistence, and backup exclusion of document Blobs.
- [ ] Export/import valid data; reject malformed JSON without replacing existing data.
- [ ] Install on HTTPS, then test offline launch, successful updates, and failed-update recovery.
- [ ] Review `.gitignore`, `git status --short`, and `git diff --cached` for secrets and private files before committing.

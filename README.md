# LGU Lost & Found

A web-based Lost and Found Management System for the **Lahore Garrison University** community.
Students, faculty and staff can report lost and found items, search what has been reported,
submit ownership claims, and get in touch once the Lost & Found office verifies a claim. An
admin console covers report verification, claim review and user management.

> This is a student-built community project. It is not an official Lahore Garrison
> University website, and it does not use the university's crest.

## Features

**For everyone**
- Animated homepage with a campus-photo hero, live search, how-it-works steps, the latest lost and found items, live statistics and a call to action
- Browse and search with filters for type, category, campus location, status and date, plus sorting and pagination. Filter state is kept in the URL
- Item pages with a status tracker, possible matches of the opposite type, and a photo lightbox

**Signed-in members**
- Register and sign in (bcrypt-hashed passwords, JWT in an httpOnly SameSite cookie)
- Report lost or found items with a photo, description, category, campus location and date
- Add a *private verification detail* that only the reporter and the office can see, used to check claims
- Submit ownership claims ("This is mine" / "I found this") with proof, and withdraw them
- Dashboard listing your reports and claims with progress trackers, plus profile and password settings
- In-app notifications when a report is approved or rejected, or a claim is submitted or decided
- Contact details are shared only after the office verifies a claim

**Administrators (Lost & Found office)**
- Overview: pending work, open and returned counts, a 14-day reports chart (with a table view), a category breakdown and recent activity
- Report queue: approve, or reject with a reason; the reporter can fix and resubmit
- Claim review that shows the reporter's private detail next to the claimant's evidence; approving a claim declines the other pending claims on that item
- Mark items as returned, delete reports, promote or demote admins, suspend or reactivate accounts

### Workflow

```
Report:  pending ──approve──▶ open ──claim verified──▶ claimed ──handover──▶ resolved
            └──reject (with reason)──▶ rejected ──owner edits──▶ pending
Claim:   pending ──▶ approved | rejected | withdrawn
```

## Tech stack

| Layer | Choice |
|---|---|
| Server | Node.js 22.13+ with Express 5 |
| Database | SQLite through Node's built-in `node:sqlite` (no native build step) |
| Auth | bcryptjs + jsonwebtoken (httpOnly cookie), same-origin check on writes, login rate limiting |
| Uploads | multer (in memory) → sharp re-encodes to WebP at max 1280px and strips EXIF/GPS metadata |
| Frontend | Vanilla ES modules with no build step: a small client router, the View Transitions API, IntersectionObserver reveals, CSS animations |

## Getting started

```bash
npm install
npm start            # http://localhost:3000
npm run dev          # restart on file changes
npm test             # API tests (workflow, security, persistence): throwaway databases
npm run test:e2e     # browser tests (Playwright): guest/member/admin, 3 screen sizes, axe a11y
```

The browser tests need Chromium once: `npx playwright install chromium`. On a bare Linux/WSL
machine also install its system libraries: `sudo npx playwright install-deps chromium`.
Screenshots from the run are written to `test-results/screenshots/` (git-ignored).

On first run the server creates `data/lostfound.db` and these accounts:

| Account | Email | Password |
|---|---|---|
| Admin | `admin@lostfound.local` | `Admin@12345` |
| Demo members | `ayesha.demo@example.com`, `hamza.demo@…`, `zainab.demo@…`, `usman.demo@…` | `Demo@12345` |

**Change the admin password before any real use.** Set `ADMIN_EMAIL` / `ADMIN_PASSWORD`
before the first start, or change it from the dashboard. With `NODE_ENV=production` the server
refuses to create the admin account unless `ADMIN_PASSWORD` is set.

### Configuration (environment variables)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `NODE_ENV` | (none) | Set to `production` to mark cookies `Secure` (requires HTTPS) |
| `JWT_SECRET` | generated into `data/.jwt-secret` | Session signing key |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | see above | Initial admin account |
| `SEED_DEMO` | `true` | Set to `false` to start with no demo users or reports |
| `DATA_DIR`, `UPLOAD_DIR`, `DB_FILE` | `./data`, `./uploads` | Storage locations |

## Project structure

```
server/
  index.js          Express app, security headers, static files, SPA fallback
  config.js         Settings, categories and campus locations
  db.js             Schema and query helpers (node:sqlite)
  http.js           Validation, auth middleware, rate limiting, image processing
  seed.js           Admin account and demo content
  routes/           auth.js · items.js (items, claims, stats) · admin.js
public/
  index.html        App shell (nav, footer, modal and toast roots)
  css/styles.css    Design system: tokens, components, animations
  js/app.js         Router, session state, navigation bar
  js/ui.js          Escaping html`` templates, cards, modals, toasts, reveal, etc.
  js/views/         home · browse · item · report · auth · dashboard · admin
  img/campus/       Optimised campus photos and CREDITS.md
scripts/optimize-images.js   Regenerates the responsive campus images
tests/
  api.test.js                Main workflow through the API
  security.test.js           Access control, privacy, validation, uploads, headers
  persistence.test.js        Data and sessions survive restarts
  e2e/ui.e2e.test.js         Browser tests (Playwright + axe-core)
```

## Image credits

Campus photographs of the LGU main campus by **Ikhurramshahzad** via Wikimedia Commons:
[Fountain Ground 2020](https://commons.wikimedia.org/wiki/File:Fountain_Ground_2020.jpg) (CC BY 4.0) and
[LGU.jpg](https://commons.wikimedia.org/wiki/File:LGU.jpg) (CC BY-SA 4.0, cropped). Full details are in
[`public/img/campus/CREDITS.md`](public/img/campus/CREDITS.md).

## Accessibility & performance notes

- Semantic landmarks, a skip link, labelled form controls, focus-trapped dialogs, visible focus rings and `aria-live` toasts
- Every animation respects `prefers-reduced-motion`
- Responsive WebP campus images with a blurred placeholder; the hero image is preloaded and everything else lazy-loads
- Item cards with no photo get a category illustration instead of a broken image

# How to Run LGU Lost & Found

You need **Node.js 22.13 or newer**. Check your version with `node -v`.

## 1. Install dependencies (first time only)

```bash
cd ~/lost-and-found-management-system
npm install
```

## 2. Start the server

```bash
npm start
```

You should see:

```
Created admin account admin@lostfound.local (default password: change it!)
Seeded demo users (password Demo@12345) and sample reports.
LGU Lost & Found running at http://localhost:3000
```

## 3. Open it in your browser

Go to **http://localhost:3000**.

If you are on WSL, your normal Windows browser (Chrome or Edge) can open that address directly.

## 4. Sign in

| Role | Email | Password |
|---|---|---|
| Admin | `admin@lostfound.local` | `Admin@12345` |
| Student (demo) | `zainab.demo@example.com` | `Demo@12345` |

Other demo students are `ayesha.demo@example.com`, `hamza.demo@example.com` and
`usman.demo@example.com`, all with the password `Demo@12345`. You can also register a new account.

> **Change the admin password before any real use.**

## A quick walkthrough of the whole workflow

1. Sign in as Zainab and report a found item. It shows as "Under review".
2. Sign in as admin in a private window, open **Admin console → Reports** and approve it.
3. Sign in as another demo student, open the item and click **"This is mine"** to submit a claim.
4. As admin, open **Claims** and click **Verify & approve**.
5. Both students can now see each other's contact details. Zainab clicks **Mark as returned**.

## Other commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the server and restarts it automatically when you edit files |
| `npm test` | Runs the automated API tests (about 5 seconds) |
| `npm run test:e2e` | Runs the browser tests (about 3 minutes; see below) |
| `Ctrl + C` | Stops the server |

## Common problems

- **Port 3000 is already in use:** run it on another port with `PORT=4000 npm start`,
  then open http://localhost:4000.
- **Start over with fresh data:** stop the server, run `rm -rf data uploads`, then `npm start` again.
- **Start with no demo data:** stop the server, delete the database with `rm -rf data uploads`,
  then run `SEED_DEMO=false npm start`. Demo data is only added when the database is empty,
  so the delete is needed.
- **Use a different admin password:** delete the database the same way, then run
  `ADMIN_PASSWORD=YourStrongPass1 npm start`. This only takes effect when the database is
  first created. Once the server is running, you can also change the password while signed
  in as admin, under **Profile & security**.

## Running the browser tests

The browser tests drive a real (headless) Chromium browser. Install it once:

```bash
npx playwright install chromium
sudo npx playwright install-deps chromium   # Linux/WSL only: system libraries Chromium needs
npm run test:e2e
```

Screenshots are saved to `test-results/screenshots/`.

# Presentation: LGU Lost & Found Management System

Web Project Lab presentation for this project.

| | |
|---|---|
| File | `LGU-Lost-and-Found-Presentation.pptx` |
| Slides | 10, 16:9 widescreen |
| Length | about 5–8 minutes plus questions |
| Speaker notes | on every slide (View → Notes in PowerPoint) |
| Font | Calibri (installed with Microsoft Office) |

## Before you present

1. On slide 1, replace the placeholders: `[Student Name(s)]`, `[Registration No(s).]`,
   `[Instructor Name]` and `[Department Name]`. If you edit the slide in PowerPoint, make the
   same change in `build-deck.cjs` too, or a rebuild will bring the placeholders back.
2. Start the app for the live demo (`npm start`, then open http://localhost:3000). The demo
   accounts are listed in the notes on slide 10 and in the main `README.md`.
3. If you rerun the tests, update `test-results.json` with the new numbers and rebuild, so
   slide 8 always shows results you actually observed.

## Slide outline

| # | Slide | Shows |
|---|---|---|
| 1 | Title | Project name, presenters, campus photo |
| 2 | Problem statement | Why lost items are hard to recover; why a central system helps |
| 3 | Objectives and solution | Five objectives; the guest, member and admin roles |
| 4 | Technologies used | The project's real stack: Node.js, Express 5, SQLite (`node:sqlite`), bcryptjs, JWT, multer, sharp, Playwright, axe-core |
| 5 | System workflow | The seven steps from registration to return; report and claim statuses |
| 6 | Main user features | Six screenshots of the running app |
| 7 | Admin dashboard | Overview and claim-review screenshots; admin actions |
| 8 | Security, database and testing | Security measures, the 5 tables, verified test results |
| 9 | Challenges and future work | Problems solved during development; future work clearly marked as not yet built |
| 10 | Conclusion and live demo | Summary, demo checklist, thank you and Q&A |

## What is in this folder

| Path | What it is |
|---|---|
| `LGU-Lost-and-Found-Presentation.pptx` | The presentation |
| `build-deck.cjs` | Script that generates the presentation |
| `test-results.json` | The verified test numbers shown on slide 8 |
| `assets/screenshots/` | Screenshots of the app running with its demo data (1440×900 desktop, 390×844 mobile) |
| `assets/campus-fountain-ground.jpg` | JPEG copy of the campus photo used on slide 1 |

All screenshots are of this project's own pages. The extra screenshots (mobile views, admin
reports and users) aren't used on the slides but are useful as backup during questions.

## Accuracy

- The features, technologies, endpoint count (27) and table count (5) were checked against the
  source code.
- The test numbers come from real runs on 2026-12-07: `npm test` passed 47/47, and
  `npm run test:e2e` passed 29/29 in each of 5 consecutive full runs.
- Everything under "Future work" on slide 9 is **not** implemented.

## Image credit

The slide 1 photo is "Fountain Ground 2020" by Ikhurramshahzad, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), from
[Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Fountain_Ground_2020.jpg).
The credit is printed on the slide. This is a student project and not an official
Lahore Garrison University presentation; it does not use the university's crest.

## Rebuilding the presentation

The generator needs packages that the app itself doesn't use, so they aren't in the
project's `package.json`. Install them in a separate folder:

```bash
mkdir -p ~/deck-tools && cd ~/deck-tools
npm init -y && npm install pptxgenjs react react-dom react-icons sharp
cd -   # back to the project
NODE_PATH=~/deck-tools/node_modules node presentation/build-deck.cjs
```

To refresh the screenshots, start the app with demo data (`npm start`), open the pages named in
the outline at 1440×900, and save them over the files in `assets/screenshots/`, keeping the same
file names.

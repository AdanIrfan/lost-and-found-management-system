/*
 * Builds presentation/LGU-Lost-and-Found-Presentation.pptx from the screenshots in assets/screenshots.
 * See presentation/README.md for how to run it. Every fact on the slides comes from the project itself.
 */
const path = require('path');
const fs = require('fs');
const pptxgen = require('pptxgenjs');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const sharp = require('sharp');
const fa = require('react-icons/fa6');
const si = require('react-icons/si');

const DIR = __dirname;
const SHOTS = path.join(DIR, 'assets', 'screenshots');
const OUT = path.join(DIR, 'LGU-Lost-and-Found-Presentation.pptx');
const RESULTS = require('./test-results.json'); // verified test results, filled in from real runs

const HEX = {
  navy: '0B1B3F', cobalt: '2453D6', ink2: '1E3A8A', mist: 'EEF2FA', white: 'FFFFFF',
  amber: 'F2A33A', teal: '0F766E', orange: 'C2410C', slate: '5B6577', ice: 'CADCFC',
};
const THEME = {
  name: 'LGU Lost and Found',
  headFontFace: 'Calibri',
  bodyFontFace: 'Calibri',
  colors: {
    dk1: HEX.navy, lt1: HEX.white, dk2: HEX.ink2, lt2: HEX.mist,
    accent1: HEX.cobalt, accent2: HEX.amber, accent3: HEX.teal, accent4: HEX.orange, accent5: HEX.slate, accent6: HEX.ice,
    hlink: HEX.cobalt, folHlink: HEX.ink2,
  },
};

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
pres.title = 'LGU Lost & Found Management System';
pres.subject = 'Web Project Lab presentation';
pres.author = '[Student Name(s)]';
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;
const W = 13.333;
const MX = 0.6; // side margin

/* ---------- helpers ---------- */
async function iconPng(Icon, color) {
  const svg = renderToStaticMarkup(React.createElement(Icon, { color: `#${color}`, size: 256 }));
  const buf = await sharp(Buffer.from(svg)).resize(256, 256).png().toBuffer();
  return `image/png;base64,${buf.toString('base64')}`;
}
const shadow = () => ({ type: 'outer', color: '0B1B3F', opacity: 0.16, blur: 10, offset: 3, angle: 90 });
const shot = (name) => path.join(SHOTS, `${name}.png`);
for (const f of fs.readdirSync(SHOTS)) if (!f.endsWith('.png')) throw new Error(`unexpected file ${f}`);

/** Icon on a rounded tile: the deck's repeated motif. */
async function tile(slide, Icon, x, y, size, { bg = C.accent1, fg = HEX.white, name = 'icon' } = {}) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: size, h: size, rectRadius: size * 0.28, fill: { color: bg }, line: { type: 'none' }, objectName: `${name} tile` });
  const pad = size * 0.25;
  slide.addImage({ data: await iconPng(Icon, fg), x: x + pad, y: y + pad, w: size - 2 * pad, h: size - 2 * pad, altText: name, objectName: `${name} icon` });
}
/** Screenshot with a soft framed card behind it. */
function framed(slide, file, x, y, w, h, alt) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x - 0.06, y: y - 0.06, w: w + 0.12, h: h + 0.12, rectRadius: 0.08, fill: { color: C.background1 }, line: { color: 'D5DCEA', width: 0.75 }, shadow: shadow(), objectName: `${alt} frame` });
  slide.addImage({ path: shot(file), x, y, w, h, altText: alt, objectName: alt });
}
const text = (slide, t, opts) => slide.addText(t, { isTextBox: true, margin: 0, valign: 'top', ...opts });

/* ---------- layouts ---------- */
pres.defineSlideMaster({
  title: 'LGU_DARK',
  background: { color: HEX.navy },
  objects: [],
});
pres.defineSlideMaster({
  title: 'LGU_CONTENT',
  background: { color: HEX.white },
  margin: [0.4, MX, 0.6, MX],
  objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: MX, y: 0.42, w: W - 2 * MX, h: 0.8, fontSize: 34, bold: true, color: C.text1, align: 'left', valign: 'middle', margin: 0 }, text: '' } },
    { text: { text: 'LGU Lost & Found Management System  ·  Web Project Lab', options: { x: MX, y: 7.0, w: 8, h: 0.3, fontSize: 10, color: C.accent5, margin: 0, valign: 'top' } } },
  ],
  slideNumber: { x: W - MX - 0.6, y: 7.0, w: 0.6, h: 0.3, fontSize: 10, color: C.accent5, align: 'right', margin: 0 },
});

async function build() {
  const campus = await sharp(path.join(DIR, '..', 'public', 'img', 'campus', 'fountain-ground-1920.webp')).jpeg({ quality: 85 }).toBuffer();
  fs.writeFileSync(path.join(DIR, 'assets', 'campus-fountain-ground.jpg'), campus);
  const meta = await sharp(campus).metadata();

  /* 1. Title */
  pres.addSection({ title: 'Introduction' });
  let s = pres.addSlide({ masterName: 'LGU_DARK', sectionTitle: 'Introduction' });
  const px = 7.0;
  s.addImage({ path: path.join(DIR, 'assets', 'campus-fountain-ground.jpg'), x: px, y: 0, w: W - px, h: 7.5, sizing: { type: 'cover', w: W - px, h: 7.5 }, altText: 'Fountain Ground at the Lahore Garrison University campus', objectName: 'campus photo' });
  s.addShape(pres.shapes.RECTANGLE, { x: px, y: 7.08, w: W - px, h: 0.42, fill: { color: HEX.navy, transparency: 35 }, line: { type: 'none' }, objectName: 'credit backing' });
  text(s, 'Photo: Fountain Ground, LGU · Ikhurramshahzad, CC BY 4.0, via Wikimedia Commons', { x: px + 0.2, y: 7.08, w: W - px - 0.4, h: 0.42, fontSize: 10, color: HEX.white, valign: 'middle', objectName: 'photo credit' });
  await tile(s, fa.FaMagnifyingGlass, MX, 0.85, 0.7, { name: 'search' });
  text(s, 'WEB PROJECT LAB', { x: MX + 0.95, y: 0.85, w: 5, h: 0.7, fontSize: 14, bold: true, color: HEX.amber, charSpacing: 4, valign: 'middle', objectName: 'eyebrow' });
  text(s, 'LGU Lost & Found Management System', { x: MX, y: 1.85, w: 6.0, h: 2.2, fontSize: 42, bold: true, color: HEX.white, fontFace: THEME.headFontFace, valign: 'top', objectName: 'deck title' });
  text(s, 'One place for the university community to report, find and recover lost belongings', { x: MX, y: 4.05, w: 5.9, h: 0.9, fontSize: 18, color: HEX.ice, objectName: 'subtitle' });
  text(s, [
    { text: 'Presented by: ', options: { bold: true, color: HEX.white } }, { text: '[Student Name(s)]  ·  [Registration No(s).]', options: { color: HEX.ice, breakLine: true } },
    { text: 'Instructor: ', options: { bold: true, color: HEX.white } }, { text: '[Instructor Name]', options: { color: HEX.ice, breakLine: true } },
    { text: 'Department: ', options: { bold: true, color: HEX.white } }, { text: '[Department Name], Lahore Garrison University', options: { color: HEX.ice } },
  ], { x: MX, y: 5.3, w: 6.1, h: 1.3, fontSize: 14, paraSpaceAfter: 6, objectName: 'presenters' });
  s.addNotes('Good morning. Our Web Project Lab project is the LGU Lost & Found Management System: a web application where students and staff can report lost and found belongings, search for them, and claim them back through a process the Lost & Found office verifies. It is a student project, not an official university website; the campus photo is used under its Creative Commons license. (Fill in names, registration numbers, instructor and department before presenting.)');

  /* 2. Problem */
  s = pres.addSlide({ masterName: 'LGU_CONTENT', sectionTitle: 'Introduction' });
  s.addText('Why lost items are hard to recover on campus', { placeholder: 'title' });
  const problems = [
    [fa.FaFolderOpen, 'No single place to look', 'Notices about lost and found items are spread across group chats, notice boards and word of mouth.'],
    [fa.FaPeopleArrows, 'Finders and owners rarely connect', 'Someone who finds an item has no easy way to reach its owner.'],
    [fa.FaUserCheck, 'Ownership is hard to verify', 'Handing items over by hand makes it difficult to check the claimant is the real owner.'],
    [fa.FaClock, 'No status or record', 'Once an item is handed in, nobody can see where it is or what happened to it.'],
  ];
  for (const [i, [Icon, h, d]] of problems.entries()) {
    const y = 1.6 + i * 1.3;
    await tile(s, Icon, MX, y, 0.75, { name: h });
    text(s, h, { x: MX + 1.0, y: y - 0.02, w: 6.4, h: 0.4, fontSize: 18, bold: true, color: C.text1, objectName: `${h} heading` });
    text(s, d, { x: MX + 1.0, y: y + 0.4, w: 6.4, h: 0.7, fontSize: 15, color: C.accent5, objectName: `${h} text` });
  }
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 8.55, y: 1.6, w: 4.18, h: 4.95, rectRadius: 0.2, fill: { color: HEX.navy }, line: { type: 'none' }, objectName: 'why card' });
  await tile(s, fa.FaRoute, 8.95, 2.0, 0.7, { bg: HEX.amber, fg: HEX.navy, name: 'centralized' });
  text(s, 'Why a centralized system?', { x: 8.95, y: 2.95, w: 3.5, h: 0.5, fontSize: 20, bold: true, color: HEX.white, objectName: 'why heading' });
  text(s, [
    { text: 'Every report in one searchable place', options: { bullet: true, breakLine: true } },
    { text: 'Claims checked by the Lost & Found office', options: { bullet: true, breakLine: true } },
    { text: 'Clear status from report to return', options: { bullet: true, breakLine: true } },
    { text: 'Contact details shared only when safe', options: { bullet: true } },
  ], { x: 8.95, y: 3.6, w: 3.5, h: 2.7, fontSize: 15, color: HEX.ice, paraSpaceAfter: 10, objectName: 'why list' });
  s.addNotes('The problem is simple. When something is lost on campus, information about it is scattered, the finder and the owner rarely find each other, and when an item is handed over there is no reliable way to check the claimant really owns it, or to see what happened to it afterwards. A single, centralized system fixes this: everything is searchable in one place, the office verifies claims, and every item has a visible status.');

  /* 3. Objectives & solution */
  s = pres.addSlide({ masterName: 'LGU_CONTENT', sectionTitle: 'Introduction' });
  s.addText('Objectives and proposed solution', { placeholder: 'title' });
  const objectives = [
    [fa.FaBullhorn, 'Central reporting', 'Report lost or found items with a photo, place and date'],
    [fa.FaMagnifyingGlass, 'Easy search', 'Browse and filter by type, category, location, status and date'],
    [fa.FaHandshake, 'Secure claims', 'Claim with proof that only the office can see'],
    [fa.FaUserShield, 'Admin verification', 'Every report and claim is reviewed before it counts'],
    [fa.FaListCheck, 'Transparency', 'Status tracker and timeline for every item'],
  ];
  const cw = 2.22, gap = (W - 2 * MX - 5 * cw) / 4;
  for (const [i, [Icon, h, d]] of objectives.entries()) {
    const x = MX + i * (cw + gap);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.55, w: cw, h: 2.75, rectRadius: 0.15, fill: { color: C.background2 }, line: { type: 'none' }, objectName: `${h} card` });
    await tile(s, Icon, x + 0.25, 1.8, 0.65, { name: h });
    text(s, h, { x: x + 0.25, y: 2.65, w: cw - 0.45, h: 0.45, fontSize: 16, bold: true, color: C.text1, objectName: `${h} heading` });
    text(s, d, { x: x + 0.25, y: 3.12, w: cw - 0.45, h: 1.05, fontSize: 14, color: C.accent5, objectName: `${h} text` });
  }
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: MX, y: 4.6, w: W - 2 * MX, h: 2.1, rectRadius: 0.15, fill: { color: HEX.navy }, line: { type: 'none' }, objectName: 'solution card' });
  text(s, 'Our solution', { x: MX + 0.4, y: 4.85, w: 4, h: 0.4, fontSize: 14, bold: true, color: HEX.amber, charSpacing: 2, objectName: 'solution label' });
  text(s, 'A responsive web application where members report items, the Lost & Found office verifies every report and claim, and everyone follows the item until it is returned.', { x: MX + 0.4, y: 5.25, w: 6.3, h: 1.3, fontSize: 16, color: HEX.white, objectName: 'solution text' });
  const roles = [['Guest', 'browse and search'], ['Member', 'report, claim, track'], ['Admin', 'verify and manage']];
  for (const [i, [r, d]] of roles.entries()) {
    const x = 7.45 + i * 1.7;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 5.08, w: 1.55, h: 1.15, rectRadius: 0.12, fill: { color: HEX.ink2 }, line: { type: 'none' }, objectName: `${r} role` });
    text(s, r, { x: x + 0.1, y: 5.22, w: 1.35, h: 0.4, fontSize: 16, bold: true, color: HEX.white, align: 'center', objectName: `${r} role name` });
    text(s, d, { x: x + 0.1, y: 5.65, w: 1.35, h: 0.45, fontSize: 12, color: HEX.ice, align: 'center', objectName: `${r} role text` });
  }
  s.addNotes('We set five objectives: one place to report items, easy searching, secure claims, verification by an administrator, and transparency through a status tracker. Our solution is a responsive web application with three kinds of users. Guests can browse and search. Members can report items, claim them and track progress. Administrators from the Lost & Found office verify reports and claims and manage users.');

  /* 4. Technologies */
  pres.addSection({ title: 'System design' });
  s = pres.addSlide({ masterName: 'LGU_CONTENT', sectionTitle: 'System design' });
  s.addText('Technologies used', { placeholder: 'title' });
  const stack = [
    ['Frontend', [si.SiHtml5, si.SiCss, si.SiJavascript], 'HTML5, CSS3 and plain JavaScript modules (no framework, no build step); View Transitions API for page animations'],
    ['Backend', [si.SiNodedotjs, si.SiExpress], 'Node.js 22+ with Express 5: a REST API of 27 endpoints that also serves the web app'],
    ['Database', [si.SiSqlite], 'SQLite through Node\'s built-in node:sqlite module: 5 tables, file-based, survives restarts'],
    ['Authentication & security', [si.SiJsonwebtokens, fa.FaLock], 'bcryptjs password hashing, JWT in an httpOnly cookie, security headers (CSP), login rate limiting'],
    ['Images & storage', [fa.FaImage], 'multer receives uploads; sharp re-encodes them to WebP (max 1280 px) and removes EXIF/GPS data'],
    ['Testing', [fa.FaVialCircleCheck], 'node:test for API tests, Playwright for browser tests, axe-core for accessibility checks'],
  ];
  const tw = (W - 2 * MX - 2 * 0.3) / 3, th = 2.45;
  for (const [i, [h, icons, d]] of stack.entries()) {
    const x = MX + (i % 3) * (tw + 0.3), y = 1.55 + Math.floor(i / 3) * (th + 0.3);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: tw, h: th, rectRadius: 0.15, fill: { color: C.background2 }, line: { type: 'none' }, objectName: `${h} card` });
    for (const [k, Icon] of icons.entries()) await tile(s, Icon, x + 0.3 + k * 0.72, y + 0.3, 0.6, { bg: C.background1, fg: HEX.cobalt, name: `${h} ${k}` });
    text(s, h, { x: x + 0.3, y: y + 1.05, w: tw - 0.6, h: 0.4, fontSize: 17, bold: true, color: C.text1, objectName: `${h} heading` });
    text(s, d, { x: x + 0.3, y: y + 1.45, w: tw - 0.6, h: 0.95, fontSize: 13, color: C.accent5, objectName: `${h} text` });
  }
  s.addNotes('Here is our actual technology stack. The frontend is plain HTML, CSS and JavaScript modules, with no framework and no build step. The backend is Node.js with Express 5, exposing 27 REST API endpoints. Data is stored in SQLite through Node\'s built-in sqlite module. Passwords are hashed with bcrypt, sessions use a JSON Web Token in an httpOnly cookie, and uploaded photos are re-encoded with sharp, which also strips location metadata. We tested with Node\'s test runner, Playwright and axe-core.');

  /* 5. Workflow */
  s = pres.addSlide({ masterName: 'LGU_CONTENT', sectionTitle: 'System design' });
  s.addText('How an item gets back to its owner', { placeholder: 'title' });
  const steps = [
    [fa.FaUserPlus, 'Register or log in', 'Member'],
    [fa.FaBullhorn, 'Report lost or found item', 'Member'],
    [fa.FaClipboardCheck, 'Admin reviews the report', 'Admin'],
    [fa.FaEye, 'Approved item becomes public', 'System'],
    [fa.FaHandshake, 'Member submits a claim with proof', 'Member'],
    [fa.FaUserShield, 'Admin verifies the claim', 'Admin'],
    [fa.FaCircleCheck, 'Item returned and resolved', 'Admin'],
  ];
  const roleColor = { Member: HEX.cobalt, Admin: HEX.amber, System: HEX.teal };
  const sw = 1.42, sg = (W - 2 * MX - 7 * sw) / 6;
  for (const [i, [Icon, label, role]] of steps.entries()) {
    const x = MX + i * (sw + sg);
    await tile(s, Icon, x + (sw - 0.9) / 2, 1.65, 0.9, { bg: roleColor[role], fg: role === 'Admin' ? HEX.navy : HEX.white, name: label });
    s.addShape(pres.shapes.OVAL, { x: x + (sw - 0.9) / 2 - 0.12, y: 1.53, w: 0.4, h: 0.4, fill: { color: HEX.navy }, line: { color: HEX.white, width: 1.5 }, objectName: `step ${i + 1} badge` });
    text(s, String(i + 1), { x: x + (sw - 0.9) / 2 - 0.12, y: 1.53, w: 0.4, h: 0.4, fontSize: 12, bold: true, color: HEX.white, align: 'center', valign: 'middle', objectName: `step ${i + 1} number` });
    text(s, label, { x, y: 2.7, w: sw, h: 0.85, fontSize: 14, bold: true, color: C.text1, align: 'center', objectName: `${label} label` });
    text(s, role, { x, y: 3.55, w: sw, h: 0.3, fontSize: 12, color: roleColor[role] === HEX.amber ? 'A15C00' : roleColor[role], align: 'center', bold: true, objectName: `${label} role` });
    if (i < steps.length - 1) {
      s.addImage({ data: await iconPng(fa.FaArrowRight, 'A9B4C8'), x: x + sw + sg / 2 - 0.13, y: 1.97, w: 0.26, h: 0.26, altText: 'then', objectName: `arrow ${i + 1}` });
    }
  }
  // status lifecycles
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: MX, y: 4.25, w: W - 2 * MX, h: 2.45, rectRadius: 0.15, fill: { color: C.background2 }, line: { type: 'none' }, objectName: 'lifecycle card' });
  const chip = (label, x, y, color, name) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: 1.35, h: 0.45, rectRadius: 0.22, fill: { color }, line: { type: 'none' }, objectName: `${name} chip` });
    text(s, label, { x, y, w: 1.35, h: 0.45, fontSize: 13, bold: true, color: HEX.white, align: 'center', valign: 'middle', objectName: `${name} chip text` });
  };
  const arrow = (x, y, t = '→') => text(s, t, { x, y, w: 0.45, h: 0.45, fontSize: 16, color: C.accent5, align: 'center', valign: 'middle', objectName: 'flow arrow' });
  text(s, 'Report status', { x: MX + 0.35, y: 4.5, w: 2.0, h: 0.45, fontSize: 14, bold: true, color: C.text1, valign: 'middle', objectName: 'report status label' });
  let cx = MX + 2.4;
  for (const [k, [l, col]] of [['Pending', HEX.slate], ['Open', HEX.cobalt], ['Claimed', HEX.ink2], ['Resolved', HEX.teal]].entries()) {
    chip(l, cx, 4.5, col, `report ${l}`); cx += 1.35; if (k < 3) { arrow(cx, 4.5); cx += 0.45; }
  }
  text(s, 'Rejected (with a reason) → owner edits → back to Pending', { x: cx + 0.35, y: 4.5, w: W - MX - cx - 0.6, h: 0.45, fontSize: 13, color: C.accent5, valign: 'middle', objectName: 'rejected path' });
  text(s, 'Claim status', { x: MX + 0.35, y: 5.25, w: 2.0, h: 0.45, fontSize: 14, bold: true, color: C.text1, valign: 'middle', objectName: 'claim status label' });
  cx = MX + 2.4;
  chip('Pending', cx, 5.25, HEX.slate, 'claim pending'); cx += 1.35; arrow(cx, 5.25); cx += 0.45;
  chip('Approved', cx, 5.25, HEX.teal, 'claim approved'); cx += 1.45;
  chip('Rejected', cx, 5.25, HEX.orange, 'claim rejected'); cx += 1.45;
  chip('Withdrawn', cx, 5.25, HEX.slate, 'claim withdrawn');
  text(s, 'Contact details are shared only after a claim is approved. Approving one claim automatically declines the other pending claims on that item.', { x: MX + 0.35, y: 5.95, w: W - 2 * MX - 0.7, h: 0.55, fontSize: 14, color: C.text1, objectName: 'privacy note' });
  s.addNotes('This is the complete workflow as implemented. A member registers and reports a lost or found item. The report starts as Pending, and an administrator approves it, or rejects it with a reason so the owner can fix and resubmit. Once approved, the item is public. Another member can submit a claim with proof. The administrator compares the proof with the private detail the reporter gave. When a claim is approved, contact details are shared and other pending claims are declined. Finally the item is marked as returned, or Resolved.');

  /* 6. User features */
  pres.addSection({ title: 'Features' });
  s = pres.addSlide({ masterName: 'LGU_CONTENT', sectionTitle: 'Features' });
  s.addText('Main features for students and staff', { placeholder: 'title' });
  const feats = [
    ['01-home', 'Homepage', 'Campus hero, live search, latest items'],
    ['02-browse', 'Browse and search', 'Filter by type, category, place, status, date'],
    ['03-item', 'Item details', 'Photo, status tracker, possible matches'],
    ['04-report', 'Report an item', 'Photo, category, place, date, private detail'],
    ['05-claim-modal', 'Claim submission', 'Explain why it is yours and give proof'],
    ['07-notifications', 'Dashboard and notifications', 'Your reports, claims and updates'],
  ];
  const iw = 3.2, ih = 2.0, ig = (W - 2 * MX - 3 * iw) / 2;
  for (const [i, [f, h, d]] of feats.entries()) {
    const x = MX + (i % 3) * (iw + ig), y = 1.45 + Math.floor(i / 3) * 2.85;
    framed(s, f, x, y, iw, ih, `${h} screenshot`);
    text(s, [{ text: h, options: { bold: true, color: HEX.navy, breakLine: true } }, { text: d, options: { color: HEX.slate, fontSize: 12 } }], { x, y: y + ih + 0.12, w: iw, h: 0.55, fontSize: 14, objectName: `${h} caption` });
  }
  s.addNotes('These are real screenshots of our running application. The homepage has a campus photo, live search and the latest lost and found items. Browse lets you filter by type, category, campus location, status and date. Each item has its own page with a status tracker and possible matches. Members report items with a photo and can add a private detail that only the office sees. A claim asks why the item is yours and for proof. The dashboard shows your reports, your claims and your notifications.');

  /* 7. Admin */
  s = pres.addSlide({ masterName: 'LGU_CONTENT', sectionTitle: 'Features' });
  s.addText('Admin dashboard: verify, approve and manage', { placeholder: 'title' });
  framed(s, '08-admin-overview', MX, 1.55, 5.9, 3.6875, 'Admin overview screenshot');
  framed(s, '10-admin-claims', 2.55, 3.95, 4.65, 2.906, 'Admin claim review screenshot');
  const admin = [
    [fa.FaClipboardCheck, 'Review reports', 'Approve, or reject with a reason the reporter can fix'],
    [fa.FaHandshake, 'Verify claims', 'Private detail shown next to the claimant\'s proof'],
    [fa.FaCircleCheck, 'Mark items returned', 'Close the case and keep a full timeline'],
    [fa.FaUsersGear, 'Manage users', 'Promote or demote admins, suspend or reactivate accounts'],
    [fa.FaChartLine || fa.FaListCheck, 'Monitor activity', 'Pending work, 14-day chart, categories, recent activity'],
  ];
  for (const [i, [Icon, h, d]] of admin.entries()) {
    const y = 1.6 + i * 1.02;
    await tile(s, Icon, 7.75, y, 0.62, { name: h });
    text(s, h, { x: 8.6, y: y - 0.04, w: 4.15, h: 0.35, fontSize: 16, bold: true, color: C.text1, objectName: `${h} heading` });
    text(s, d, { x: 8.6, y: y + 0.32, w: 4.15, h: 0.6, fontSize: 13, color: C.accent5, objectName: `${h} text` });
  }
  s.addNotes('The admin console is for the Lost & Found office. The overview shows pending work, open and returned counts, a 14-day chart and recent activity. In the report queue the admin approves reports, or rejects them with a reason. In claim review, shown in front, the admin sees the reporter\'s private detail side by side with the claimant\'s proof, which is how ownership is verified. Admins can mark items as returned and manage users: promote or demote admins, and suspend or reactivate accounts.');

  /* 8. Security, database, testing */
  pres.addSection({ title: 'Quality' });
  s = pres.addSlide({ masterName: 'LGU_CONTENT', sectionTitle: 'Quality' });
  s.addText('Security, database and testing', { placeholder: 'title' });
  const colW = (W - 2 * MX - 2 * 0.3) / 3;
  const colX = (k) => MX + k * (colW + 0.3);
  const colHead = async (k, Icon, h) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: colX(k), y: 1.55, w: colW, h: 5.15, rectRadius: 0.15, fill: { color: C.background2 }, line: { type: 'none' }, objectName: `${h} card` });
    await tile(s, Icon, colX(k) + 0.3, 1.8, 0.6, { name: h });
    text(s, h, { x: colX(k) + 1.05, y: 1.8, w: colW - 1.3, h: 0.6, fontSize: 18, bold: true, color: C.text1, valign: 'middle', objectName: `${h} heading` });
  };
  await colHead(0, fa.FaShieldHalved, 'Security');
  text(s, [
    'Passwords hashed with bcrypt',
    'Session token in an httpOnly, SameSite cookie',
    'Role checks on every admin route',
    'Cross-site write blocking and CSP headers',
    'Login rate limiting per account',
    'Photos re-encoded; location data removed',
    'Private details only for owner, admin or verified claimant',
  ].map((t, i, a) => ({ text: t, options: { bullet: true, breakLine: i < a.length - 1 } })), { x: colX(0) + 0.3, y: 2.65, w: colW - 0.55, h: 3.9, fontSize: 14, color: C.text1, paraSpaceAfter: 7, objectName: 'security list' });
  await colHead(1, fa.FaDatabase, 'Database (SQLite)');
  const tables = [['users', 'accounts, roles, status'], ['items', 'lost and found reports'], ['claims', 'ownership claims and proof'], ['item_events', 'change timeline'], ['notifications', 'in-app updates']];
  for (const [i, [t, d]] of tables.entries()) {
    const y = 2.65 + i * 0.66;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: colX(1) + 0.3, y, w: colW - 0.6, h: 0.52, rectRadius: 0.1, fill: { color: C.background1 }, line: { color: 'D5DCEA', width: 0.75 }, objectName: `${t} table` });
    text(s, [{ text: t, options: { bold: true, color: HEX.cobalt, fontFace: 'Courier New' } }, { text: `  ${d}`, options: { color: HEX.slate } }], { x: colX(1) + 0.45, y, w: colW - 0.9, h: 0.52, fontSize: 13, valign: 'middle', objectName: `${t} label` });
  }
  text(s, 'Data, photos and sessions survive a server restart (tested).', { x: colX(1) + 0.3, y: 5.95, w: colW - 0.6, h: 0.55, fontSize: 12, color: C.accent5, objectName: 'persistence note' });
  await colHead(2, fa.FaVialCircleCheck, 'Testing (verified)');
  const stat = (big, small, y, name) => {
    text(s, big, { x: colX(2) + 0.3, y, w: colW - 0.6, h: 0.75, fontSize: 40, bold: true, color: HEX.cobalt, objectName: `${name} number` });
    text(s, small, { x: colX(2) + 0.3, y: y + 0.75, w: colW - 0.6, h: 0.5, fontSize: 13, color: C.text1, objectName: `${name} label` });
  };
  stat(`${RESULTS.api.passed}/${RESULTS.api.total}`, 'API tests passed: workflow, security, persistence', 2.6, 'api');
  stat(`${RESULTS.browser.passed}/${RESULTS.browser.total}`, `browser tests passed in each of ${RESULTS.browser.runs} consecutive full runs`, 3.9, 'browser');
  text(s, RESULTS.note, { x: colX(2) + 0.3, y: 5.25, w: colW - 0.6, h: 1.35, fontSize: 12, color: C.accent5, objectName: 'testing note' });
  s.addNotes(`Security was built in from the start: hashed passwords, an httpOnly session cookie, role checks on every admin route, protection against cross-site requests, rate limiting on login, and photos re-encoded so their location data is removed. Private details are only shown to the owner, an admin, or a claimant whose claim was approved. The database is SQLite with five tables, including a timeline of every change. For testing, ${RESULTS.api.passed} of ${RESULTS.api.total} API tests pass, and ${RESULTS.browser.passed} of ${RESULTS.browser.total} Playwright browser tests passed in each of ${RESULTS.browser.runs} consecutive full runs, covering guests, members and admins on desktop, tablet and mobile, plus axe accessibility checks. ${RESULTS.speakerNote}`);

  /* 9. Challenges & future */
  s = pres.addSlide({ masterName: 'LGU_CONTENT', sectionTitle: 'Quality' });
  s.addText('Challenges and future improvements', { placeholder: 'title' });
  const half = (W - 2 * MX - 0.4) / 2;
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: MX, y: 1.55, w: half, h: 5.15, rectRadius: 0.15, fill: { color: C.background2 }, line: { type: 'none' }, objectName: 'challenges card' });
  await tile(s, fa.FaTriangleExclamation, MX + 0.3, 1.8, 0.6, { bg: HEX.amber, fg: HEX.navy, name: 'challenges' });
  text(s, 'Challenges we solved', { x: MX + 1.05, y: 1.8, w: half - 1.3, h: 0.6, fontSize: 18, bold: true, color: C.text1, valign: 'middle', objectName: 'challenges heading' });
  const challenges = [
    ['Shared campus internet', 'everyone appears from one IP, so login limits count per account'],
    ['Time zones', 'Pakistan is UTC+5; dates are checked in local time, not server UTC'],
    ['iPhone HEIC photos', 'could not be processed; accepted formats are now clear (JPG, PNG, WebP, GIF)'],
    ['Intermittent browser test', 'traced to timing bugs in the dialog code; fixed, with regression tests'],
    ['Accessibility', 'color contrast and screen-reader labels fixed using axe-core'],
  ];
  text(s, challenges.map(([h, d], i, a) => [{ text: `${h}: `, options: { bold: true, color: HEX.navy, bullet: true } }, { text: d, options: { color: HEX.slate, breakLine: i < a.length - 1 } }]).flat(), { x: MX + 0.3, y: 2.65, w: half - 0.6, h: 3.9, fontSize: 15, paraSpaceAfter: 14, objectName: 'challenges list' });
  const fx = MX + half + 0.4;
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: fx, y: 1.55, w: half, h: 5.15, rectRadius: 0.15, fill: { color: HEX.navy }, line: { type: 'none' }, objectName: 'future card' });
  await tile(s, fa.FaWandMagicSparkles, fx + 0.3, 1.8, 0.6, { bg: HEX.cobalt, name: 'future' });
  text(s, [{ text: 'Future work', options: { bold: true, color: HEX.white } }, { text: '   (not yet implemented)', options: { color: HEX.ice, fontSize: 13 } }], { x: fx + 1.05, y: 1.8, w: half - 1.3, h: 0.6, fontSize: 18, valign: 'middle', objectName: 'future heading' });
  const future = [
    [fa.FaEnvelope, 'Email and SMS notifications'],
    [fa.FaImage, 'Image-based item matching'],
    [fa.FaSliders, 'Smarter search (typo-tolerant, saved searches)'],
    [fa.FaMobileScreen, 'Mobile application'],
    [fa.FaCloudArrowUp, 'University-wide deployment over HTTPS'],
    [fa.FaKey, 'Password reset and email verification'],
  ];
  for (const [i, [Icon, t]] of future.entries()) {
    const y = 2.7 + i * 0.66;
    s.addImage({ data: await iconPng(Icon, HEX.amber), x: fx + 0.35, y: y + 0.07, w: 0.34, h: 0.34, altText: t, objectName: `${t} icon` });
    text(s, t, { x: fx + 0.9, y, w: half - 1.2, h: 0.48, fontSize: 15, color: HEX.white, valign: 'middle', objectName: `${t} text` });
  }
  s.addNotes('Some real challenges came up. Everyone on campus shares one internet address, so a per-address login limit could lock out the whole university; we limit per account instead. Pakistan is five hours ahead of UTC, which made "today" look like a future date late at night, so dates are now checked in local time. iPhone HEIC photos could not be processed, so we accept JPG, PNG, WebP and GIF. One browser test failed intermittently; we traced it to timing bugs in the dialog code, fixed the app and added regression tests. On the right is future work that is not built yet: email and SMS alerts, image-based matching, smarter search, a mobile app, wider deployment, and password reset.');

  /* 10. Conclusion & demo */
  pres.addSection({ title: 'Conclusion' });
  s = pres.addSlide({ masterName: 'LGU_DARK', sectionTitle: 'Conclusion' });
  text(s, 'Conclusion and live demonstration', { x: MX, y: 0.55, w: 9, h: 0.8, fontSize: 34, bold: true, color: HEX.white, valign: 'middle', objectName: 'conclusion title' });
  text(s, 'What we delivered', { x: MX, y: 1.65, w: 5.6, h: 0.4, fontSize: 16, bold: true, color: HEX.amber, objectName: 'delivered label' });
  text(s, [
    'A working, responsive lost and found system for the LGU community',
    'Full cycle: report → verify → claim → verify → return',
    'Admin console with approvals and user management',
    'Secure, accessible and tested',
  ].map((t, i, a) => ({ text: t, options: { bullet: true, breakLine: i < a.length - 1 } })), { x: MX, y: 2.15, w: 5.6, h: 2.6, fontSize: 16, color: HEX.white, paraSpaceAfter: 10, objectName: 'delivered list' });
  const dx = 6.75;
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: dx, y: 1.55, w: W - MX - dx, h: 3.75, rectRadius: 0.15, fill: { color: HEX.ink2 }, line: { type: 'none' }, objectName: 'demo card' });
  text(s, 'Live demo checklist', { x: dx + 0.35, y: 1.8, w: 5, h: 0.4, fontSize: 16, bold: true, color: HEX.amber, objectName: 'demo label' });
  const demo = [
    'Browse and search as a guest',
    'Log in as a member and report a found item with a photo',
    'Admin approves the report',
    'A second member claims it with proof',
    'Admin verifies the claim; contact details appear',
    'Mark the item returned and show its timeline',
  ];
  for (const [i, t] of demo.entries()) {
    const y = 2.35 + i * 0.47;
    s.addShape(pres.shapes.OVAL, { x: dx + 0.35, y: y + 0.04, w: 0.32, h: 0.32, fill: { color: HEX.amber }, line: { type: 'none' }, objectName: `demo step ${i + 1} badge` });
    text(s, String(i + 1), { x: dx + 0.35, y: y + 0.04, w: 0.32, h: 0.32, fontSize: 12, bold: true, color: HEX.navy, align: 'center', valign: 'middle', objectName: `demo step ${i + 1} number` });
    text(s, t, { x: dx + 0.85, y, w: W - MX - dx - 1.1, h: 0.4, fontSize: 15, color: HEX.white, valign: 'middle', objectName: `demo step ${i + 1}` });
  }
  text(s, 'Thank you', { x: MX, y: 5.75, w: 6, h: 0.9, fontSize: 44, bold: true, color: HEX.white, valign: 'middle', objectName: 'thank you' });
  text(s, 'Questions and answers', { x: MX, y: 6.6, w: 6, h: 0.45, fontSize: 18, color: HEX.ice, objectName: 'qa' });
  await tile(s, fa.FaComments, W - MX - 0.9, 5.85, 0.9, { bg: HEX.amber, fg: HEX.navy, name: 'questions' });
  s.addNotes('To conclude: we built a working, responsive lost and found system with the full cycle from report to return, an admin console, and real security and testing behind it. Now a short live demo. Demo accounts: admin is admin@lostfound.local with password Admin@12345; members such as zainab.demo@example.com use Demo@12345. Steps: search as a guest, report a found item as a member, approve it as admin, claim it as another member, verify the claim, then mark it returned and show the timeline. Thank you; we are happy to take questions.');

  await pres.writeFile({ fileName: OUT });
  const theme = process.env.APPLY_THEME_JS;
  if (theme) await require(theme).applyTheme(OUT, THEME);
  console.log(`wrote ${OUT}${theme ? ' (theme applied)' : ''}`);
}
build().catch((e) => { console.error(e); process.exit(1); });

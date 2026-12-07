// Creates the administrator account and, optionally, demo content so the site
// is not empty on first run. Demo users use @example.com addresses; set
// SEED_DEMO=false to start with an empty database.
import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { config } from './config.js';
import { one, run, tx, logEvent } from './db.js';

const daysAgo = (n) => {
  const d = new Date(Date.now() - n * 86400000);
  return { date: d.toISOString().slice(0, 10), ts: d.toISOString().replace('T', ' ').slice(0, 19) };
};

const DEMO_USERS = [
  { name: 'Ayesha Khan', email: 'ayesha.demo@example.com', student_id: 'FA-2023-BSCS-101', phone: '0300 1234567' },
  { name: 'Hamza Ali', email: 'hamza.demo@example.com', student_id: 'SP-2024-BBA-045', phone: '0321 7654321' },
  { name: 'Zainab Raza', email: 'zainab.demo@example.com', student_id: 'FA-2022-BSSE-078', phone: '0333 1112233' },
  { name: 'Usman Tariq', email: 'usman.demo@example.com', student_id: 'FA-2024-BSIT-012', phone: '0345 9988776' },
];

// [type, title, description, category, location, location_note, daysAgo, status, reporterIndex, hidden_details]
const DEMO_ITEMS = [
  ['lost', 'Black HP laptop charger', 'Left my 65W HP charger (blue tip) plugged in near the back row after a lab session. Has a small strip of white tape near the brick.', 'Electronics', 'Computer Labs', 'Lab 3, back row', 1, 'open', 0],
  ['found', 'Student ID card', 'Found an LGU student ID card on a bench near the fountain. Handed it over to the Lost & Found office.', 'ID & Cards', 'Fountain Ground', 'Bench facing the library', 0, 'open', 1, 'Card belongs to a BBA student; first name starts with "S".'],
  ['lost', 'Brown leather wallet', 'Brown bi-fold wallet with CNIC, a few cards and some cash. Probably dropped it in the cafeteria queue during lunch.', 'Bags & Wallets', 'Cafeteria', null, 2, 'open', 2],
  ['found', 'Casio scientific calculator', 'fx-991ES Plus found on a desk after the morning exam. Name scratched off the back.', 'Books & Stationery', 'Academic Block', 'Room 204', 1, 'open', 3, 'Has a small cartoon sticker inside the cover.'],
  ['lost', 'Car keys with blue lanyard', 'Toyota key with a blue university lanyard and a small torch keychain.', 'Keys', 'Parking Area', 'Near the main gate parking', 3, 'open', 1],
  ['found', 'Steel water bottle', 'Silver Milton steel bottle left in the auditorium after the seminar.', 'Water Bottles', 'Auditorium', 'Row C', 2, 'open', 0, 'Initials engraved near the base.'],
  ['found', 'Wireless earbuds case', 'White earbuds charging case (no earbuds inside) found on the library reading table.', 'Electronics', 'Main Library', 'Ground floor reading area', 4, 'open', 2, 'Case has a scratch shaped like an "X" on the lid.'],
  ['lost', 'Grey hoodie', 'Grey zip-up hoodie, size M, left on a chair in the mosque courtyard after Zuhr.', 'Clothing', 'Mosque', null, 5, 'open', 3],
  ['lost', 'Data Structures textbook', 'Lafore "Data Structures & Algorithms in Java", has my notes and highlights inside.', 'Books & Stationery', 'Main Library', '2nd floor', 9, 'resolved', 0],
  ['found', 'Prescription glasses', 'Black-framed glasses in a navy hard case found at the bus stop.', 'Accessories', 'University Transport', 'Route 4 pickup point', 8, 'resolved', 1, 'Case has an optician sticker from Gulberg.'],
  ['found', 'Cricket bat', 'Tape-ball bat with a red grip, left near the pavilion after evening practice.', 'Sports Gear', 'Sports Ground', null, 12, 'resolved', 3, 'Signature in black marker on the back.'],
  ['lost', 'USB flash drive (32 GB)', 'SanDisk 32GB with my FYP files. Very important, reward offered!', 'Electronics', 'Computer Labs', 'Lab 1', 0, 'pending', 2],
];

export async function ensureSeed({ force = false } = {}) {
  if (!one('SELECT id FROM users WHERE email = ?', config.admin.email)) {
    if (config.isProd && !process.env.ADMIN_PASSWORD) {
      throw new Error('Set ADMIN_PASSWORD before the first production start; the default admin password is public.');
    }
    const hash = await bcrypt.hash(config.admin.password, 10);
    run(
      "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')",
      config.admin.name, config.admin.email, hash,
    );
    console.log(`Created admin account ${config.admin.email}${process.env.ADMIN_PASSWORD ? '' : ' (default password: change it!)'}`);
  }

  if (!config.seedDemo && !force) return;
  if (one('SELECT id FROM items LIMIT 1')) {
    if (force) console.log('Database already has reports; demo content not added.');
    return;
  }

  const hash = await bcrypt.hash('Demo@12345', 10);
  const admin = one('SELECT id FROM users WHERE email = ?', config.admin.email);
  tx(() => {
    const ids = DEMO_USERS.map((u) => {
      const existing = one('SELECT id FROM users WHERE email = ?', u.email);
      if (existing) return existing.id;
      return Number(run(
        'INSERT INTO users (name, email, student_id, phone, password_hash) VALUES (?, ?, ?, ?, ?)',
        u.name, u.email, u.student_id, u.phone, hash,
      ).lastInsertRowid);
    });

    for (const [type, title, description, category, location, note, ago, status, who, hidden] of DEMO_ITEMS) {
      const { date, ts } = daysAgo(ago);
      const id = Number(run(
        `INSERT INTO items (type, title, description, category, location, location_note, date_occurred, hidden_details,
                            status, reporter_id, created_at, updated_at, resolved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        type, title, description, category, location, note, date, hidden ?? null,
        status, ids[who], ts, ts, status === 'resolved' ? ts : null,
      ).lastInsertRowid);
      run('INSERT INTO item_events (item_id, actor_id, event, created_at) VALUES (?, ?, ?, ?)', id, ids[who], 'reported', ts);
      if (status !== 'pending') logEvent(id, admin.id, 'approved');
      if (status === 'resolved') logEvent(id, admin.id, 'resolved', 'Returned to owner at the Lost & Found office');
    }

    // One claim waiting for admin verification, so the workflow can be tried immediately.
    const idCard = one("SELECT id FROM items WHERE title = 'Student ID card'");
    if (idCard) {
      run(
        'INSERT INTO claims (item_id, claimant_id, message, proof) VALUES (?, ?, ?, ?)',
        idCard.id, ids[3],
        'I think this is my card. I lost it on Monday near the fountain after my morning class.',
        'My name on the card is Sana (BBA). I can show my CNIC and the fee voucher at the office.',
      );
      logEvent(idCard.id, ids[3], 'claim_submitted');
    }
  });
  console.log('Seeded demo users (password Demo@12345) and sample reports.');
}

// `npm run seed` adds demo content to an empty database even when SEED_DEMO=false.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await ensureSeed({ force: true });
}

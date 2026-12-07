import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
export const UPLOAD_DIR = process.env.UPLOAD_DIR ? path.resolve(process.env.UPLOAD_DIR) : path.join(ROOT, 'uploads');
export const PUBLIC_DIR = path.join(ROOT, 'public');

mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(UPLOAD_DIR, { recursive: true });

/** JWT secret: from the environment, otherwise generated once and kept in data/. */
function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(DATA_DIR, '.jwt-secret');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  const secret = randomBytes(48).toString('hex');
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

export const config = {
  port: Number(process.env.PORT) || 3000,
  isProd: process.env.NODE_ENV === 'production',
  jwtSecret: loadSecret(),
  sessionDays: 7,
  dbFile: process.env.DB_FILE || path.join(DATA_DIR, 'lostfound.db'),
  admin: {
    name: process.env.ADMIN_NAME || 'Lost & Found Office',
    email: (process.env.ADMIN_EMAIL || 'admin@lostfound.local').toLowerCase(),
    password: process.env.ADMIN_PASSWORD || 'Admin@12345',
  },
  seedDemo: process.env.SEED_DEMO !== 'false',
  maxUploadBytes: 5 * 1024 * 1024,
};

export const CATEGORIES = [
  'Electronics', 'ID & Cards', 'Bags & Wallets', 'Books & Stationery',
  'Keys', 'Clothing', 'Accessories', 'Water Bottles', 'Sports Gear', 'Other',
];

export const LOCATIONS = [
  'Main Gate', 'Fountain Ground', 'Main Library', 'Cafeteria', 'Academic Block',
  'Computer Labs', 'Auditorium', 'Mosque', 'Admin Block', 'Sports Ground',
  'Parking Area', 'University Transport', 'Other',
];

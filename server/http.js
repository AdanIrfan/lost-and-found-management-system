// Shared HTTP helpers: errors, validation, auth middleware, uploads.
import jwt from 'jsonwebtoken';
import multer from 'multer';
import sharp from 'sharp';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { unlink } from 'node:fs/promises';
import { config, UPLOAD_DIR } from './config.js';
import { one } from './db.js';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
export const bad = (msg, details) => new HttpError(400, msg, details);
export const notFound = (what = 'Resource') => new HttpError(404, `${what} not found`);
export const forbidden = (msg = 'You do not have permission to do that') => new HttpError(403, msg);

/* ---------- validation ---------- */

/** Trim a string field; enforce required + max length. Returns null for empty optional values. */
export function str(body, key, { required = false, max = 500, min = 0, label = key } = {}) {
  const raw = body?.[key];
  const value = typeof raw === 'string' ? raw.trim() : raw == null ? '' : String(raw).trim();
  if (!value) {
    if (required) throw bad(`${label} is required`, { field: key });
    return null;
  }
  if (value.length < min) throw bad(`${label} must be at least ${min} characters`, { field: key });
  if (value.length > max) throw bad(`${label} must be at most ${max} characters`, { field: key });
  return value;
}

export function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) throw bad(`Invalid ${label}`);
  return value;
}

export function isoDate(value, label = 'Date') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '') || Number.isNaN(Date.parse(value))) {
    throw bad(`${label} must be a valid date`, { field: 'date_occurred' });
  }
  // Allow one day of slack: a user's local "today" can be ahead of the server's UTC date.
  const latest = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  if (value > latest) throw bad(`${label} cannot be in the future`, { field: 'date_occurred' });
  return value;
}

export const intParam = (v) => {
  const n = Number.parseInt(v, 10);
  if (!Number.isSafeInteger(n) || n < 1) throw notFound();
  return n;
};

/* ---------- auth ---------- */

export const COOKIE = 'lf_session';

export function issueSession(res, user) {
  const token = jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: `${config.sessionDays}d` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: config.sessionDays * 24 * 3600 * 1000,
    path: '/',
  });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, { path: '/' });
}

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, name: u.name, email: u.email, student_id: u.student_id, phone: u.phone,
    role: u.role, status: u.status, created_at: u.created_at,
  };
}

/** Attaches req.user when a valid session cookie is present; never rejects. */
export function loadUser(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const { sub } = jwt.verify(token, config.jwtSecret);
      const user = one('SELECT * FROM users WHERE id = ?', sub);
      if (user && user.status === 'active') req.user = user;
    } catch { /* invalid or expired token: treat as signed out */ }
  }
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Please sign in to continue'));
  next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Please sign in to continue'));
  if (req.user.role !== 'admin') return next(forbidden('Administrator access required'));
  next();
}

/**
 * Basic CSRF defence on top of SameSite=Lax cookies: state-changing requests that
 * carry an Origin header must come from this host.
 */
export function sameOrigin(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin) {
    try {
      if (new URL(origin).host !== req.get('host')) return next(forbidden('Cross-site request blocked'));
    } catch {
      return next(forbidden('Cross-site request blocked'));
    }
  }
  next();
}

/**
 * Tiny in-memory rate limiter for auth endpoints. Counts per IP, or per IP + `by(req)`
 * (e.g. the email being signed in to) so one shared campus NAT address does not lock
 * everyone out.
 */
export function rateLimit({ windowMs, max, key, by }) {
  const hits = new Map();
  const middleware = (req, _res, next) => {
    const now = Date.now();
    const id = `${key}:${req.ip}:${by ? by(req) : ''}`;
    const entry = hits.get(id);
    if (!entry || entry.reset < now) {
      hits.set(id, { count: 1, reset: now + windowMs });
    } else if (++entry.count > max) {
      return next(new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.'));
    }
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    next();
  };
  /** Forget the attempts counted for this request's key (e.g. after a successful login). */
  middleware.reset = (req) => hits.delete(`${key}:${req.ip}:${by ? by(req) : ''}`);
  return middleware;
}

/* ---------- uploads ---------- */

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 1, fields: 20 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.includes(file.mimetype)) cb(null, true);
    else cb(bad('Only JPG, PNG, WEBP or GIF images are allowed'));
  },
});

/** Parses a single optional "image" field into req.file (in memory). */
export function imageField(req, res, next) {
  multerUpload.single('image')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return next(bad(err.code === 'LIMIT_FILE_SIZE' ? 'Image must be 5 MB or smaller' : err.message));
    }
    next(err);
  });
}

/**
 * Re-encodes an uploaded image to WebP (max 1280px). Re-encoding validates that the
 * bytes really are an image and strips EXIF metadata such as GPS location.
 */
export async function saveImage(file) {
  if (!file) return null;
  const name = `${Date.now().toString(36)}-${randomBytes(8).toString('hex')}.webp`;
  try {
    await sharp(file.buffer)
      .rotate()
      .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78 })
      .toFile(path.join(UPLOAD_DIR, name));
  } catch {
    throw bad('That file could not be read as an image');
  }
  return `/uploads/${name}`;
}

export async function deleteImage(url) {
  if (!url?.startsWith('/uploads/')) return;
  await unlink(path.join(UPLOAD_DIR, path.basename(url))).catch(() => {});
}

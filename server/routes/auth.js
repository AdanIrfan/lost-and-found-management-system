import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { one, run, all } from '../db.js';
import {
  HttpError, bad, str, issueSession, clearSession, publicUser, requireAuth, rateLimit,
} from '../http.js';

const router = Router();
// Login: 10 attempts per account per IP, plus a generous per-IP ceiling (shared campus networks).
const loginPerAccount = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, key: 'login', by: (req) => String(req.body?.email || '').trim().toLowerCase() });
const loginPerIp = rateLimit({ windowMs: 15 * 60 * 1000, max: 300, key: 'login-ip' });
const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 30, key: 'register' });

// Compared against when the email is unknown, so timing does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) throw bad('Password must be at least 8 characters', { field: 'password' });
  if (pw.length > 128) throw bad('Password is too long', { field: 'password' });
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw bad('Password must contain letters and numbers', { field: 'password' });
  return pw;
}

router.post('/register', registerLimiter, async (req, res) => {
  const name = str(req.body, 'name', { required: true, min: 2, max: 80, label: 'Full name' });
  const email = str(req.body, 'email', { required: true, max: 120, label: 'Email' }).toLowerCase();
  if (!EMAIL_RE.test(email)) throw bad('Please enter a valid email address', { field: 'email' });
  const student_id = str(req.body, 'student_id', { max: 40, label: 'Student / Employee ID' });
  const phone = str(req.body, 'phone', { max: 20, label: 'Phone' });
  if (phone && !/^[+\d][\d\s-]{6,}$/.test(phone)) throw bad('Please enter a valid phone number', { field: 'phone' });
  const password = validatePassword(req.body?.password);

  if (one('SELECT id FROM users WHERE email = ?', email)) {
    throw new HttpError(409, 'An account with this email already exists', { field: 'email' });
  }
  const hash = await bcrypt.hash(password, 10);
  const { lastInsertRowid } = run(
    'INSERT INTO users (name, email, student_id, phone, password_hash) VALUES (?, ?, ?, ?, ?)',
    name, email, student_id, phone, hash,
  );
  const user = one('SELECT * FROM users WHERE id = ?', lastInsertRowid);
  issueSession(res, user);
  res.status(201).json({ user: publicUser(user) });
});

router.post('/login', loginPerIp, loginPerAccount, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const user = email ? one('SELECT * FROM users WHERE email = ?', email) : null;
  const ok = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Incorrect email or password');
  if (user.status !== 'active') throw new HttpError(403, 'This account has been suspended. Please contact the Lost & Found office.');
  loginPerAccount.reset(req); // only failed attempts count towards the per-account limit
  run("UPDATE users SET last_login_at = datetime('now') WHERE id = ?", user.id);
  issueSession(res, user);
  res.json({ user: publicUser(user) });
});

router.post('/logout', (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  if (!req.user) return res.json({ user: null, unread: 0 });
  const { n } = one('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', req.user.id);
  res.json({ user: publicUser(req.user), unread: n });
});

router.patch('/me', requireAuth, async (req, res) => {
  const name = str(req.body, 'name', { required: true, min: 2, max: 80, label: 'Full name' });
  const student_id = str(req.body, 'student_id', { max: 40 });
  const phone = str(req.body, 'phone', { max: 20, label: 'Phone' });
  if (phone && !/^[+\d][\d\s-]{6,}$/.test(phone)) throw bad('Please enter a valid phone number', { field: 'phone' });
  run('UPDATE users SET name = ?, student_id = ?, phone = ? WHERE id = ?', name, student_id, phone, req.user.id);

  if (req.body?.new_password) {
    const current = String(req.body.current_password || '');
    if (!(await bcrypt.compare(current, req.user.password_hash))) {
      throw bad('Current password is incorrect', { field: 'current_password' });
    }
    const hash = await bcrypt.hash(validatePassword(req.body.new_password), 10);
    run('UPDATE users SET password_hash = ? WHERE id = ?', hash, req.user.id);
  }
  res.json({ user: publicUser(one('SELECT * FROM users WHERE id = ?', req.user.id)) });
});

router.get('/me/notifications', requireAuth, (req, res) => {
  res.json({
    notifications: all(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30', req.user.id,
    ),
  });
});

router.post('/me/notifications/read', requireAuth, (req, res) => {
  run("UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL", req.user.id);
  res.json({ ok: true });
});

export default router;

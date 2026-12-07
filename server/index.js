import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { config, PUBLIC_DIR, UPLOAD_DIR } from './config.js';
import { HttpError, loadUser, sameOrigin } from './http.js';
import { ensureSeed } from './seed.js';
import authRoutes from './routes/auth.js';
import itemRoutes from './routes/items.js';
import adminRoutes from './routes/admin.js';

await ensureSeed();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');

app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': [
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "script-src 'self'",
      "connect-src 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
  });
  next();
});

app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(loadUser);

const api = express.Router();
api.use(sameOrigin);
api.use('/auth', authRoutes);
api.use('/admin', adminRoutes);
api.use('/', itemRoutes);
api.use((_req, _res, next) => next(new HttpError(404, 'Endpoint not found')));
app.use('/api', api);

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true }));
app.use(express.static(PUBLIC_DIR, { maxAge: config.isProd ? '1h' : 0, index: 'index.html' }));

// Client-side routes (/browse, /items/12, /admin …) all serve the single-page app.
// Paths that look like files (an extension, or a dotfile such as /.env) and were not
// found above are real 404s.
app.get('/{*splat}', (req, res) => {
  if (path.extname(req.path) || path.basename(req.path).startsWith('.')) return res.status(404).type('text/plain').send('Not found');
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: status >= 500 ? 'Something went wrong on our side. Please try again.' : err.message,
    ...(err.details || {}),
  });
});

app.listen(config.port, () => {
  console.log(`LGU Lost & Found running at http://localhost:${config.port}`);
});

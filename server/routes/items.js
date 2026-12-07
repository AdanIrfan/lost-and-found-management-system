import { Router } from 'express';
import { CATEGORIES, LOCATIONS } from '../config.js';
import { db, one, all, run, tx, logEvent, notify, notifyAdmins } from '../db.js';
import {
  HttpError, bad, forbidden, notFound, str, oneOf, isoDate, intParam,
  requireAuth, imageField, saveImage, deleteImage,
} from '../http.js';

const router = Router();

const PUBLIC_STATUSES = ['open', 'claimed', 'resolved'];
const firstName = (name) => (name || '').split(/\s+/)[0];

const ITEM_SELECT = `
  SELECT i.*, u.name AS reporter_name, u.email AS reporter_email, u.phone AS reporter_phone,
         (SELECT COUNT(*) FROM claims c WHERE c.item_id = i.id AND c.status = 'pending') AS pending_claims
  FROM items i JOIN users u ON u.id = i.reporter_id`;

/**
 * Shapes an item row for a given viewer. Private details (hidden verification details,
 * reporter contact) are only exposed to the reporter, admins, or a claimant whose claim
 * has been approved.
 */
export function serializeItem(row, viewer, { withClaim = true } = {}) {
  const isOwner = viewer && viewer.id === row.reporter_id;
  const isAdmin = viewer?.role === 'admin';
  let myClaim = null;
  if (viewer && withClaim && !isOwner) {
    myClaim = one(
      'SELECT id, status, admin_note, created_at FROM claims WHERE item_id = ? AND claimant_id = ? ORDER BY id DESC LIMIT 1',
      row.id, viewer.id,
    ) || null;
  }
  const contactVisible = isOwner || isAdmin || myClaim?.status === 'approved';
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    description: row.description,
    category: row.category,
    location: row.location,
    location_note: row.location_note,
    date_occurred: row.date_occurred,
    image: row.image,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    resolved_at: row.resolved_at,
    reporter: {
      id: row.reporter_id,
      name: contactVisible ? row.reporter_name : firstName(row.reporter_name),
      ...(contactVisible ? { email: row.reporter_email, phone: row.reporter_phone } : {}),
    },
    is_owner: Boolean(isOwner),
    pending_claims: isOwner || isAdmin ? row.pending_claims : undefined,
    hidden_details: isOwner || isAdmin ? row.hidden_details : undefined,
    admin_note: isOwner || isAdmin ? row.admin_note : undefined,
    my_claim: myClaim,
  };
}

function readItemFields(body, { partial = false } = {}) {
  const req = !partial;
  const out = {};
  const type = body.type ?? (req ? undefined : null);
  if (type != null) out.type = oneOf(type, ['lost', 'found'], 'report type');
  else if (req) throw bad('Please choose lost or found');

  const title = str(body, 'title', { required: req, min: 3, max: 90, label: 'Title' });
  if (title) out.title = title;
  const description = str(body, 'description', { required: req, min: 10, max: 1500, label: 'Description' });
  if (description) out.description = description;
  if (body.category != null || req) out.category = oneOf(body.category, CATEGORIES, 'category');
  if (body.location != null || req) out.location = oneOf(body.location, LOCATIONS, 'location');
  if ('location_note' in body) out.location_note = str(body, 'location_note', { max: 140, label: 'Location details' });
  if (body.date_occurred != null || req) out.date_occurred = isoDate(body.date_occurred);
  if ('hidden_details' in body) out.hidden_details = str(body, 'hidden_details', { max: 500, label: 'Private verification details' });
  return out;
}

/* ---------- reference data ---------- */

router.get('/meta', (_req, res) => {
  res.json({ categories: CATEGORIES, locations: LOCATIONS });
});

/* ---------- browse & search ---------- */

router.get('/items', (req, res) => {
  const q = req.query;
  const where = [];
  const params = {};

  const status = String(q.status || 'active');
  if (status === 'active') where.push("i.status IN ('open','claimed')");
  else if (status === 'all') where.push(`i.status IN (${PUBLIC_STATUSES.map((s) => `'${s}'`).join(',')})`);
  else { oneOf(status, PUBLIC_STATUSES, 'status'); where.push('i.status = $status'); params.status = status; }

  if (q.type) { oneOf(q.type, ['lost', 'found'], 'type'); where.push('i.type = $type'); params.type = q.type; }
  if (q.category) { oneOf(q.category, CATEGORIES, 'category'); where.push('i.category = $category'); params.category = q.category; }
  if (q.location) { oneOf(q.location, LOCATIONS, 'location'); where.push('i.location = $location'); params.location = q.location; }
  if (q.from) { where.push('i.date_occurred >= $from'); params.from = isoDate(q.from, 'From date'); }
  if (q.to) { where.push('i.date_occurred <= $to'); params.to = String(q.to).slice(0, 10); }

  const text = String(q.q || '').trim().slice(0, 80);
  if (text) {
    // Every word must appear in title, description, category or location.
    text.split(/\s+/).slice(0, 6).forEach((word, n) => {
      const key = `w${n}`;
      params[key] = `%${word.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      where.push(`(i.title LIKE $${key} ESCAPE '\\' OR i.description LIKE $${key} ESCAPE '\\'
                   OR i.category LIKE $${key} ESCAPE '\\' OR i.location LIKE $${key} ESCAPE '\\'
                   OR i.location_note LIKE $${key} ESCAPE '\\')`);
    });
  }

  const order = {
    newest: 'i.created_at DESC, i.id DESC',
    oldest: 'i.created_at ASC, i.id ASC',
    date: 'i.date_occurred DESC, i.id DESC',
  }[q.sort] || 'i.created_at DESC, i.id DESC';

  const limit = Math.min(Math.max(Number.parseInt(q.limit, 10) || 12, 1), 48);
  const page = Math.max(Number.parseInt(q.page, 10) || 1, 1);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM items i ${whereSql}`).get(params);
  const rows = db.prepare(`${ITEM_SELECT} ${whereSql} ORDER BY ${order} LIMIT ${limit} OFFSET ${(page - 1) * limit}`).all(params);

  res.json({
    items: rows.map((r) => serializeItem(r, req.user, { withClaim: false })),
    total, page, pages: Math.max(Math.ceil(total / limit), 1),
  });
});

function loadVisibleItem(id, viewer) {
  const row = one(`${ITEM_SELECT} WHERE i.id = ?`, id);
  if (!row) throw notFound('Item');
  const privileged = viewer && (viewer.id === row.reporter_id || viewer.role === 'admin');
  if (!PUBLIC_STATUSES.includes(row.status) && !privileged) throw notFound('Item');
  return row;
}

router.get('/items/:id', (req, res) => {
  const row = loadVisibleItem(intParam(req.params.id), req.user);
  const item = serializeItem(row, req.user);
  const privileged = item.is_owner || req.user?.role === 'admin';

  const timeline = all(
    `SELECT e.event, e.note, e.created_at FROM item_events e WHERE e.item_id = ? ORDER BY e.id ASC`, row.id,
  ).filter((e) => privileged || !['rejected', 'edited'].includes(e.event))
    .map((e) => (privileged ? e : { ...e, note: null }));

  // Similar items of the opposite type help people spot a match.
  const matches = all(
    `${ITEM_SELECT} WHERE i.type != ? AND i.category = ? AND i.status = 'open' AND i.id != ?
     ORDER BY (i.location = ?) DESC, i.created_at DESC LIMIT 4`,
    row.type, row.category, row.id, row.location,
  ).map((r) => serializeItem(r, req.user, { withClaim: false }));

  res.json({ item, timeline, matches });
});

/* ---------- reporting ---------- */

router.post('/items', requireAuth, imageField, async (req, res) => {
  const fields = readItemFields(req.body || {});
  const image = await saveImage(req.file);
  const id = tx(() => {
    const { lastInsertRowid } = run(
      `INSERT INTO items (type, title, description, category, location, location_note, date_occurred, image, hidden_details, reporter_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      fields.type, fields.title, fields.description, fields.category, fields.location,
      fields.location_note ?? null, fields.date_occurred, image, fields.hidden_details ?? null, req.user.id,
    );
    logEvent(lastInsertRowid, req.user.id, 'reported');
    notifyAdmins(`New ${fields.type} report awaiting review`, fields.title, `/admin?tab=reports`);
    return Number(lastInsertRowid);
  });
  const item = serializeItem(one(`${ITEM_SELECT} WHERE i.id = ?`, id), req.user);
  res.status(201).json({ item });
});

router.patch('/items/:id', requireAuth, imageField, async (req, res) => {
  const row = loadVisibleItem(intParam(req.params.id), req.user);
  const isAdmin = req.user.role === 'admin';
  if (row.reporter_id !== req.user.id && !isAdmin) throw forbidden();
  if (!['pending', 'open', 'rejected'].includes(row.status) && !isAdmin) {
    throw bad('This report can no longer be edited');
  }
  const fields = readItemFields(req.body || {}, { partial: true });
  delete fields.type;
  const image = await saveImage(req.file);
  if (image) fields.image = image;
  if (req.body?.remove_image === 'true') fields.image = null;

  const keys = Object.keys(fields);
  if (keys.length) {
    // A rejected report goes back to the review queue when its owner fixes it.
    const resubmit = row.status === 'rejected' && !isAdmin;
    tx(() => {
      run(
        `UPDATE items SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now')
         ${resubmit ? ", status = 'pending', admin_note = NULL" : ''} WHERE id = ?`,
        ...keys.map((k) => fields[k]), row.id,
      );
      logEvent(row.id, req.user.id, resubmit ? 'resubmitted' : 'edited');
      if (resubmit) notifyAdmins('Report resubmitted for review', row.title, '/admin?tab=reports');
    });
    if ('image' in fields && row.image) await deleteImage(row.image);
  }
  res.json({ item: serializeItem(one(`${ITEM_SELECT} WHERE i.id = ?`, row.id), req.user) });
});

/** Reporter (or admin) confirms the item is back with its owner. */
router.post('/items/:id/resolve', requireAuth, (req, res) => {
  const row = loadVisibleItem(intParam(req.params.id), req.user);
  if (row.reporter_id !== req.user.id && req.user.role !== 'admin') throw forbidden();
  if (!['open', 'claimed'].includes(row.status)) throw bad('Only open or claimed reports can be marked as resolved');
  const note = str(req.body, 'note', { max: 300 });
  tx(() => {
    run("UPDATE items SET status = 'resolved', resolved_at = datetime('now'), updated_at = datetime('now') WHERE id = ?", row.id);
    run("UPDATE claims SET status = 'rejected', admin_note = 'Item was resolved', reviewed_at = datetime('now') WHERE item_id = ? AND status = 'pending'", row.id);
    logEvent(row.id, req.user.id, 'resolved', note);
    if (row.reporter_id !== req.user.id) notify(row.reporter_id, 'Your report was marked as resolved', row.title, `/items/${row.id}`);
  });
  res.json({ item: serializeItem(one(`${ITEM_SELECT} WHERE i.id = ?`, row.id), req.user) });
});

router.delete('/items/:id', requireAuth, async (req, res) => {
  const row = loadVisibleItem(intParam(req.params.id), req.user);
  const isAdmin = req.user.role === 'admin';
  if (row.reporter_id !== req.user.id && !isAdmin) throw forbidden();
  if (!isAdmin && row.status === 'claimed') {
    throw bad('A claim on this item has been approved. Mark it resolved instead, or contact the office.');
  }
  run('DELETE FROM items WHERE id = ?', row.id);
  await deleteImage(row.image);
  res.json({ ok: true });
});

/* ---------- claims ---------- */

router.get('/items/:id/claims', requireAuth, (req, res) => {
  const row = loadVisibleItem(intParam(req.params.id), req.user);
  if (row.reporter_id !== req.user.id && req.user.role !== 'admin') throw forbidden();
  // The reporter sees claim status; only admins see the proof text and claimant identity.
  const isAdmin = req.user.role === 'admin';
  const claims = all(
    `SELECT c.*, u.name AS claimant_name, u.email AS claimant_email, u.phone AS claimant_phone, u.student_id AS claimant_student_id
     FROM claims c JOIN users u ON u.id = c.claimant_id WHERE c.item_id = ? ORDER BY c.id DESC`, row.id,
  ).map((c) => {
    const revealed = isAdmin || c.status === 'approved';
    return {
      id: c.id, status: c.status, created_at: c.created_at, reviewed_at: c.reviewed_at,
      message: isAdmin ? c.message : undefined,
      proof: isAdmin ? c.proof : undefined,
      admin_note: c.admin_note,
      claimant: revealed
        ? { name: c.claimant_name, email: c.claimant_email, phone: c.claimant_phone, student_id: isAdmin ? c.claimant_student_id : undefined }
        : { name: firstName(c.claimant_name) },
    };
  });
  res.json({ claims });
});

router.post('/items/:id/claims', requireAuth, (req, res) => {
  const row = loadVisibleItem(intParam(req.params.id), req.user);
  if (row.reporter_id === req.user.id) throw bad('You cannot submit a claim on your own report');
  if (row.status !== 'open') throw bad('This item is no longer accepting claims');
  if (one("SELECT id FROM claims WHERE item_id = ? AND claimant_id = ? AND status IN ('pending','approved')", row.id, req.user.id)) {
    throw new HttpError(409, 'You already have an active claim on this item');
  }
  const message = str(req.body, 'message', { required: true, min: 15, max: 1000, label: 'Message' });
  const proof = str(req.body, 'proof', { required: row.type === 'found', min: 5, max: 1000, label: 'Proof of ownership' });

  const id = tx(() => {
    const { lastInsertRowid } = run(
      'INSERT INTO claims (item_id, claimant_id, message, proof) VALUES (?, ?, ?, ?)',
      row.id, req.user.id, message, proof,
    );
    logEvent(row.id, req.user.id, 'claim_submitted');
    const label = row.type === 'found' ? 'Someone claimed an item you found' : 'Someone may have found your item';
    notify(row.reporter_id, label, `${row.title} — the Lost & Found office will verify it.`, `/items/${row.id}`);
    notifyAdmins('New claim awaiting verification', row.title, '/admin?tab=claims');
    return Number(lastInsertRowid);
  });
  res.status(201).json({ claim: one('SELECT id, status, created_at FROM claims WHERE id = ?', id) });
});

router.get('/me/items', requireAuth, (req, res) => {
  const rows = all(`${ITEM_SELECT} WHERE i.reporter_id = ? ORDER BY i.created_at DESC, i.id DESC`, req.user.id);
  res.json({ items: rows.map((r) => serializeItem(r, req.user, { withClaim: false })) });
});

router.get('/me/claims', requireAuth, (req, res) => {
  const rows = all(
    `SELECT c.id, c.status, c.message, c.proof, c.admin_note, c.created_at, c.reviewed_at,
            i.id AS item_id, i.title, i.type, i.image, i.category, i.location, i.status AS item_status,
            u.name AS reporter_name, u.email AS reporter_email, u.phone AS reporter_phone
     FROM claims c JOIN items i ON i.id = c.item_id JOIN users u ON u.id = i.reporter_id
     WHERE c.claimant_id = ? ORDER BY c.id DESC`, req.user.id,
  );
  res.json({
    claims: rows.map((r) => ({
      id: r.id, status: r.status, message: r.message, proof: r.proof, admin_note: r.admin_note,
      created_at: r.created_at, reviewed_at: r.reviewed_at,
      item: { id: r.item_id, title: r.title, type: r.type, image: r.image, category: r.category, location: r.location, status: r.item_status },
      contact: r.status === 'approved' ? { name: r.reporter_name, email: r.reporter_email, phone: r.reporter_phone } : null,
    })),
  });
});

router.post('/claims/:id/withdraw', requireAuth, (req, res) => {
  const claim = one('SELECT * FROM claims WHERE id = ?', intParam(req.params.id));
  if (!claim || claim.claimant_id !== req.user.id) throw notFound('Claim');
  if (claim.status !== 'pending') throw bad('Only pending claims can be withdrawn');
  tx(() => {
    run("UPDATE claims SET status = 'withdrawn' WHERE id = ?", claim.id);
    logEvent(claim.item_id, req.user.id, 'claim_withdrawn');
  });
  res.json({ ok: true });
});

/* ---------- public statistics ---------- */

router.get('/stats', (_req, res) => {
  const s = one(`
    SELECT
      (SELECT COUNT(*) FROM items WHERE status IN ('open','claimed','resolved')) AS reports,
      (SELECT COUNT(*) FROM items WHERE status = 'resolved') AS recovered,
      (SELECT COUNT(*) FROM items WHERE status = 'open' AND type = 'lost') AS open_lost,
      (SELECT COUNT(*) FROM items WHERE status = 'open' AND type = 'found') AS open_found,
      (SELECT COUNT(*) FROM users WHERE status = 'active') AS users`);
  s.recovery_rate = s.reports ? Math.round((s.recovered / s.reports) * 100) : 0;
  res.json(s);
});

export default router;

import { Router } from 'express';
import { one, all, run, tx, logEvent, notify } from '../db.js';
import { bad, notFound, forbidden, str, oneOf, intParam, requireAdmin, publicUser } from '../http.js';
import { serializeItem } from './items.js';

const router = Router();
router.use(requireAdmin);

router.get('/overview', (_req, res) => {
  const counts = one(`
    SELECT
      (SELECT COUNT(*) FROM items WHERE status = 'pending') AS pending_reports,
      (SELECT COUNT(*) FROM claims WHERE status = 'pending') AS pending_claims,
      (SELECT COUNT(*) FROM items WHERE status = 'open') AS open_items,
      (SELECT COUNT(*) FROM items WHERE status = 'claimed') AS awaiting_handover,
      (SELECT COUNT(*) FROM items WHERE status = 'resolved') AS resolved,
      (SELECT COUNT(*) FROM items) AS total_items,
      (SELECT COUNT(*) FROM users) AS users,
      (SELECT COUNT(*) FROM users WHERE created_at >= datetime('now','-7 days')) AS new_users`);

  // Reports per day for the last 14 days, split by type.
  const daily = all(`
    WITH RECURSIVE days(d) AS (SELECT date('now','-13 days') UNION ALL SELECT date(d,'+1 day') FROM days WHERE d < date('now'))
    SELECT d AS day,
      (SELECT COUNT(*) FROM items WHERE type='lost'  AND date(created_at) = d) AS lost,
      (SELECT COUNT(*) FROM items WHERE type='found' AND date(created_at) = d) AS found
    FROM days`);

  const byCategory = all(`SELECT category, COUNT(*) AS n FROM items GROUP BY category ORDER BY n DESC`);
  const recent = all(`
    SELECT e.event, e.created_at, i.id AS item_id, i.title, u.name AS actor
    FROM item_events e JOIN items i ON i.id = e.item_id LEFT JOIN users u ON u.id = e.actor_id
    ORDER BY e.id DESC LIMIT 12`);

  res.json({ counts, daily, byCategory, recent });
});

/* ---------- reports ---------- */

router.get('/items', (req, res) => {
  const status = req.query.status || 'pending';
  const where = status === 'all' ? '' : 'WHERE i.status = ?';
  if (status !== 'all') oneOf(status, ['pending', 'open', 'claimed', 'resolved', 'rejected'], 'status');
  const text = String(req.query.q || '').trim();
  const params = status === 'all' ? [] : [status];
  let sql = `
    SELECT i.*, u.name AS reporter_name, u.email AS reporter_email, u.phone AS reporter_phone,
           (SELECT COUNT(*) FROM claims c WHERE c.item_id = i.id AND c.status = 'pending') AS pending_claims
    FROM items i JOIN users u ON u.id = i.reporter_id ${where}`;
  if (text) {
    sql += `${where ? ' AND' : ' WHERE'} (i.title LIKE ? OR u.name LIKE ? OR u.email LIKE ?)`;
    params.push(`%${text}%`, `%${text}%`, `%${text}%`);
  }
  sql += ` ORDER BY ${status === 'pending' ? 'i.created_at ASC' : 'i.updated_at DESC'} LIMIT 200`;
  res.json({ items: all(sql, ...params).map((r) => serializeItem(r, req.user, { withClaim: false })) });
});

router.post('/items/:id/review', (req, res) => {
  const item = one('SELECT * FROM items WHERE id = ?', intParam(req.params.id));
  if (!item) throw notFound('Item');
  const action = oneOf(req.body?.action, ['approve', 'reject'], 'action');
  const note = str(req.body, 'note', { required: action === 'reject', max: 400, label: 'Reason' });
  if (!['pending', 'rejected'].includes(item.status) && action === 'reject') throw bad('Only pending reports can be rejected');
  if (!['pending', 'rejected'].includes(item.status) && action === 'approve') throw bad('This report is already published');

  tx(() => {
    run(
      "UPDATE items SET status = ?, admin_note = ?, updated_at = datetime('now') WHERE id = ?",
      action === 'approve' ? 'open' : 'rejected', note, item.id,
    );
    logEvent(item.id, req.user.id, action === 'approve' ? 'approved' : 'rejected', note);
    notify(
      item.reporter_id,
      action === 'approve' ? 'Your report is now live' : 'Your report needs changes',
      action === 'approve' ? item.title : `${item.title}: ${note}`,
      `/items/${item.id}`,
    );
  });
  res.json({ ok: true });
});

/* ---------- claims ---------- */

router.get('/claims', (req, res) => {
  const status = req.query.status || 'pending';
  if (status !== 'all') oneOf(status, ['pending', 'approved', 'rejected', 'withdrawn'], 'status');
  const rows = all(`
    SELECT c.*, i.title, i.type, i.image, i.category, i.location, i.date_occurred, i.hidden_details,
           i.description AS item_description, i.status AS item_status, i.reporter_id,
           cu.name AS claimant_name, cu.email AS claimant_email, cu.phone AS claimant_phone, cu.student_id AS claimant_student_id,
           ru.name AS reporter_name, ru.email AS reporter_email
    FROM claims c
    JOIN items i ON i.id = c.item_id
    JOIN users cu ON cu.id = c.claimant_id
    JOIN users ru ON ru.id = i.reporter_id
    ${status === 'all' ? '' : 'WHERE c.status = ?'}
    ORDER BY ${status === 'pending' ? 'c.created_at ASC' : 'c.id DESC'} LIMIT 200`, ...(status === 'all' ? [] : [status]));

  res.json({
    claims: rows.map((r) => ({
      id: r.id, status: r.status, message: r.message, proof: r.proof, admin_note: r.admin_note,
      created_at: r.created_at, reviewed_at: r.reviewed_at,
      claimant: { name: r.claimant_name, email: r.claimant_email, phone: r.claimant_phone, student_id: r.claimant_student_id },
      item: {
        id: r.item_id, title: r.title, type: r.type, image: r.image, category: r.category, location: r.location,
        date_occurred: r.date_occurred, description: r.item_description, hidden_details: r.hidden_details,
        status: r.item_status, reporter: { name: r.reporter_name, email: r.reporter_email },
      },
    })),
  });
});

router.post('/claims/:id/review', (req, res) => {
  const claim = one('SELECT * FROM claims WHERE id = ?', intParam(req.params.id));
  if (!claim) throw notFound('Claim');
  if (claim.status !== 'pending') throw bad('This claim has already been reviewed');
  const item = one('SELECT * FROM items WHERE id = ?', claim.item_id);
  const action = oneOf(req.body?.action, ['approve', 'reject'], 'action');
  const note = str(req.body, 'note', { required: action === 'reject', max: 400, label: 'Reason' });
  if (action === 'approve' && item.status !== 'open') throw bad('The item is no longer open for claims');

  tx(() => {
    run(
      "UPDATE claims SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?",
      action === 'approve' ? 'approved' : 'rejected', note, req.user.id, claim.id,
    );
    if (action === 'approve') {
      run("UPDATE items SET status = 'claimed', updated_at = datetime('now') WHERE id = ?", item.id);
      // Other pending claims on the same item can no longer succeed.
      for (const other of all("SELECT id, claimant_id FROM claims WHERE item_id = ? AND status = 'pending'", item.id)) {
        run("UPDATE claims SET status = 'rejected', admin_note = 'Another claim was verified for this item', reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?", req.user.id, other.id);
        notify(other.claimant_id, 'Your claim was not approved', `${item.title}: another claim was verified.`, '/dashboard?tab=claims');
      }
      logEvent(item.id, req.user.id, 'claim_approved', note);
      notify(claim.claimant_id, 'Your claim was approved 🎉', `${item.title}: contact details are now visible in your dashboard.`, '/dashboard?tab=claims');
      notify(item.reporter_id, 'A claim on your report was verified', `${item.title}: you can now see the claimant's contact details.`, `/items/${item.id}`);
    } else {
      logEvent(item.id, req.user.id, 'claim_rejected', note);
      notify(claim.claimant_id, 'Your claim was not approved', `${item.title}: ${note}`, '/dashboard?tab=claims');
    }
  });
  res.json({ ok: true });
});

/* ---------- users ---------- */

router.get('/users', (req, res) => {
  const text = String(req.query.q || '').trim();
  const rows = all(`
    SELECT u.*,
      (SELECT COUNT(*) FROM items WHERE reporter_id = u.id) AS reports,
      (SELECT COUNT(*) FROM claims WHERE claimant_id = u.id) AS claims
    FROM users u
    ${text ? 'WHERE u.name LIKE ? OR u.email LIKE ? OR u.student_id LIKE ?' : ''}
    ORDER BY u.created_at DESC LIMIT 300`, ...(text ? [`%${text}%`, `%${text}%`, `%${text}%`] : []));
  res.json({
    users: rows.map((u) => ({ ...publicUser(u), last_login_at: u.last_login_at, reports: u.reports, claims: u.claims })),
  });
});

router.patch('/users/:id', (req, res) => {
  const user = one('SELECT * FROM users WHERE id = ?', intParam(req.params.id));
  if (!user) throw notFound('User');
  if (user.id === req.user.id) throw forbidden('You cannot change your own role or status');
  const role = req.body?.role != null ? oneOf(req.body.role, ['user', 'admin'], 'role') : user.role;
  const status = req.body?.status != null ? oneOf(req.body.status, ['active', 'suspended'], 'status') : user.status;
  run('UPDATE users SET role = ?, status = ? WHERE id = ?', role, status, user.id);
  res.json({ user: publicUser(one('SELECT * FROM users WHERE id = ?', user.id)) });
});

export default router;

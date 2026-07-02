'use strict';

const express = require('express');
const router  = express.Router();
const { pool } = require('../database/db');

// GET /api/tickets?user_id=&status=
router.get('/', async (req, res) => {
  try {
    const { user_id, status } = req.query;
    let query = `SELECT t.id, t.title, t.description, t.category, t.priority, t.status,
                        t.assigned_to, t.resolution_notes, t.created_at, t.updated_at,
                        u.name as user_name, u.department
                 FROM tickets t
                 JOIN users u ON t.user_id = u.id
                 WHERE 1=1`;
    const values = [];
    let idx = 1;

    if (user_id)              { query += ` AND t.user_id = $${idx++}`;  values.push(user_id); }
    if (status && status !== 'all') { query += ` AND t.status = $${idx++}`; values.push(status);  }

    query += ' ORDER BY t.created_at DESC LIMIT 50';

    const result = await pool.query(query, values);
    res.json({ tickets: result.rows, count: result.rows.length });
  } catch (err) {
    console.error('[Tickets Route] GET /', err.message);
    res.status(500).json({ error: 'Failed to fetch tickets' });
  }
});

// GET /api/tickets/:id
router.get('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT t.*, u.name as user_name, u.department
       FROM tickets t JOIN users u ON t.user_id = u.id
       WHERE t.id = $1`,
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Ticket not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('[Tickets Route] GET /:id', err.message);
    res.status(500).json({ error: 'Failed to fetch ticket' });
  }
});

module.exports = router;

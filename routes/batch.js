'use strict';

const express = require('express');
const router  = express.Router();
const { pool } = require('../database/db');
const { analyzeTickets } = require('../ai/batchService');

// POST /api/batch/analyze
router.post('/analyze', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, title, description, category, priority, status, created_at
       FROM tickets
       WHERE status IN ('open', 'in_progress')
       ORDER BY
         CASE priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
         created_at ASC
       LIMIT 20`
    );

    if (result.rows.length === 0) {
      return res.json({ message: 'No open tickets to analyze', count: 0, results: [] });
    }

    const analysis = await analyzeTickets(result.rows);
    res.json(analysis);

  } catch (err) {
    console.error('[Batch Route]', err.message);
    res.status(500).json({ error: 'Batch analysis failed. Please try again.' });
  }
});

module.exports = router;

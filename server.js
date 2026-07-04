'use strict';

require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const path    = require('path');
const { testConnection, pool } = require('./database/db');

const app  = express();
const PORT = process.env.PORT || 3001;

// ── Middleware ─────────────────────────────────────────────────────
app.use(cors({
  origin: ['http://localhost:3001', 'http://localhost:5500', 'http://127.0.0.1:5500'],
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
}));
app.use(express.json({ limit: '10mb' }));

// Request logger
app.use((req, res, next) => {
  const ts = new Date().toISOString().substring(11, 23);
  console.log(`[${ts}] ${req.method} ${req.path}`);
  next();
});

// ── Static frontend ────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── API Routes ─────────────────────────────────────────────────────
app.use('/api/chat',     require('./routes/chat'));
app.use('/api/batch',    require('./routes/batch'));
app.use('/api/tickets',  require('./routes/tickets'));
app.use('/api/sessions', require('./routes/sessions'));

// GET /api/users/default — hardcoded demo user (no login screen)
// [IMPORTANT NOTE 7] Authentication is intentionally simplified for demo
app.get('/api/users/default', async (req, res) => {
  try {
    const email  = process.env.DEFAULT_USER_EMAIL || 'john.smith@techcorp.com';
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    if (result.rows.length === 0) {
      const fallback = await pool.query('SELECT * FROM users ORDER BY created_at LIMIT 1');
      return res.json(fallback.rows[0] || null);
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('[Users] default:', err.message);
    res.status(500).json({ error: 'Failed to fetch default user' });
  }
});

// GET /api/config — expose UI-relevant environment variables
app.get('/api/config', (req, res) => {
  res.json({
    maxContextTokens: parseInt(process.env.MAX_CONTEXT_TOKENS) || 2048,
    compactThresholdRatio: 0.8
  });
});

// GET /api/status — all system services for the status sidebar
app.get('/api/status', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM system_status ORDER BY service_name');
    res.json({ services: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch system status' });
  }
});

// GET /api/users — list all users (for admin panel)
app.get('/api/users', async (req, res) => {
  try {
    const result = await pool.query('SELECT id, name, email, department, role FROM users ORDER BY department, name');
    res.json({ users: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// GET /presentation — serves the workshop slides
app.get('/presentation', (req, res) => {
  res.sendFile(path.join(__dirname, 'presentation', 'index.html'));
});

// SPA catch-all
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Start ──────────────────────────────────────────────────────────
async function start() {
  try {
    await testConnection();
    app.listen(PORT, () => {
      const dbUrl = (process.env.DATABASE_URL || '').replace(/:([^:@]*)@/, ':***@');
      console.log(`\n⚡ IT Helpdesk AI Chatbot`);
      console.log(`   App:          http://localhost:${PORT}`);
      console.log(`   Presentation: http://localhost:${PORT}/presentation`);
      console.log(`   DB:  ${dbUrl}`);
      console.log('');
    });
  } catch (err) {
    console.error('❌ Failed to start:', err.message);
    process.exit(1);
  }
}

start();

'use strict';

const express = require('express');
const router  = express.Router();
const { v4: uuidv4 } = require('uuid');
const { sendMessage } = require('../ai/chatService');
const { moderateInput } = require('../ai/moderationService');

// POST /api/chat
router.post('/', async (req, res) => {
  const { session_id, user_id, message } = req.body;

  if (!user_id || !message) {
    return res.status(400).json({ error: 'user_id and message are required' });
  }

  const sessionId = session_id || uuidv4();

  // Set headers for SSE
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const onEvent = (type, data) => {
    res.write(`data: ${JSON.stringify({ type, data })}\n\n`);
  };

  try {
    // [LAYER 3: Moderation API] — screen before processing
    onEvent('action', '🛡️ Calling Moderation API endpoint...');
    await moderateInput(message);

    const result = await sendMessage(sessionId, user_id, message, onEvent);
    
    // Send final result
    onEvent('done', { session_id: sessionId, ...result });
    res.end();

  } catch (err) {
    if (err.code === 'CONTENT_FLAGGED') {
      onEvent('error', {
        error: 'Your message was flagged by content moderation.',
        code: 'CONTENT_FLAGGED',
        categories: err.categories
      });
    } else {
      console.error('[Chat Route]', err.message);
      onEvent('error', {
        error: 'AI service temporarily unavailable. Please try again.',
        code: err.code || 'INTERNAL_ERROR'
      });
    }
    res.end();
  }
});

// POST /api/chat/compact
router.post('/compact', async (req, res) => {
  const { session_id } = req.body;
  if (!session_id) return res.status(400).json({ error: 'session_id is required' });

  try {
    const { forceCompact } = require('../ai/chatService');
    const stats = await forceCompact(session_id);
    res.json({ success: true, stats });
  } catch (err) {
    console.error('[Chat Route] compact:', err.message);
    res.status(500).json({ error: 'Failed to compact' });
  }
});

module.exports = router;

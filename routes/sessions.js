'use strict';

const express = require('express');
const router = express.Router();
const { pool } = require('../database/db');

// GET /api/sessions?user_id=
router.get('/', async (req, res) => {
  const { user_id } = req.query;
  if (!user_id) return res.status(400).json({ error: 'user_id is required' });

  try {
    const result = await pool.query(
      `SELECT
         session_id,
         MIN(created_at)  AS started_at,
         MAX(created_at)  AS last_message_at,
         COUNT(*)         AS message_count,
         (SELECT content
          FROM conversation_history sub
          WHERE sub.session_id = ch.session_id
            AND sub.role = 'user'
          ORDER BY sub.created_at ASC
          LIMIT 1)        AS first_user_message
       FROM conversation_history ch
       WHERE user_id = $1
       GROUP BY session_id
       ORDER BY last_message_at DESC
       LIMIT 20`,
      [user_id]
    );
    res.json({ sessions: result.rows });
  } catch (err) {
    console.error('[Sessions Route] GET /', err.message);
    res.status(500).json({ error: 'Failed to fetch sessions' });
  }
});

// GET /api/sessions/:id/export — downloads a .md conversation log
router.get('/:id/export', async (req, res) => {
  const sessionId = req.params.id;
  try {
    const msgResult = await pool.query(
      `SELECT ch.role, ch.content, ch.tool_call_id, ch.tool_name, ch.created_at,
              u.name as user_name, u.department, u.id as user_id
       FROM conversation_history ch
       LEFT JOIN users u ON ch.user_id = u.id
       WHERE ch.session_id = $1
       ORDER BY ch.created_at ASC`,
      [sessionId]
    );

    if (msgResult.rows.length === 0) {
      return res.status(404).json({ error: 'Session not found or empty' });
    }

    const messages = msgResult.rows;
    const userName = messages.find(m => m.user_name)?.user_name || 'Unknown User';
    const department = messages.find(m => m.department)?.department || '';
    const userId = messages.find(m => m.user_id)?.user_id;
    const startDate = messages[0].created_at;
    const userMsgs = messages.filter(m => m.role === 'user');
    const toolCalls = messages.filter(m => m.role === 'tool');

    // Tickets created during this session window
    let createdTickets = [];
    if (userId) {
      const ticketRes = await pool.query(
        `SELECT id, title, priority, status
         FROM tickets
         WHERE user_id = $1
           AND created_at BETWEEN $2 AND $3`,
        [userId, messages[0].created_at, messages[messages.length - 1].created_at]
      );
      createdTickets = ticketRes.rows;
    }

    // ── Build markdown ─────────────────────────────────────────
    let md = `# IT Helpdesk Conversation Log\n`;
    md += `**Session ID**: \`${sessionId}\`\n`;
    md += `**User**: ${userName}${department ? ` — ${department}` : ''}\n`;
    md += `**Date**: ${new Date(startDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}\n`;
    md += `**Total turns**: ${userMsgs.length}\n\n---\n\n`;

    // Re-build system prompt to show exactly what was used (for proof of Few-Shot / Role Priming)
    const { buildSystemPrompt, COT_INSTRUCTION } = require('../ai/prompts');
    const systemPrompt = buildSystemPrompt({ name: userName, department }) + COT_INSTRUCTION;

    md += `<details>\n<summary><b>🧠 View AI System Prompt (Role Priming & Few-Shot)</b></summary>\n\n`;
    md += `> This is the hidden instruction set injected into the AI's brain before the chat begins:\n\n`;
    md += `\`\`\`text\n${systemPrompt}\n\`\`\`\n`;
    md += `</details>\n\n---\n\n## Conversation\n\n`;

    for (const msg of messages) {
      const t = new Date(msg.created_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

      if (msg.role === 'user') {
        md += `**[${userName}]** ${t}\n${msg.content}\n\n`;

      } else if (msg.role === 'assistant') {
        // Skip serialized tool_call messages (not human-readable)
        if (msg.content && msg.content.startsWith('[TOOL_CALLS]')) continue;

        if (msg.content && msg.content.startsWith('[API_LOG]')) {
          try {
            const log = JSON.parse(msg.content.replace('[API_LOG]', ''));
            md += `> ☁️ **API Call to ${log.endpoint}** (\`${log.deployment}\`)\n`;
            md += `> - Payload Size: ${log.payload_messages} messages\n`;
            if (log.usage) {
              md += `> - Tokens Used: ${log.usage.prompt_tokens} prompt / ${log.usage.completion_tokens} completion\n`;
            }
            if (log.payload) {
              md += `>\n> <details><summary><b>🔍 View Full API Payload</b></summary>\n>\n> \`\`\`json\n> ${JSON.stringify(log.payload, null, 2).replace(/\n/g, '\n> ')}\n> \`\`\`\n>\n> </details>\n`;
            }
            md += `\n`;
          } catch (e) { }
          continue;
        }

        const cotTag = msg.content && msg.content.includes('Let me think through') ? ' `[🧠 Chain-of-Thought]`' : '';
        md += `**[Alex — IT Assistant]** ${t}${cotTag}\n${msg.content || ''}\n\n`;

      } else if (msg.role === 'tool') {
        let resultStr = '';
        try {
          const parsed = JSON.parse(msg.content || '{}');
          resultStr = JSON.stringify(parsed, null, 2);
          if (resultStr.length > 600) resultStr = resultStr.substring(0, 600) + '\n  ...(truncated)';
        } catch { resultStr = msg.content || ''; }
        md += `**[🔧 Tool Call: \`${msg.tool_name || 'unknown'}\`]**\n\`\`\`json\n${resultStr}\n\`\`\`\n\n`;
      }
    }

    if (createdTickets.length > 0) {
      md += `---\n\n## Tickets Created This Session\n`;
      md += `| Ticket ID | Title | Priority | Status |\n|---|---|---|---|\n`;
      createdTickets.forEach(t => {
        md += `| \`${t.id.substring(0, 8)}...\` | ${t.title} | **${t.priority}** | ${t.status} |\n`;
      });
      md += '\n';
    }



    const filename = `session_${sessionId.substring(0, 8)}_${new Date(startDate).toISOString().split('T')[0]}.md`;
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(md);

  } catch (err) {
    console.error('[Sessions Route] export:', err.message);
    res.status(500).json({ error: 'Export failed: ' + err.message });
  }
});

module.exports = router;

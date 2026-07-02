'use strict';

const { pool } = require('../database/db');

// ============================================================
// Tool handlers — each function executes a tool call from the AI.
// [LAYER 2: Tool-First Anti-Hallucination Policy]
// All data comes from the database. Handlers return clear error
// objects when data is not found, so the AI cannot fabricate info.
// ============================================================

async function executeToolCall(toolName, args, user) {
  console.log(`[ToolService] 🔧 ${toolName}`, JSON.stringify(args));
  switch (toolName) {
    case 'create_ticket':          return handleCreateTicket(args, user);
    case 'get_ticket_status':      return handleGetTicketStatus(args);
    case 'update_ticket':          return handleUpdateTicket(args);
    case 'list_user_tickets':      return handleListUserTickets(args, user);
    case 'search_knowledge_base':  return handleSearchKnowledgeBase(args);
    case 'check_system_status':    return handleCheckSystemStatus(args);
    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

// ── Tool 1: create_ticket ─────────────────────────────────────────
async function handleCreateTicket(args, user) {
  const { title, description, category, priority } = args;
  const result = await pool.query(
    `INSERT INTO tickets (user_id, title, description, category, priority, status)
     VALUES ($1, $2, $3, $4, $5, 'open')
     RETURNING id, title, category, priority, status, created_at`,
    [user.id, title, description, category, priority]
  );
  const t = result.rows[0];
  console.log(`[ToolService] ✅ Ticket created: ${t.id}`);
  return {
    success: true,
    ticket_id: t.id,
    title: t.title,
    category: t.category,
    priority: t.priority,
    status: t.status,
    created_at: t.created_at,
    message: `Support ticket created successfully. Your ticket ID is: ${t.id}`
  };
}

// ── Tool 2: get_ticket_status ─────────────────────────────────────
async function handleGetTicketStatus(args) {
  const { ticket_id } = args;
  const result = await pool.query(
    `SELECT t.*, u.name as created_by_name, u.department
     FROM tickets t JOIN users u ON t.user_id = u.id
     WHERE t.id = $1`,
    [ticket_id]
  );
  if (result.rows.length === 0) {
    return { error: 'Ticket not found', ticket_id, message: 'No ticket exists with this ID.' };
  }
  const t = result.rows[0];
  return {
    ticket_id: t.id, title: t.title, description: t.description,
    category: t.category, priority: t.priority, status: t.status,
    assigned_to: t.assigned_to, resolution_notes: t.resolution_notes,
    created_by: t.created_by_name, department: t.department,
    created_at: t.created_at, updated_at: t.updated_at
  };
}

// ── Tool 3: update_ticket ─────────────────────────────────────────
async function handleUpdateTicket(args) {
  const { ticket_id, status, notes } = args;
  const updates = ['updated_at = NOW()'];
  const values = [ticket_id];
  let idx = 2;

  if (status) { updates.push(`status = $${idx++}`); values.push(status); }
  if (notes)  { updates.push(`resolution_notes = $${idx++}`); values.push(notes); }

  if (updates.length === 1) return { error: 'No updates provided. Specify status and/or notes.' };

  const result = await pool.query(
    `UPDATE tickets SET ${updates.join(', ')} WHERE id = $1
     RETURNING id, title, status, resolution_notes`,
    values
  );
  if (result.rows.length === 0) return { error: 'Ticket not found', ticket_id };
  const t = result.rows[0];
  return {
    success: true, ticket_id: t.id, title: t.title,
    new_status: t.status, resolution_notes: t.resolution_notes,
    message: `Ticket ${t.id} updated successfully`
  };
}

// ── Tool 4: list_user_tickets ─────────────────────────────────────
async function handleListUserTickets(args, user) {
  const filter = args.status_filter || 'all';
  let query = `SELECT id, title, category, priority, status, assigned_to, created_at, updated_at
               FROM tickets WHERE user_id = $1`;
  const values = [user.id];
  if (filter !== 'all') { query += ' AND status = $2'; values.push(filter); }
  query += ' ORDER BY created_at DESC LIMIT 20';

  const result = await pool.query(query, values);
  return {
    user: user.name, filter,
    count: result.rows.length,
    tickets: result.rows.map(t => ({
      ticket_id: t.id, title: t.title, category: t.category,
      priority: t.priority, status: t.status,
      assigned_to: t.assigned_to || 'Unassigned',
      created_at: t.created_at, updated_at: t.updated_at
    }))
  };
}

// ── Tool 5: search_knowledge_base ────────────────────────────────
async function handleSearchKnowledgeBase(args) {
  const { query, category } = args;
  let sql = `SELECT id, title, category, problem_description, solution_steps, tags
             FROM kb_articles
             WHERE (title ILIKE $1 OR problem_description ILIKE $1 OR tags::text ILIKE $1)`;
  const values = [`%${query}%`];
  if (category && category !== 'any') { sql += ' AND category = $2'; values.push(category); }
  sql += ' ORDER BY title LIMIT 3';

  const result = await pool.query(sql, values);
  if (result.rows.length === 0) {
    return {
      found: false, query,
      message: 'No KB articles match this query. You may need to create a support ticket.',
      articles: []
    };
  }
  return {
    found: true, query, count: result.rows.length,
    articles: result.rows.map(a => ({
      article_id: a.id, title: a.title, category: a.category,
      problem_description: a.problem_description,
      solution_steps: a.solution_steps, tags: a.tags
    }))
  };
}

// ── Tool 6: check_system_status ──────────────────────────────────
async function handleCheckSystemStatus(args) {
  const { service_name } = args;
  const result = await pool.query(
    `SELECT service_name, status, message, last_checked
     FROM system_status WHERE service_name ILIKE $1`,
    [service_name]
  );
  if (result.rows.length === 0) {
    return {
      service: service_name, known: false,
      message: `"${service_name}" is not in monitored services. Available: Email, VPN, Slack, GitHub, Jira, Zoom, SharePoint, Teams.`
    };
  }
  const s = result.rows[0];
  return {
    service: s.service_name, known: true, status: s.status,
    message: s.message || (s.status === 'operational' ? 'All systems normal.' : null),
    last_checked: s.last_checked
  };
}

module.exports = { executeToolCall };

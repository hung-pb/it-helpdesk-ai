'use strict';

const { pool } = require('../database/db');
const { openai, DEPLOYMENT } = require('../config/openai');
const { buildSystemPrompt, PRIMING_MESSAGE, COT_INSTRUCTION, COMPACT_SYSTEM_PROMPT } = require('./prompts');
const { TOOLS } = require('./tools');
const { executeToolCall } = require('./toolHandlers');

const MAX_CONTEXT_TOKENS = parseInt(process.env.MAX_CONTEXT_TOKENS) || 2048;
const COMPACT_THRESHOLD_RATIO = 0.8; // Compact when reaching 80% of window
const KEEP_RECENT = 5;

// ── DB helpers ────────────────────────────────────────────────────

async function loadHistory(sessionId) {
  const result = await pool.query(
    `SELECT role, content, tool_call_id, tool_name
     FROM conversation_history
     WHERE session_id = $1
     ORDER BY created_at ASC`,
    [sessionId]
  );

  return result.rows.reduce((acc, row) => {
    // Ignore internal API logs so they don't pollute OpenAI context
    if (row.role === 'assistant' && row.content && row.content.startsWith('[API_LOG]')) {
      return acc;
    }
    
    // If we hit a compact summary, reset the accumulated history
    if (row.role === 'assistant' && row.content && row.content.startsWith('[COMPACT_SUMMARY]')) {
      const summaryText = row.content.replace('[COMPACT_SUMMARY]', '');
      return [{ role: 'system', content: `[CONVERSATION SUMMARY — earlier context]: ${summaryText}` }];
    }

    const msg = { role: row.role };
    if (row.tool_call_id) msg.tool_call_id = row.tool_call_id;
    if (row.tool_name)    msg.name = row.tool_name;

    // Reconstruct assistant messages that contain serialized tool_calls
    if (row.role === 'assistant' && row.content && row.content.startsWith('[TOOL_CALLS]')) {
      try {
        msg.tool_calls = JSON.parse(row.content.replace('[TOOL_CALLS]', ''));
        msg.content = null;
      } catch {
        msg.content = row.content;
      }
    } else {
      msg.content = row.content;
    }
    acc.push(msg);
    return acc;
  }, []);
}

async function saveMessage(sessionId, userId, role, content, toolCallId = null, toolName = null) {
  await pool.query(
    `INSERT INTO conversation_history (session_id, user_id, role, content, tool_call_id, tool_name)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [sessionId, userId, role, content, toolCallId, toolName]
  );
}

async function getUserById(userId) {
  const result = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
  return result.rows[0] || null;
}

// ── [TECHNIQUE: Compacting] ───────────────────────────────────────

async function compactIfNeeded(sessionId, history, onEvent) {
  if (history.length <= KEEP_RECENT) return history;

  // Find the last known token usage from DB
  const logRes = await pool.query(
    `SELECT content FROM conversation_history 
     WHERE session_id = $1 AND role = 'assistant' AND content LIKE '[API_LOG]%' 
     ORDER BY created_at DESC LIMIT 1`, [sessionId]
  );

  let totalTokens = 0;
  if (logRes.rows.length > 0) {
    try {
      const log = JSON.parse(logRes.rows[0].content.replace('[API_LOG]', ''));
      totalTokens = log.usage ? log.usage.total_tokens : 0;
    } catch(e) {}
  } else {
    // Fallback: estimate 1 token per 4 chars
    const rawString = history.map(m => m.content || '').join(' ');
    totalTokens = Math.floor(rawString.length / 4);
  }

  const threshold = MAX_CONTEXT_TOKENS * COMPACT_THRESHOLD_RATIO;
  
  if (totalTokens < threshold) {
    return history; // Still safe
  }

  const toCompact = history.slice(0, -KEEP_RECENT);
  const recent    = history.slice(-KEEP_RECENT);

  console.log(`[ChatService] 🗜️  Compacting triggered: ${totalTokens} tokens > ${threshold} limit`);
  if (onEvent) onEvent('action', `🗜️ Compacting context (${totalTokens} / ${MAX_CONTEXT_TOKENS} tokens) to prevent overflow...`);

  try {
    const conversationText = toCompact.map(m => {
      const text = m.content ? (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)) : `[Tool call: ${JSON.stringify(m.tool_calls)}]`;
      return `${m.role.toUpperCase()}: ${text}`;
    }).join('\n\n');

    const summaryResponse = await openai.chat.completions.create({
      model: DEPLOYMENT,
      messages: [
        { role: 'user', content: `${COMPACT_SYSTEM_PROMPT}\n\nCONVERSATION LOG:\n${conversationText}` }
      ],
      max_completion_tokens: 1500
    });

    const summary = summaryResponse.choices[0].message.content;
    console.log(`[ChatService] ✅ Auto compact result length: ${summary ? summary.length : 0}`);
    console.log(`[ChatService] Auto summary text:`, summary);

    return [
      { role: 'system', content: `[CONVERSATION SUMMARY — earlier context]: ${summary}` },
      ...recent
    ];
  } catch (err) {
    console.error('[ChatService] ⚠️  Compacting failed, using window only:', err.message);
    return history;
  }
}

async function forceCompact(sessionId) {
  const history = await loadHistory(sessionId);
  if (history.length <= 1) return null; // Nothing to compact

  console.log(`[ChatService] 🗜️ Manual compacting triggered for session ${sessionId}`);

  try {
    const conversationText = history.map(m => {
      const text = m.content ? (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)) : `[Tool call: ${JSON.stringify(m.tool_calls)}]`;
      return `${m.role.toUpperCase()}: ${text}`;
    }).join('\n\n');

    console.log(`[ChatService] Sending to OpenAI for compacting:`, conversationText);

    const summaryResponse = await openai.chat.completions.create({
      model: DEPLOYMENT,
      messages: [
        { role: 'user', content: `${COMPACT_SYSTEM_PROMPT}\n\nCONVERSATION LOG:\n${conversationText}` }
      ],
      max_completion_tokens: 1500
    });

    const summary = summaryResponse.choices[0].message.content;
    console.log(`[ChatService] ✅ Force compact result length: ${summary ? summary.length : 0}`);
    console.log(`[ChatService] Summary text:`, summary);
    
    const res = await pool.query('SELECT user_id FROM conversation_history WHERE session_id = $1 LIMIT 1', [sessionId]);
    const userId = res.rows[0]?.user_id;

    if (userId) {
      await saveMessage(sessionId, userId, 'assistant', '[COMPACT_SUMMARY]' + summary);
    }

    return {
      contextWindowSize: Math.floor(summary.length / 4),
      maxWindowSize: MAX_CONTEXT_TOKENS,
      compactThreshold: Math.floor(MAX_CONTEXT_TOKENS * COMPACT_THRESHOLD_RATIO),
      totalMessages: 1,
      techniques: {
        roleP: true, fewShot: true, cot: false, functionCalling: false, slidingWindow: false, compacting: true
      }
    };
  } catch (err) {
    console.error('[ChatService] ❌ Force compact failed:', err.message);
    throw err;
  }
}

// ── [TECHNIQUE: Function Calling — while loop] ────────────────────

async function runWithTools(messages, user, sessionId, userId, onEvent) {
  const toolCallsMade = [];

  if (onEvent) onEvent('action', `☁️ Calling Azure API [${DEPLOYMENT}] with payload size: ${messages.length} messages`);

  let response = await openai.chat.completions.create({
    model: DEPLOYMENT,
    messages,
    tools: TOOLS
  });

  await saveMessage(
    sessionId, userId, 'assistant',
    '[API_LOG]' + JSON.stringify({
      endpoint: 'Azure OpenAI',
      deployment: DEPLOYMENT,
      payload_messages: messages.length,
      usage: response.usage,
      payload: messages
    })
  );

  // [IMPORTANT NOTE 2] WHILE loop — not if — handles chained/parallel tool calls
  while (response.choices[0].finish_reason === 'tool_calls') {
    const assistantMessage = response.choices[0].message;
    messages.push(assistantMessage);

    // [IMPORTANT NOTE 6] Serialize tool_calls array for DB storage
    await saveMessage(
      sessionId, userId,
      'assistant',
      '[TOOL_CALLS]' + JSON.stringify(assistantMessage.tool_calls)
    );

    // Execute all tool calls in this response
    for (const toolCall of assistantMessage.tool_calls) {
      const toolName = toolCall.function.name;
      const toolArgs = JSON.parse(toolCall.function.arguments);

      if (onEvent) onEvent('tool_call', { name: toolName, args: toolArgs });
      const result = await executeToolCall(toolName, toolArgs, user);
      if (onEvent) onEvent('tool_result', { name: toolName, status: result.error ? 'err' : 'ok' });
      toolCallsMade.push({ tool: toolName, args: toolArgs, result });

      const toolResultMsg = {
        role: 'tool',
        tool_call_id: toolCall.id,
        content: JSON.stringify(result)
      };
      messages.push(toolResultMsg);

      // [IMPORTANT NOTE 3] Persist EVERY message type to DB
      await saveMessage(
        sessionId, userId,
        'tool',
        JSON.stringify(result),
        toolCall.id,
        toolName
      );
    }

    // Call API again with tool results in context
    if (onEvent) onEvent('action', `☁️ Calling Azure API again with Tool Results injected...`);
    response = await openai.chat.completions.create({
      model: DEPLOYMENT,
      messages,
      tools: TOOLS
    });

    await saveMessage(
      sessionId, userId, 'assistant',
      '[API_LOG]' + JSON.stringify({
        endpoint: 'Azure OpenAI',
        deployment: DEPLOYMENT,
        payload_messages: messages.length,
        usage: response.usage,
        payload: messages
      })
    );
  }

  return { response, toolCallsMade };
}

// ── Main entry point ──────────────────────────────────────────────

async function sendMessage(sessionId, userId, userMessage, onEvent) {
  const user = await getUserById(userId);
  if (!user) throw new Error(`User not found: ${userId}`);

  // Load conversation history from DB
  let history = await loadHistory(sessionId);
  const isNewSession = history.length === 0;

  // [TECHNIQUE: Assistant Priming] — inject greeting for new sessions
  if (isNewSession) {
    await saveMessage(sessionId, userId, 'assistant', PRIMING_MESSAGE.content);
    history.push({ ...PRIMING_MESSAGE });
  }

  // [TECHNIQUE: Compacting] — summarize based on Tokens!
  history = await compactIfNeeded(sessionId, history, onEvent);

  // [TECHNIQUE: Role Priming] — system prompt with Alex persona
  const systemPrompt = buildSystemPrompt(user) + COT_INSTRUCTION;

  // Build full context for this call
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history,
    { role: 'user', content: userMessage }
  ];

  // Save user message to DB
  await saveMessage(sessionId, userId, 'user', userMessage);

  // [TECHNIQUE: Function Calling] — tool execution loop
  const { response, toolCallsMade } = await runWithTools(messages, user, sessionId, userId, onEvent);

  const finalContent = response.choices[0].message.content;

  // Save final assistant response
  await saveMessage(sessionId, userId, 'assistant', finalContent);

  // Get updated history count for stats
  const historyAfter = await loadHistory(sessionId);
  const totalTokens = response.usage ? response.usage.total_tokens : 0;

  return {
    message: finalContent,
    toolCallsMade,
    isNewSession,
    stats: {
      contextWindowSize: totalTokens,
      maxWindowSize: MAX_CONTEXT_TOKENS,
      compactThreshold: Math.floor(MAX_CONTEXT_TOKENS * COMPACT_THRESHOLD_RATIO),
      totalMessages: historyAfter.length,
      techniques: {
        roleP: true,
        fewShot: true,
        cot: true,
        functionCalling: toolCallsMade.length > 0,
        slidingWindow: historyAfter.length > 20,
        compacting: totalTokens > (MAX_CONTEXT_TOKENS * COMPACT_THRESHOLD_RATIO)
      }
    }
  };
}

module.exports = {
  sendMessage,
  forceCompact,
  getUserById
};

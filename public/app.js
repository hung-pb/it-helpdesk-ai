'use strict';

// ── State ─────────────────────────────────────────────────────────
let currentUser    = null;
let currentSessionId = null;
let isLoading      = false;
let toolCallCount  = 0;
let sysConfig      = { maxContextTokens: 2048, compactThresholdRatio: 0.8 };

// ── Utils ─────────────────────────────────────────────────────────
function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

function fmt(dateStr) {
  return new Date(dateStr).toLocaleTimeString('en-US', {
    hour: '2-digit', minute: '2-digit', hour12: false
  });
}

function relTime(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)   return 'just now';
  if (m < 60)  return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24)  return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── API helper ────────────────────────────────────────────────────
async function api(method, path, body) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' }
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(path, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// ── Init ──────────────────────────────────────────────────────────
async function init() {
  try {
    sysConfig = await api('GET', '/api/config').catch(() => sysConfig);
    currentUser = await api('GET', '/api/users/default');
    renderUserHeader();
    await Promise.all([loadSystemStatus(), loadSessions()]);
    startNewChat();
  } catch (err) {
    console.error('Init failed:', err);
    showToast('Failed to connect to server. Is it running?', 'error');
  }
}

function renderUserHeader() {
  if (!currentUser) return;
  const initials = currentUser.name.split(' ').map(w => w[0]).join('').toUpperCase().substring(0, 2);
  document.getElementById('user-avatar').textContent = initials;
  document.getElementById('user-name-display').textContent = currentUser.name;
  document.getElementById('user-dept-display').textContent =
    `${currentUser.department} · ${currentUser.role}`;
}

// ── Session management ────────────────────────────────────────────
function startNewChat() {
  currentSessionId = uuid();
  toolCallCount = 0;
  clearMessages();
  updateTechniquePanel({
    contextWindowSize: 0, 
    maxWindowSize: sysConfig.maxContextTokens, 
    compactThreshold: Math.floor(sysConfig.maxContextTokens * sysConfig.compactThresholdRatio),
    techniques: { roleP:true, fewShot:true, cot:false, functionCalling:false, compacting:false }
  });
  loadUserTickets();
  highlightSession(currentSessionId);
}

async function loadSessions() {
  if (!currentUser) return;
  try {
    const data = await api('GET', `/api/sessions?user_id=${currentUser.id}`);
    renderSessions(data.sessions || []);
  } catch { /* silent */ }
}

function renderSessions(sessions) {
  const el = document.getElementById('sessions-list');
  if (!sessions.length) {
    el.innerHTML = '<div class="empty-state-sm">No sessions yet</div>';
    return;
  }
  el.innerHTML = sessions.map(s => `
    <div class="session-item" data-id="${s.session_id}" onclick="resumeSession('${s.session_id}')">
      <div class="session-preview">${escHtml(s.first_user_message || 'Empty session')}</div>
      <div class="session-time">${relTime(s.last_message_at)} · ${s.message_count} msgs</div>
    </div>`).join('');
  highlightSession(currentSessionId);
}

function highlightSession(id) {
  document.querySelectorAll('.session-item').forEach(el => {
    el.classList.toggle('active', el.dataset.id === id);
  });
}

async function resumeSession(sessionId) {
  currentSessionId = sessionId;
  toolCallCount = 0;
  clearMessages();
  highlightSession(sessionId);
  // Show a "resumed" indicator
  appendSystemNote(`Resumed session ${sessionId.substring(0, 8)}…`);
}

// ── System Status ─────────────────────────────────────────────────
async function loadSystemStatus() {
  try {
    const data = await api('GET', '/api/status');
    renderSystemStatus(data.services || []);
  } catch { /* silent */ }
}

function renderSystemStatus(services) {
  const el = document.getElementById('system-status-list');
  if (!services.length) { el.innerHTML = '<div class="empty-state-sm">Unavailable</div>'; return; }
  el.innerHTML = services.map(s => `
    <div class="status-item" title="${s.message || s.status}">
      <div class="status-dot ${s.status}"></div>
      <div class="status-name">${escHtml(s.service_name)}</div>
      <div class="status-label ${s.status}">${s.status === 'operational' ? '✓' : s.status}</div>
    </div>`).join('');
}

// ── Chat ──────────────────────────────────────────────────────────
async function sendMessage() {
  const input = document.getElementById('msg-input');
  const msg   = input.value.trim();
  if (!msg || isLoading || !currentUser) return;

  input.value = '';
  autoResize(input);
  hideWelcome();

  appendMessage('user', msg);
  setLoading(true);

  // Create a real-time status bubble
  const msgs = document.getElementById('messages');
  const statusRow = document.createElement('div');
  statusRow.className = 'msg-row assistant status-stream';
  statusRow.innerHTML = `
    <div class="msg-avatar" style="background: var(--bg2); border: 1px solid var(--border); color: var(--text-muted);">⚙️</div>
    <div class="msg-content" style="max-width: 100%;">
      <div class="msg-bubble stream-bubble" style="font-family: monospace; font-size: 0.85em; background: rgba(0,0,0,0.2); border: 1px solid var(--border); width: 100%;">
        <div class="status-lines" style="margin-bottom: 8px; color: var(--text-muted);"></div>
        <div class="status-footer" style="color: var(--blue);"><span class="spinner"></span> <span class="current-status">Connecting to server...</span></div>
      </div>
    </div>`;
  msgs.appendChild(statusRow);
  msgs.scrollTop = msgs.scrollHeight;

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_id: currentSessionId,
        user_id:    currentUser.id,
        message:    msg
      })
    });

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let result = null;
    const statusLines = statusRow.querySelector('.status-lines');
    const currentStatus = statusRow.querySelector('.current-status');
    const statusFooter = statusRow.querySelector('.status-footer');

    const appendLog = (summary, detailsHtml = '') => {
      if (!detailsHtml) {
        const line = document.createElement('div');
        line.innerHTML = `<span style="opacity:0.5; margin-right:4px;">&gt;</span> ${escHtml(summary)}`;
        statusLines.appendChild(line);
      } else {
        const line = document.createElement('details');
        line.style.cursor = 'pointer';
        line.innerHTML = `
          <summary style="outline:none;"><span style="opacity:0.5; margin-right:4px; font-weight:bold;">&gt;</span> ${escHtml(summary)}</summary>
          <div style="padding-left: 1.5rem; padding-top: 6px; padding-bottom: 6px; color: var(--text-dim);">
            ${detailsHtml}
          </div>
        `;
        statusLines.appendChild(line);
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop(); // Keep incomplete chunk
      
      for (const part of parts) {
        if (part.startsWith('data: ')) {
          try {
            const ev = JSON.parse(part.substring(6));
            
            if (ev.type === 'action') {
              currentStatus.textContent = ev.data;
              appendLog(ev.data);
            } else if (ev.type === 'tool_call') {
              const argsStr = ev.data.args ? JSON.stringify(ev.data.args, null, 2) : '';
              const summary = `🔧 Call: ${ev.data.name}`;
              const details = argsStr ? `<pre style="margin:0; background:rgba(0,0,0,0.3); padding:8px; border-radius:4px; font-size:0.9em; overflow-x:auto;">${escHtml(argsStr)}</pre>` : '';
              currentStatus.textContent = summary;
              appendLog(summary, details);
            } else if (ev.type === 'tool_result') {
              const summary = `✅ Done: ${ev.data.name}`;
              currentStatus.textContent = summary;
              appendLog(summary);
            } else if (ev.type === 'done') {
              result = ev.data;
            } else if (ev.type === 'error') {
              throw new Error(ev.data.error || 'Stream error');
            }
            msgs.scrollTop = msgs.scrollHeight;
          } catch(e) {
            if (e.message !== 'Unexpected end of JSON input') {
              console.error('SSE parse error:', e);
              if (e.message) throw e;
            }
          }
        }
      }
    }

    // Keep the log visible but mark as finished
    statusFooter.style.color = 'var(--text-dim)';
    statusFooter.innerHTML = `<em>Finished processing.</em>`;

    if (result) {
      toolCallCount += (result.toolCallsMade || []).length;
      appendMessage('assistant', result.message, result.toolCallsMade || []);
      updateTechniquePanel(result.stats);
      updateContextBar(result.stats.contextWindowSize, result.stats.maxWindowSize);
      await loadSessions();
      await loadUserTickets();
    }

  } catch (err) {
    statusFooter.style.color = 'var(--red)';
    statusFooter.innerHTML = `❌ Error: ${escHtml(err.message)}`;
    appendErrorMessage(err.message || 'Something went wrong. Please try again.');
  } finally {
    setLoading(false);
    input.focus();
  }
}

function setLoading(val) {
  isLoading = val;
  document.getElementById('btn-send').disabled = val;
  document.getElementById('typing-indicator').classList.toggle('hidden', !val);
}

// ── Message rendering ─────────────────────────────────────────────
function clearMessages() {
  const el = document.getElementById('messages');
  el.innerHTML = `
    <div id="welcome-screen">
      <div class="welcome-icon">⚡</div>
      <h1>IT Helpdesk AI</h1>
      <p>Powered by Azure OpenAI API</p>
      <div class="welcome-chips">
        <button class="chip" onclick="injectPrompt('My VPN keeps disconnecting')">🔌 VPN issue</button>
        <button class="chip" onclick="injectPrompt('Is Slack down right now?')">🔴 Check Slack status</button>
        <button class="chip" onclick="injectPrompt('Show me all my open tickets')">🎫 My tickets</button>
        <button class="chip" onclick="injectPrompt('My Outlook is not loading emails')">📧 Outlook problem</button>
      </div>
    </div>`;
}

function hideWelcome() {
  const w = document.getElementById('welcome-screen');
  if (w) w.remove();
}

function appendMessage(role, content, toolCalls = []) {
  const msgs = document.getElementById('messages');
  const row  = document.createElement('div');
  row.className = `msg-row ${role}`;

  const isUser  = role === 'user';
  const hasCot  = !isUser && content && content.includes('Let me think through');
  const hasTools= toolCalls.length > 0;
  const time    = fmt(new Date());

  const avatarHtml = isUser
    ? `<div class="msg-avatar user-av">${currentUser ? currentUser.name.split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase() : 'U'}</div>`
    : `<div class="msg-avatar alex-av">⚡</div>`;

  const senderName = isUser ? (currentUser?.name || 'You') : 'Alex — IT Assistant';

  let badgesHtml = '';
  if (!isUser && hasCot)  badgesHtml += `<span class="msg-badge badge-cot">🧠 CoT</span>`;
  if (!isUser && hasTools) badgesHtml += `<span class="msg-badge badge-tool">🔧 ${toolCalls.length} tool${toolCalls.length > 1 ? 's' : ''}</span>`;

  let toolCardsHtml = '';
  if (toolCalls.length > 0) {
    toolCardsHtml = toolCalls.map((tc, i) => renderToolCard(tc, i)).join('');
  }

  row.innerHTML = `
    ${avatarHtml}
    <div class="msg-content">
      <div class="msg-meta">
        <span class="msg-sender">${escHtml(senderName)}</span>
        <span class="msg-time">${time}</span>
        ${badgesHtml}
      </div>
      <div class="msg-bubble">${formatMessageContent(content)}</div>
      ${toolCardsHtml}
    </div>`;

  msgs.appendChild(row);
  msgs.scrollTop = msgs.scrollHeight;
}

function formatMessageContent(text) {
  if (!text) return '';
  let html = escHtml(text);
  
  // Format Chain-of-Thought as a collapsible "Thinking" block
  if (html.includes('Let me think through this...')) {
    const parts = html.split(/Here&#39;s what I recommend:/i);
    if (parts.length === 2) {
      const thinkingContent = parts[0].replace('Let me think through this...', '').trim();
      const mainContent = "Here's what I recommend:\n" + parts[1].trim();
      
      html = `
        <details class="cot-block">
          <summary><span>🧠</span> <span>Analyzed issue</span></summary>
          <div class="cot-content">${thinkingContent}</div>
        </details>
        ${mainContent}
      `;
    }
  }

  return html
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code style="font-family:JetBrains Mono,monospace;font-size:.8em;background:rgba(255,255,255,.08);padding:.1em .3em;border-radius:3px">$1</code>')
    .replace(/^(\d+\. )/gm, '<span style="color:var(--blue);font-weight:600">$1</span>');
}

function renderToolCard(tc, idx) {
  const id     = `tc-${Date.now()}-${idx}`;
  const isOk   = !tc.result?.error;
  const status = isOk ? 'ok' : 'err';
  const label  = isOk ? 'OK' : 'ERR';

  const argsStr   = JSON.stringify(tc.args, null, 2);
  const resultStr = JSON.stringify(tc.result, null, 2);
  const shortRes  = resultStr.length > 400 ? resultStr.substring(0, 400) + '\n...' : resultStr;

  return `
    <div class="tool-card" id="${id}">
      <div class="tool-card-header" onclick="toggleToolCard('${id}')">
        <span class="tool-icon">🔧</span>
        <span class="tool-name">${escHtml(tc.tool)}</span>
        <span class="tool-status ${status}">${label}</span>
        <span class="tool-chevron" id="chev-${id}">▶</span>
      </div>
      <div class="tool-body" id="body-${id}">
        <div class="tool-section">
          <div class="tool-section-label">Arguments</div>
          <div class="tool-code">${escHtml(argsStr)}</div>
        </div>
        <div class="tool-section">
          <div class="tool-section-label">Result</div>
          <div class="tool-code">${escHtml(shortRes)}</div>
        </div>
      </div>
    </div>`;
}

function toggleToolCard(id) {
  document.getElementById(`body-${id}`).classList.toggle('open');
  document.getElementById(`chev-${id}`).classList.toggle('open');
}

function appendErrorMessage(text) {
  const msgs = document.getElementById('messages');
  const el   = document.createElement('div');
  el.className = 'error-msg';
  el.textContent = '⚠ ' + text;
  msgs.appendChild(el);
  msgs.scrollTop = msgs.scrollHeight;
}

function appendSystemNote(text) {
  const msgs = document.getElementById('messages');
  const el   = document.createElement('div');
  el.style.cssText = 'text-align:center;font-size:.72rem;color:var(--text-muted);padding:.4rem 0';
  el.textContent = text;
  msgs.appendChild(el);
}

// ── Techniques Dashboard ──────────────────────────────────────────
function updateTechniquePanel(stats) {
  if (!stats) return;
  const { techniques = {}, contextWindowSize = 0, maxWindowSize = 20, compactThreshold = 15 } = stats;

  setTech('cot',    techniques.functionCalling || techniques.cot, `Used in this response`);
  setTech('fn',     techniques.functionCalling, `${toolCallCount} call${toolCallCount !== 1 ? 's' : ''} made`);
  const thresholdPct = Math.round((compactThreshold / maxWindowSize) * 100);
  const activeCompactText = techniques.compacting ? ' (Active)' : '';
  setTech('compact',techniques.compacting || contextWindowSize > compactThreshold, `${contextWindowSize} / ${maxWindowSize} tokens${activeCompactText}`);
}

function setTech(key, active, desc) {
  const ind   = document.getElementById(`ind-${key}`);
  const badge = document.getElementById(`badge-${key}`);
  const descEl = document.getElementById(`${key}-desc`);
  const row   = ind?.closest('.technique-item');

  if (!ind) return;
  if (active) {
    ind.classList.add('active');
    badge.className = 'tech-badge triggered';
    badge.textContent = 'ON';
    row?.classList.add('active-tech');
  }
  if (descEl && desc) descEl.textContent = desc;
}

async function forceCompact() {
  if (!currentSessionId) return;
  appendSystemNote('🗜️ Forcing manual context compacting...');
  try {
    const data = await api('POST', `/api/chat/compact`, { session_id: currentSessionId });
    if (data.stats) {
      updateTechniquePanel(data.stats);
      appendSystemNote('✅ Compacting finished successfully!');
    } else {
      appendSystemNote('⚠️ Nothing to compact or compacting skipped.');
    }
  } catch (err) {
    appendSystemNote('❌ Failed to compact: ' + err.message);
  }
}

// ── User Tickets ──────────────────────────────────────────────────
async function loadUserTickets() {
  if (!currentUser) return;
  try {
    const data = await api('GET', `/api/tickets?user_id=${currentUser.id}&status=open`);
    renderTicketList(data.tickets || []);
  } catch { /* silent */ }
}

function renderTicketList(tickets) {
  const el = document.getElementById('tickets-list');
  if (!tickets.length) {
    el.innerHTML = '<div class="empty-state-sm">No open tickets 🎉</div>';
    return;
  }
  el.innerHTML = tickets.slice(0, 5).map(t => `
    <div class="ticket-mini">
      <div class="ticket-mini-title" title="${escHtml(t.title)}">${escHtml(t.title)}</div>
      <div class="ticket-mini-meta">
        <span class="prio-badge prio-${t.priority}">${t.priority}</span>
        <span class="cat-badge">${t.category}</span>
      </div>
    </div>`).join('');
  if (tickets.length > 5) {
    el.innerHTML += `<div class="empty-state-sm">+${tickets.length - 5} more</div>`;
  }
}

// ── Batch Analysis ────────────────────────────────────────────────
async function runBatchAnalysis() {
  const btn = document.getElementById('btn-batch');
  const resultsEl = document.getElementById('batch-results');

  btn.disabled = true;
  btn.textContent = '⏳ Analyzing…';
  resultsEl.classList.remove('hidden');
  resultsEl.innerHTML = '<div class="loader"></div>';

  // Mark batch technique as active
  const batchInd = document.getElementById('ind-batch');
  const batchBadge = document.getElementById('badge-batch');
  if (batchInd) { batchInd.classList.add('active'); batchBadge.className='tech-badge triggered'; batchBadge.textContent='ON'; }

  try {
    const data = await api('POST', '/api/batch/analyze');

    if (!data.results || !data.results.length) {
      resultsEl.innerHTML = '<div class="empty-state-sm">No open tickets found</div>';
      return;
    }

    resultsEl.innerHTML = `
      <div class="batch-summary">
        <div class="batch-stat">
          <div class="batch-stat-val">${data.count}</div>
          <div class="batch-stat-lbl">Analyzed</div>
        </div>
        <div class="batch-stat">
          <div class="batch-stat-val">${data.avgComplexity}</div>
          <div class="batch-stat-lbl">Avg complexity</div>
        </div>
        <div class="batch-stat">
          <div class="batch-stat-val">${data.tierDistribution?.L1 || 0}/${data.tierDistribution?.L2 || 0}/${data.tierDistribution?.L3 || 0}</div>
          <div class="batch-stat-lbl">L1/L2/L3</div>
        </div>
      </div>
      ${data.results.map(r => `
        <div class="batch-ticket-row">
          <div class="batch-ticket-title">${escHtml(r.title)}</div>
          <div class="batch-ticket-meta">
            <span class="batch-val">⚡ ${r.complexity ?? '?'}/5</span>
            <span class="batch-val tier-${r.tier}">${r.tier || '?'}</span>
            <span class="batch-val">⏱ ${escHtml(r.estimated_resolution || '—')}</span>
          </div>
        </div>`).join('')}`;

  } catch (err) {
    resultsEl.innerHTML = `<div class="error-msg">${escHtml(err.message)}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = '⚡ Batch Analyze Open Tickets';
  }
}

// ── Export ────────────────────────────────────────────────────────
async function exportSession() {
  if (!currentSessionId) return;
  try {
    const res = await fetch(`/api/sessions/${currentSessionId}/export`);
    if (!res.ok) { showToast('Export failed — session may be empty', 'error'); return; }
    const blob = await res.blob();
    const cd   = res.headers.get('content-disposition') || '';
    const name = (cd.match(/filename="([^"]+)"/) || [])[1] || 'session.md';
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = name; a.click();
    URL.revokeObjectURL(url);
    showToast('Conversation exported as Markdown', 'ok');
  } catch (err) {
    showToast('Export error: ' + err.message, 'error');
  }
}

// ── Input helpers ─────────────────────────────────────────────────
function injectPrompt(text) {
  const input = document.getElementById('msg-input');
  input.value = text;
  autoResize(input);
  input.focus();
}

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 140) + 'px';
}

function showToast(msg, type = 'ok') {
  const t = document.createElement('div');
  t.style.cssText = `position:fixed;bottom:24px;right:24px;padding:.65rem 1.1rem;
    border-radius:8px;font-size:.82rem;font-weight:500;z-index:9999;
    box-shadow:0 4px 20px rgba(0,0,0,.4);animation:fadeUp .25s ease;
    background:${type === 'ok' ? 'rgba(16,185,129,.15)' : 'rgba(239,68,68,.15)'};
    border:1px solid ${type === 'ok' ? 'rgba(16,185,129,.4)' : 'rgba(239,68,68,.4)'};
    color:${type === 'ok' ? 'var(--green)' : 'var(--red)'}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

// ── Event Listeners ───────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  init();

  document.getElementById('btn-send').addEventListener('click', sendMessage);
  document.getElementById('btn-new-chat').addEventListener('click', () => {
    startNewChat();
    loadSessions();
  });
  document.getElementById('btn-export').addEventListener('click', exportSession);
  document.getElementById('btn-batch').addEventListener('click', runBatchAnalysis);

  const input = document.getElementById('msg-input');
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  });
  input.addEventListener('input', () => autoResize(input));
});

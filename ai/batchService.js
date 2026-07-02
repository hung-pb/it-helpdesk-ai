'use strict';

const { pool } = require('../database/db');
const { openai, DEPLOYMENT } = require('../config/openai');
const { BATCH_SYSTEM_PROMPT, buildTicketAnalysisPrompt } = require('./prompts');

function chunkArray(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// ============================================================
// [TECHNIQUE: Batching]
// Analyzes multiple tickets concurrently using Promise.all.
// Chunks into groups of 5 with 1s delay between chunks to
// respect rate limits.
// ============================================================
async function analyzeTickets(tickets) {
  if (!tickets || tickets.length === 0) {
    return { count: 0, results: [], summary: 'No open tickets to analyze.' };
  }

  console.log(`[BatchService] 📦 Starting batch analysis of ${tickets.length} tickets`);

  const chunks = chunkArray(tickets, 5); // max 5 concurrent requests
  const allResults = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    console.log(`[BatchService] Chunk ${i + 1}/${chunks.length} — ${chunk.length} requests via Promise.all`);

    // [Promise.all — all requests in this chunk run CONCURRENTLY]
    const requests = chunk.map(ticket =>
      openai.chat.completions.create({
        model: DEPLOYMENT,
        messages: [
          { role: 'system', content: BATCH_SYSTEM_PROMPT },
          { role: 'user',   content: buildTicketAnalysisPrompt(ticket) }
        ],
        response_format: { type: 'json_object' } // Guaranteed parseable JSON
      })
        .then(res => ({
          ticket,
          analysis: JSON.parse(res.choices[0].message.content)
        }))
        .catch(err => ({
          ticket,
          analysis: {
            complexity: null,
            tier: null,
            estimated_resolution_time: null,
            reasoning: 'Analysis failed: ' + err.message
          }
        }))
    );

    const chunkResults = await Promise.all(requests);
    allResults.push(...chunkResults);

    // Rate-limit guard — 1s delay between chunks (skip after last)
    if (i < chunks.length - 1) {
      console.log('[BatchService] ⏳ Rate-limit pause (1s) between chunks');
      await sleep(1000);
    }
  }

  // Aggregate summary stats
  const valid = allResults.filter(r => r.analysis.complexity !== null);
  const avgComplexity = valid.length > 0
    ? (valid.reduce((sum, r) => sum + Number(r.analysis.complexity), 0) / valid.length).toFixed(1)
    : 'N/A';

  const tierCounts = { L1: 0, L2: 0, L3: 0 };
  valid.forEach(r => {
    const tier = r.analysis.tier;
    if (tier && tierCounts[tier] !== undefined) tierCounts[tier]++;
  });

  console.log(`[BatchService] ✅ Complete: ${allResults.length} tickets analyzed`);

  return {
    count: allResults.length,
    avgComplexity,
    tierDistribution: tierCounts,
    results: allResults.map(r => ({
      ticket_id:           r.ticket.id,
      title:               r.ticket.title,
      category:            r.ticket.category,
      priority:            r.ticket.priority,
      complexity:          r.analysis.complexity,
      tier:                r.analysis.tier,
      estimated_resolution: r.analysis.estimated_resolution_time,
      reasoning:           r.analysis.reasoning
    }))
  };
}

module.exports = { analyzeTickets };

'use strict';

const { openai } = require('../config/openai');

// ============================================================
// [TECHNIQUE: Guardrails — Moderation API]
// Screens user input against OpenAI's content policy before
// passing to the AI. Blocks harmful or adversarial content.
// ============================================================
async function moderateInput(message) {
  try {
    const moderation = await openai.moderations.create({ input: message });
    const result = moderation.results[0];

    if (result.flagged) {
      const flaggedCategories = Object.entries(result.categories)
        .filter(([, isFlagged]) => isFlagged)
        .map(([category]) => category);

      const error = new Error(`Content policy violation: ${flaggedCategories.join(', ')}`);
      error.code = 'CONTENT_FLAGGED';
      error.categories = flaggedCategories;
      throw error;
    }

    return { safe: true };
  } catch (err) {
    if (err.code === 'CONTENT_FLAGGED') throw err;
    // Fail-open: if Moderation API itself is unavailable, log warning and allow
    console.warn('[Moderation] ⚠️  API unavailable — allowing message through:', err.message);
    return { safe: true };
  }
}

module.exports = { moderateInput };

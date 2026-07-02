'use strict';

require('dotenv').config();
const { AzureOpenAI } = require('openai');

// [IMPORTANT NOTE 1] Use AzureOpenAI — NOT OpenAI
const openai = new AzureOpenAI({
  endpoint:   process.env.AZURE_OPENAI_ENDPOINT,
  apiKey:     process.env.AZURE_OPENAI_API_KEY,
  apiVersion: process.env.AZURE_OPENAI_API_VERSION,
});

const DEPLOYMENT = process.env.AZURE_OPENAI_DEPLOYMENT_NAME || 'gpt-4o';

module.exports = { openai, DEPLOYMENT };

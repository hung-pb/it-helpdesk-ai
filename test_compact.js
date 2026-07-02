const { openai, DEPLOYMENT } = require('./config/openai');

async function run() {
  const summaryResponse = await openai.chat.completions.create({
    model: DEPLOYMENT,
    messages: [
      { role: 'user', content: 'Summarize this IT support conversation in 3-5 concise sentences.\n\nCONVERSATION LOG:\nUSER: My Outlook is not loading emails\n\nASSISTANT: Let me check... [Tool call: ...] \n\nTOOL: {"service":"Email","known":true,"status":"operational"}\n\nASSISTANT: I checked the systems and everything is fine. Try restarting.' }
    ],
    max_completion_tokens: 350
  });
  console.log('Result:', summaryResponse.choices[0].message);
}
run().catch(console.error);

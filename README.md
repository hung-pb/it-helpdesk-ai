# IT Helpdesk AI Chatbot
> Workshop 2 — Building Real-World Chatbot Systems Using Azure OpenAI API

## Problem Statement

An internal IT team receives 100+ support tickets daily. Responses are slow, triage is manual, and employees have no self-service option. This AI chatbot automatically guides employees through troubleshooting, creates and tracks support tickets, and allows IT admins to analyze open tickets in bulk — demonstrating every core OpenAI SDK technique from the course.

---

## AI Techniques Demonstrated

| Technique | File | How It's Used |
|---|---|---|
| 🎭 **Role / Assistant Priming** | `ai/prompts.js` | "Alex" persona via system prompt + injected first assistant message |
| 🧪 **Few-shot Prompting** | `ai/prompts.js` | 5 labeled examples for consistent ticket categorization |
| 🧠 **Chain-of-Thought** | `ai/prompts.js` | Step-by-step reasoning instruction before every troubleshooting response |
| 🔧 **Function Calling** | `ai/tools.js` + `ai/toolHandlers.js` | 6 tools, `while` loop, chained tool calls |
| 📦 **Batching** | `ai/batchService.js` | `Promise.all` concurrent analysis, JSON mode output |
| 📏 **Sliding Window** | `ai/chatService.js` | Keeps last 20 messages, drops oldest |
| 🗜️ **Compacting** | `ai/chatService.js` | Summarizes history when > 15 messages |
| 🛡️ **Moderation API** | `ai/moderationService.js` | Screens all user input before processing |

---

## Tech Stack

| Layer | Technology | Why |
|---|---|---|
| Backend | Node.js 20 + Express | JavaScript — no compile step |
| AI SDK | `openai` npm (Azure mode) | Official `AzureOpenAI` client |
| Database | PostgreSQL 16 Alpine | Via Docker — no local install |
| DB Client | `pg` (node-postgres) | Raw SQL — transparent and simple |
| Frontend | HTML + CSS + Vanilla JS | No build step — served by Express |
| Deploy | Docker Compose | One-command startup |

---

## Project Structure

```
source/
├── docker-compose.yml        # PostgreSQL + App containers
├── Dockerfile                # Node 20 Alpine image
├── server.js                 # Express entry point
├── package.json
├── .env.example              # Copy this to .env
│
├── config/
│   └── openai.js             # AzureOpenAI client singleton
│
├── database/
│   ├── init.sql              # Schema + seed (auto-runs via Docker)
│   └── db.js                 # pg Pool singleton
│
├── ai/
│   ├── prompts.js            # System prompt, few-shot, CoT, compacting prompts
│   ├── tools.js              # 6 function tool definitions
│   ├── toolHandlers.js       # Tool execution → DB queries
│   ├── moderationService.js  # Moderation API wrapper
│   ├── chatService.js        # Sliding window + compacting + tool loop
│   └── batchService.js       # Promise.all concurrent analysis
│
├── routes/
│   ├── chat.js               # POST /api/chat
│   ├── batch.js              # POST /api/batch/analyze
│   ├── tickets.js            # GET  /api/tickets
│   └── sessions.js           # GET  /api/sessions + export
│
└── public/                   # Frontend (served by Express)
    ├── index.html
    ├── style.css
    └── app.js
```

---

## Setup & Run

### Prerequisites
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed and running
- Azure OpenAI resource with `gpt-4o` deployment

### 🚀 Quick Start (Demo Mode — everything in Docker)

```bash
# 1. Copy and fill in your Azure credentials
cp .env.example .env
# Edit .env with your AZURE_OPENAI_API_KEY, ENDPOINT, DEPLOYMENT_NAME

# 2. Start everything
docker compose up

# 3. Open
http://localhost:3001
```

### 🛠 Dev Mode (DB in Docker, app runs locally — easier for debugging)

```bash
# 1. Start PostgreSQL only
docker compose up db

# 2. Install and start the app
cp .env.example .env
npm install
npm start

# 3. Open
http://localhost:3001
```

### Stop

```bash
docker compose down
# To also delete the database volume:
docker compose down -v
```

---

## Environment & Credentials

### System Architecture
- **Frontend**: Vanilla HTML/CSS/JS (No build step). Served statically via Express. Connects to the backend via REST API.
- **Backend**: Node.js 20 with Express. Orchestrates API calls, manages the conversational state, and interfaces with the database and Azure OpenAI.
- **Database**: PostgreSQL 16 (running via Docker `postgres:16-alpine`). Pre-seeded with 5 tables: `users`, `tickets`, `kb_articles`, `conversation_history`, and `system_status`.

### Access Details (Demo Environment)
- **App URL**: [http://localhost:3001](http://localhost:3001)
- **Database URL (Internal Docker)**: `postgresql://admin:admin123@db:5432/it_helpdesk`
- **Database Credentials**:
  - User: `admin`
  - Password: `admin123`
  - Database: `it_helpdesk`
- **Demo User**: The app automatically authenticates as the demo user: `john.smith@techcorp.com` (Engineering Dept). No login is required.

---

## Detailed Demo Scenarios

Use these step-by-step scenarios during your presentation to clearly showcase the implemented AI techniques.

### Scenario 1: Troubleshooting & Ticket Creation (CoT + Function Calling)
**Goal:** Show how the AI reasons before answering, searches the Knowledge Base (KB), and autonomously creates a ticket when the issue isn't resolved.
1. **User says:** *"My VPN keeps disconnecting"*
2. **Observe:** The `Chain-of-Thought` badge lights up. The AI searches the KB and provides troubleshooting steps.
3. **User says:** *"I tried all that but it's still dropping."*
4. **Observe:** The `Function Calling` badge lights up. The AI automatically triggers `create_ticket`, categorizes the issue (using Few-shot logic), and returns a Ticket ID.

### Scenario 2: System Status & Tool Chaining (Function Calling)
**Goal:** Show the AI looking up real-time system status instead of guessing.
1. **User says:** *"Is Slack working right now?"*
2. **Observe:** The AI calls `check_system_status` and reports that Slack is degraded.
3. **User says:** *"What about Teams and Email?"*
4. **Observe:** The AI executes *multiple* tool calls in parallel/sequence to check both services.

### Scenario 3: Context Window Management (Sliding Window & Compacting)
**Goal:** Show how the system handles long conversations without exceeding token limits.
1. **Action:** Continue chatting in the same session for 15+ turns (e.g., asking random IT questions or just saying "next").
2. **Observe:** The `Sliding Window` indicator tracks the message count (e.g., 10/20).
3. **Observe:** Once it crosses the threshold (15), the `Compacting` badge lights up. The backend silently calls the LLM to summarize the old context, ensuring memory is preserved without bloating the prompt.

### Scenario 4: Bulk Processing (Batching)
**Goal:** Demonstrate processing multiple items concurrently using `Promise.all` and forced JSON output.
1. **Action:** Click the **"⚡ Batch Analyze Open Tickets"** button in the right-hand panel.
2. **Observe:** The `Batching` badge lights up. The backend fetches up to 20 open tickets and analyzes them in chunks of 5 concurrently.
3. **Result:** The UI displays a structured assessment (Complexity Score 1-5, Tier L1/L2/L3, Estimated Resolution) for every ticket, strictly parsed from JSON.

### Scenario 5: Audit & Export (Accountability)
**Goal:** Show how all AI actions and tool calls are persisted.
1. **Action:** Click the **"⬇ Export"** button in the header.
2. **Result:** A formatted Markdown file is downloaded. Open it to show the audience the full, transparent log of the conversation, including the exact JSON payloads of all tool calls made by the AI.

Exported logs are saved automatically to your download folder.

---

## Hallucination Mitigation (3 Layers)

1. **System Prompt Guard** — CRITICAL RULES in system prompt forbid fabricating data
2. **Tool-First Policy** — AI must call tools to get real data (tickets, KB, status)
3. **Moderation API** — blocks adversarial/harmful input before it reaches the model

---

## Team

- [Member 1] — [Role]
- [Member 2] — [Role]
- [Member 3] — [Role]

---

## Lessons Learned

*[To be filled in after the presentation]*

---

## References

- [Azure OpenAI API Documentation](https://learn.microsoft.com/en-us/azure/ai-services/openai/)
- [openai npm package](https://www.npmjs.com/package/openai)
- [node-postgres (pg)](https://node-postgres.com/)

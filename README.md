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

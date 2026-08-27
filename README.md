# AI Ops Copilot — Autonomous Incident Response Agent

**AI Ops Copilot** is a production-grade autonomous incident detection, root cause analysis, fix suggestion, human-in-the-loop approval, controlled remediation, and verified RAG learning system.

---

## 🎯 Architecture Overview

```
                               ┌────────────────────────────────────────────────┐
                               │            React + Vite Dashboard              │
                               │  (URL Alert | Timeline | Code Diff | Approve)  │
                               └───────────────────────┬────────────────────────┘
                                                       │
                                                       ▼
                               ┌────────────────────────────────────────────────┐
                               │           Node.js / Express Backend            │
                               │  (SSRF Check | Playwright | Error Normalizer)  │
                               └───────────────────────┬────────────────────────┘
                                                       │ POST /analyze
                                                       ▼
                               ┌────────────────────────────────────────────────┐
                               │      Python LangGraph Multi-Agent Service      │
                               │                                                │
                               │  [Detector] ➔ [Root-Cause] ➔ RAG Search (≥0.85) │
                               │                                │               │
                               │                         Known / New?           │
                               │                         ├── YES ➔ RAG Memory   │
                               │                         └── NO  ➔ OpenAI/Gemini│
                               │                                │               │
                               │                        [Fix-Suggester]         │
                               └───────────────────────┬────────────────────────┘
                                                       │ Status: pending_approval
                                                       ▼
                                          HUMAN APPROVAL (approved == true)
                                                       │
                                                       ▼
                               ┌────────────────────────────────────────────────┐
                               │           Controlled Executor Service          │
                               │                                                │
                               │  1. Safety Check: Verify approved == true      │
                               │  2. Fetch source & validate single-match patch │
                               │  3. Create Branch & Submit GitHub Pull Request │
                               │  4. Run allowlisted tests (npm test / pytest)  │
                               │  5. Re-check target URL with Playwright        │
                               │  6. Verify: Before (500) ➔ After (200 OK)      │
                               │  7. Save Verified Solution to Chroma RAG DB    │
                               └────────────────────────────────────────────────┘
```

---

## 🚀 Key Features & Production Hardening

- **Zero-Mock Real Execution Mode (`EXECUTION_MODE=real`)**: No fake responses or simulated successes in production mode. Real APIs are called for OpenAI, Google Gemini, and GitHub REST integrations.
- **Encrypted Server-Side Credential Storage**: `CredentialService` uses **AES-256-GCM** encryption at rest to securely store API keys and GitHub tokens. Credentials are NEVER exposed to the browser or logged.
- **Playwright Web Analyzer**: Headless browser evidence collection capturing HTTP status codes, console logs, uncaught JS runtime exceptions, failed network requests, and viewport screenshots.
- **Deterministic Error Normalizer**: Generates canonical error classifications and stable SHA-256 `error_signature` hashes for fast vector memory retrieval.
- **LangGraph Multi-Agent Engine**: Stateful pipeline coordinating Detector, Root-Cause, Fix-Suggester, and Executor agents with structured Pydantic schema validation.
- **Chroma RAG Vector Memory**: Persistent local Chroma DB storing historical incident records with similarity routing (`RAG_SIMILARITY_THRESHOLD=0.85`).
- **Verified Incident Learning**: Embeds and stores solutions into Chroma RAG memory ONLY after post-fix website re-verification succeeds. Unverified candidate suggestions are NEVER stored as trusted knowledge.
- **Mandatory Human Approval Safety**: Execution is strictly BLOCKED unless explicit human approval (`approved == true`) is granted.
- **GitHub REST Integration**: Creates feature branches (`ai-ops/fix-INC-xxx`), validates single-occurrence code replacements, protects against path traversal (`../../etc/passwd`), and submits Pull Requests.
- **SSRF Security Protections**: Prevents target URL analysis from hitting loopback endpoints (`127.0.0.1`, `localhost`), cloud metadata (`169.254.169.254`), or private IP ranges unless explicitly allowed.
- **Explicit Error State Matrix**: Displays clear error codes (`AI_PROVIDER_NOT_CONFIGURED`, `GITHUB_NOT_CONFIGURED`, `DEPLOYMENT_NOT_CONFIGURED`, `VERIFICATION_FAILED`) instead of falling back to fake answers.

---

## 🛠️ Quick Start Guide

### Prerequisites
- **Node.js**: v18+
- **Python**: 3.10+
- **MongoDB**: Running locally (`mongodb://127.0.0.1:27017`) or remote connection URI

### 1. Python Agent Service Setup (`agent-service/`)
```bash
cd agent-service
python -m venv venv
# Windows: venv\Scripts\activate | Linux/macOS: source venv/bin/activate
pip install -r requirements.txt
python main.py
```
*Service starts on `http://127.0.0.1:8000`.*

### 2. Express Backend Setup (`backend/`)
```bash
cd backend
npm install
npx playwright install chromium
cp .env.example .env
npm run dev
```
*Backend starts on `http://localhost:5000`.*

### 3. React Frontend Setup (`frontend/`)
```bash
cd frontend
npm install
npm run dev
```
*Dashboard opens on `http://localhost:5173`.*

---

## 🔒 Connection Testing & Integrations

Configure AI and GitHub credentials directly via the platform settings (`http://localhost:5173` ➔ **Settings** / **Repo Config**):

### Live Integration Test Endpoints
- **AI Connection Test**: `POST /api/integrations/ai/test`
  Pings OpenAI (`api.openai.com`) or Google Gemini (`generativelanguage.googleapis.com`) to verify API key validity.
- **GitHub Connection Test**: `POST /api/integrations/github/test`
  Verifies GitHub token authentication, user profile, repository existence, and write/push permissions.

---

## 🧪 Testing Suite

Run full automated unit, integration, and end-to-end build tests across all components:

```bash
# 1. Python Agent & Executor Tests (17 Test Scenarios)
cd agent-service
python tests/test_agents.py
python tests/test_executor_workflow.py

# 2. Node.js Backend & Integration Tests (27 Vitest Scenarios)
cd backend
npm test

# 3. React Frontend Production Build
cd frontend
npm run build
```

---

## 📚 Technical Documentation

- 📄 [Agent Architecture & LangGraph Pipeline](docs/agent-architecture.md)
- 📄 [Chroma RAG Memory & Verified Learning](docs/rag-architecture.md)
- 📄 [Controlled Executor & GitHub Flow](docs/executor-architecture.md)
- 📄 [REST API Specification](docs/api.md)
- 📄 [Security & SSRF Hardening Guidelines](docs/security.md)
- 📄 [Automated Testing Suite](docs/testing.md)
- 📄 [Development & Environment Setup](docs/development.md)

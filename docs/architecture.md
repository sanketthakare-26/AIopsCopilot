# AI Ops Copilot — Stage 1 System Architecture

This document describes the architectural layout, component responsibilities, data flow, and error normalization strategy for Stage 1 of the **AI Ops Copilot — Autonomous Incident Response Agent**.

---

## 1. High-Level Component Topology

```
┌─────────────────────────────────────────────────────────────┐
│                 React + Vite Dashboard                      │
│   (URL Input Form | Incident List | Telemetry Detail UI)    │
└──────────────────────────────┬──────────────────────────────┘
                               │ REST API Calls (/api/alerts)
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                 Node.js / Express Backend                   │
│                                                             │
│  ┌──────────────────┐    ┌───────────────────────────────┐  │
│  │ URL Validation   │    │ Playwright Web Analyzer       │  │
│  │ Middleware       │───>│ (Collects HTTP, DOM, Console, │  │
│  └──────────────────┘    │  Network errors & Screenshots)│  │
│                          └──────────────┬────────────────┘  │
│                                         │                   │
│                          ┌──────────────▼────────────────┐  │
│                          │ Deterministic Normalizer      │  │
│                          │ (SHA-256 Error Signature)    │  │
│                          └──────────────┬────────────────┘  │
│                                         │                   │
└─────────────────────────────────────────┼───────────────────┘
                                          │ Save Incident State
                                          ▼
                         ┌─────────────────────────────────┐
                         │ MongoDB Database                │
                         │ (Incident Collection)           │
                         └─────────────────────────────────┘
```

---

## 2. Component Breakdown

### A. Frontend Dashboard (`frontend/`)
- Built with **React 18**, **Vite**, and **Tailwind CSS**.
- Provides a clean, dark-mode glassmorphic interface for DevOps engineers.
- Features:
  - **URL Submission Widget**: Captures target site, sends `POST /api/alerts`, and displays real-time execution feedback.
  - **Incident List**: Displays historical alerts, pagination, and status/severity filters.
  - **Incident Detail View**: Visualizes complete telemetry including browser console errors, failed network requests, visual screenshots, and normalized SHA-256 error signatures.

### B. Node.js Express Backend (`backend/`)
- Written in **TypeScript**.
- Acts as the core orchestrator receiving alerts, invoking browser analysis, normalizing telemetry, and persisting incident state.
- Strictly decoupled from the Python AI Service to isolate browser automation and Web API handling from LLM/agent execution.

### C. Web Analyzer Service (`backend/src/services/webAnalyzer.ts`)
- Powered by **Playwright** (Chromium headless).
- Responsibilities:
  - Navigates to target website with strict 15s navigation timeouts.
  - Intercepts and captures:
    - HTTP status codes & redirect paths.
    - Browser console warnings and errors (`page.on('console')`).
    - Uncaught JavaScript runtime exceptions (`page.on('pageerror')`).
    - Failed network/API requests (`4xx`/`5xx` status codes & network drops).
    - Page title & visible text snippet (up to 2000 chars).
    - Visual viewport screenshot (`uploads/screenshots/`).
- **Resilience & Security**:
  - Sandboxed execution with browser context teardown in `finally` blocks.
  - Strips sensitive request headers (e.g. `Authorization`, `Cookie`) from captured telemetry.
  - Catches navigation exceptions (DNS resolution failure, SSL errors, timeouts) without crashing the Express backend.

### D. Deterministic Error Normalizer (`backend/src/services/errorNormalizer.ts`)
- Converts raw browser telemetry into a standardized incident classification **without using an LLM**.
- Generates a **deterministic `error_signature`**:
  - Normalizes dynamic message elements (URLs, GUIDs, dynamic line numbers/timestamps).
  - Computes a stable SHA-256 hash across `(error_category + error_type + normalized_message_pattern)`.
  - Ensures identical underlying errors yield the **exact same SHA-256 signature**, laying the groundwork for Chroma Vector DB RAG lookups in Stage 2.

### E. MongoDB Incident Model (`backend/src/models/Incident.ts`)
- Stores complete incident telemetry with lifecycle status tracking:
  `new` ➔ `analyzing` ➔ `classified` ➔ `investigating` (Stage 2) ➔ `pending_approval` ➔ `approved` ➔ `executing` ➔ `resolved` / `failed`.

---

## 3. Request Flow Sequence

```
User -> Frontend: Submit URL "https://example.com"
Frontend -> Express Backend: POST /api/alerts { url: "https://example.com" }
Express -> URLValidator: Validate scheme (http/https only) & hostname
Express -> MongoDB: Create Incident record (status: 'new')
Express -> MongoDB: Update status to 'analyzing'
Express -> WebAnalyzer: Launch Playwright & inspect site
WebAnalyzer -> Site: Navigate & collect console, network, screenshots
WebAnalyzer -> Express: Return raw telemetry
Express -> ErrorNormalizer: Generate error_type, severity & SHA-256 error_signature
Express -> MongoDB: Update Incident record (status: 'classified')
Express -> Frontend: Return 201 Created with full incident JSON
```

---

## 4. Why Web Analyzer Exists Before AI Agents

In autonomous incident response systems, AI agents require **structured, empirical ground truth evidence** to perform root cause analysis and fix generation. Relying on raw LLM prompts without structured evidence leads to hallucinations.

By running the Playwright Web Analyzer first:
1. Ground truth telemetry (network codes, JS stack traces, visual screenshot) is gathered deterministically.
2. Ground truth is normalized into a stable vector lookup key (`error_signature`).
3. Agents in Stage 2 will receive this exact, sanitized payload to query historical solutions from Chroma vector storage or consult external LLMs.

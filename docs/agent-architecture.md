# AI Ops Copilot — Agent Architecture & LangGraph Pipeline

This document describes the multi-agent system built using **Python** and **LangGraph** (`agent-service/`).

---

## 1. Overview of the Four Main Agents

```
Playwright Web Analyzer Evidence Payload
                  │
                  ▼
          [ Detector Agent ]
       "What exactly is wrong?"
                  │
                  ▼
         [ Root-Cause Agent ]
     "Why did it happen & is it known?"
       ┌──────────┴──────────┐
       │ (Vector Similarity) │
       ▼                     ▼
  Known (≥0.85)         New (<0.85)
Chroma RAG Memory      External LLM
       │                     │
       └──────────┬──────────┘
                  ▼
       [ Fix-Suggester Agent ]
     "What code patch to propose?"
                  │
                  ▼
      Human Approval Interface
                  │
          (approved == true)
                  ▼
         [ Executor Agent ]
   "Controlled Remediation & Verification"
```

### A. Detector Agent (`agents/detector.py`)
- **Responsibility**: *"What exactly is wrong?"*
- **Inputs**: Raw telemetry from Playwright Web Analyzer (HTTP status code, console logs, uncaught JS exceptions, failed network requests, DOM text).
- **Process**: Normalizes findings into a structured Pydantic schema (`DetectorOutputSchema`).
- **Outputs**: `error_detected`, `error_type`, `severity`, `summary`, `error_signature`, `evidence`, `affected_page`, `affected_service`.
- **Constraint**: Does NOT execute fixes. Output is strictly validated JSON.

### B. Root-Cause Agent (`agents/root_cause.py`)
- **Responsibility**: *"Why did this happen, and have we solved something similar before?"*
- **Process**:
  1. Receives Detector Agent findings.
  2. Constructs a query text and searches the local Chroma Vector DB for the top 3 similar historical incidents.
  3. Evaluates vector similarity score against `RAG_SIMILARITY_THRESHOLD=0.85`.
  4. If similarity ≥ 0.85: Routes to **Known Error** path using trusted historical root cause and verified solution (`is_trusted = True`).
  5. If similarity < 0.85: Routes to **New Error** path calling external LLM provider abstraction (OpenAI/Gemini). Unverified solutions are marked `is_trusted = False` (Candidate Knowledge).

### C. Fix-Suggester Agent (`agents/fix_suggester.py`)
- **Responsibility**: *"Given the diagnosis, what exact code remediation should be proposed?"*
- **Outputs**: Structured patch proposal object containing:
  - `suggested_fix`: Textual summary of remediation.
  - `steps`: Ordered list of remediation actions.
  - `confidence_score`: Percentage score (0-100%).
  - `risk_level`: `'low'` | `'medium'` | `'high'` | `'critical'`.
  - `files_affected`: Target file path, location, intended change, and reason.
  - `verification_steps`: Automated re-verification plan.
- **Constraint**: Generates structured patch objects. Does NOT modify source code or run shell commands.

### D. Executor Agent (`agents/executor.py` & `backend/src/services/executorService.ts`)
- **Responsibility**: *"Controlled Remediation & Post-Fix Verification"*
- **MANDATORY SAFETY**: Verifies `approved == true`. Execution is BLOCKED if approval is absent.
- **Process**:
  1. Changes incident status to `executing`.
  2. Fetches target file from GitHub REST API.
  3. Validates single-occurrence string replacement and path safety (`validateAndApplyPatch`).
  4. Creates feature branch (`ai-ops/fix-INC-xxx`) and submits Pull Request.
  5. Runs allowlisted tests (`npm test`, `pytest`).
  6. Re-analyzes target URL via Playwright Web Analyzer.
  7. If website is healthy: Updates status to `resolved` and saves verified solution to Chroma RAG memory.

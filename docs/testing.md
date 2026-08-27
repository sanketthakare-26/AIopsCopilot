# AI Ops Copilot — Automated Testing Suite

This document describes the test execution runner commands, test structure, and automated test scenario coverage across the Python Agent Service and Node.js Backend.

---

## 1. Test Execution Commands

### Python Agent Service Tests
```bash
cd agent-service
python tests/test_agents.py
python tests/test_executor_workflow.py
```

### Node.js Backend Tests (Vitest)
```bash
cd backend
npm test
```

---

## 2. Test Scenario Coverage

### Python Agent Test Suite (17 Scenarios)
1. `test_1_detector_recognizes_500_error`: Verifies HTTP 500 classification.
2. `test_2_detector_recognizes_js_error`: Verifies uncaught JS runtime exception parsing.
3. `test_3_detector_recognizes_timeout`: Verifies page navigation timeout handling.
4. `test_4_rag_returns_top_3_incidents`: Verifies Chroma vector DB returns top 3 historical matches.
5. `test_5_known_error_routed_to_rag`: Verifies similarity ≥ 0.85 routes to historical RAG memory.
6. `test_6_new_error_routed_to_external_llm`: Verifies similarity < 0.85 routes to external LLM provider.
7. `test_7_external_llm_failure_handled`: Verifies graceful fallback (`external_ai_unavailable`) when LLM APIs fail.
8. `test_8_similarity_threshold_evaluation`: Verifies score calculation (0.0 to 1.0).
9. `test_9_fix_suggester_generates_structured_output`: Verifies fix proposal, steps, risk level, and affected files schema.
10. `test_10_langgraph_completes_successfully`: Verifies full LangGraph StateGraph pipeline execution.
11. `test_11_langgraph_handles_failure`: Verifies graph resilience on missing inputs.
12. `test_12_agent_state_preserved`: Verifies state key persistence across graph nodes.
13. `test_13_no_executor_called_in_stage_2`: Verifies executor node holds state in `pending_approval`.
14. `test_14_candidate_new_knowledge_not_marked_trusted`: Verifies unverified LLM answers are marked `is_trusted = False`.
15. `test_approval_enforcement_blocks_unapproved_execution`: Verifies Python executor node blocks unapproved execution.
16. `test_save_verified_incident_to_chroma`: Verifies embedding and saving resolved incident to Chroma DB.
17. `test_unverified_candidate_not_saved_as_trusted`: Verifies unverified candidate solutions are excluded from trusted memory.

### Backend Test Suite (23 Scenarios)
1. URL Validator (valid HTTP/HTTPS, empty URL, malformed URL, unsupported protocols, hostname safety).
2. Deterministic Error Normalizer (HTTP 500, database error, HTTP 404, JS runtime errors, SHA-256 signature hashing).
3. Express REST Endpoints (`GET /api/health`, `POST /api/alerts`, `GET /api/incidents`, `GET /api/incidents/:id`).
4. Human Approval Endpoints (`POST /api/incidents/:id/approve`, `POST /api/incidents/:id/reject`).
5. Patch Validation & Safety (path traversal prevention `../../etc/passwd`, single-occurrence check, unified diff generation).
6. Audit Log Generation (`GET /api/incidents/:id/audit-logs`).

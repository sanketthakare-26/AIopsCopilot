import time
from typing import Dict, Any
from state import AgentState, AgentTraceStep

def fix_suggester_agent_node(state: AgentState) -> Dict[str, Any]:
    """
    Fix-Suggester Agent Node.
    Responsibility: "Given the diagnosis and historical/external knowledge, what exact remediation should be proposed?"
    Generates structured fix proposal, affected files, confidence score, and verification steps.
    """
    start_time = time.time()
    detector = state.get("detector_result", {})
    root_cause = state.get("root_cause_result", {})
    retrieved = state.get("retrieved_incidents", [])
    ext_ai = state.get("external_ai_result", {})
    url = state.get("url", "")

    severity = detector.get("severity", "medium")
    error_type = detector.get("error_type", "unknown_error")
    rag_match = state.get("rag_match_found", False)

    # Determine baseline confidence score
    if rag_match and retrieved:
        top_match = retrieved[0]
        confidence_score = min(95.0, round(top_match.get("similarity", 0.85) * 100.0, 1))
        suggested_fix = top_match.get("previous_solution", "Apply historical verified patch.")
        affected_file = top_match.get("affected_file", "backend/src/app.ts")
        verification_desc = top_match.get("verification", "Run automated unit test suite.")
        source_note = "Derived from historical RAG incident record."
    elif ext_ai and ext_ai.get("status") == "success":
        confidence_score = float(ext_ai.get("confidence_score", 80.0))
        suggested_fix = ext_ai.get("recommended_remediation", "Apply external AI recommended fix.")
        affected_file = "backend/src/controllers/incidentController.ts"
        verification_desc = "Re-analyze site via Playwright and check HTTP response code."
        source_note = "Derived from external LLM analysis."
    else:
        confidence_score = 45.0
        suggested_fix = "Manual SRE inspection required. Verify application routes and server health."
        affected_file = "backend/src/server.ts"
        verification_desc = "Manual review of logs and endpoint health."
        source_note = "Fallback baseline suggestion."

    # Assess risk level
    if severity == "critical":
        risk_level = "high"
    elif severity == "high":
        risk_level = "medium"
    else:
        risk_level = "low"

    fix_payload = {
        "suggested_fix": suggested_fix,
        "steps": [
            f"1. Review error telemetry and diagnosis for {url}.",
            f"2. Inspect target file '{affected_file}'.",
            f"3. Apply remediation: {suggested_fix}",
            f"4. Verify fix: {verification_desc}"
        ],
        "confidence_score": confidence_score,
        "risk_level": risk_level,
        "requires_code_change": error_type not in ["page_timeout", "dns_resolution_failure"],
        "files_affected": [
          {
            "file": affected_file,
            "location": "Route / Configuration handler",
            "intended_change": suggested_fix,
            "reason": f"Fix underlying {error_type} error ({source_note})"
          }
        ],
        "verification_steps": [
            "Re-run Playwright Web Analyzer on target URL",
            "Check for HTTP 200 OK status code",
            "Ensure 0 uncaught JavaScript console errors"
        ]
    }

    duration_ms = round((time.time() - start_time) * 1000, 2)
    trace_step: AgentTraceStep = {
        "agent": "FixSuggesterAgent",
        "status": "success",
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "input_summary": f"Formulated fix proposal (Confidence: {confidence_score}%, Risk: {risk_level})",
        "output_summary": f"Suggested fix for '{affected_file}': {suggested_fix[:90]}...",
        "duration_ms": duration_ms,
        "error": None
    }

    current_trace = list(state.get("agent_trace", []))
    current_trace.append(trace_step)

    return {
        "fix_suggestion": fix_payload,
        "confidence_score": confidence_score,
        "risk_level": risk_level,
        "approval_status": "pending",
        "status": "pending_approval",
        "agent_trace": current_trace
    }

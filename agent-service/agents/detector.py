import time
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional
from state import AgentState, AgentTraceStep

class DetectorOutputSchema(BaseModel):
    error_detected: bool = Field(description="Whether an explicit error was detected")
    error_type: str = Field(description="Normalized error type string")
    severity: str = Field(description="Severity classification: low, medium, high, critical")
    summary: str = Field(description="Concise description of detected problem")
    error_signature: str = Field(description="Stable SHA-256 error signature")
    evidence: List[Dict[str, Any]] = Field(default_factory=list, description="Structured technical evidence items")
    affected_page: str = Field(default="", description="Affected page URL or path")
    affected_service: str = Field(default="web-frontend", description="Inferred service component affected")

def detector_agent_node(state: AgentState) -> Dict[str, Any]:
    """
    Detector Agent Node.
    Responsibility: "What exactly is wrong?"
    Extracts structured findings from raw web analysis and populates detector_result.
    """
    start_time = time.time()
    raw = state.get("raw_web_analysis", {})
    norm = state.get("normalized_error", {})
    url = state.get("url", "")
    sig = state.get("error_signature", norm.get("error_signature", ""))

    console_errs = raw.get("console_errors", [])
    network_errs = raw.get("network_errors", [])
    visible_errs = raw.get("visible_errors", [])
    http_status = raw.get("http_status", 0)
    failure_reason = raw.get("failure_reason", None)

    error_detected = raw.get("error_detected", False) or norm.get("error_category", "none") != "none"
    error_type = norm.get("error_type", "unknown_error") if error_detected else "none"
    severity = norm.get("severity", "low") if error_detected else "low"
    summary = norm.get("error_message", "No issues detected during analysis.")

    # Assemble evidence items
    evidence: List[Dict[str, Any]] = []
    if http_status > 0:
        evidence.append({"type": "http_status", "detail": f"HTTP Response Code: {http_status}"})
    if failure_reason:
        evidence.append({"type": "navigation_failure", "detail": failure_reason})
    for c_err in console_errs[:3]:
        evidence.append({"type": "console_error", "detail": c_err.get("message", "")})
    for n_err in network_errs[:3]:
        evidence.append({"type": "network_error", "detail": f"Failed request to {n_err.get('url')} [Status {n_err.get('status')}]"})
    for v_err in visible_errs:
        evidence.append({"type": "dom_text_error", "detail": f"Visible error text on page: {v_err}"})

    # Validate output schema via Pydantic
    parsed_output = DetectorOutputSchema(
        error_detected=error_detected,
        error_type=error_type,
        severity=severity,
        summary=summary,
        error_signature=sig,
        evidence=evidence,
        affected_page=url,
        affected_service="server-backend" if norm.get("error_category") == "server" else "web-frontend"
    )

    duration_ms = round((time.time() - start_time) * 1000, 2)
    trace_step: AgentTraceStep = {
        "agent": "DetectorAgent",
        "status": "success",
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "input_summary": f"Analyzed telemetry for {url} [HTTP {http_status}]",
        "output_summary": f"Detected error_type='{error_type}' with severity='{severity}'",
        "duration_ms": duration_ms,
        "error": None
    }

    current_trace = list(state.get("agent_trace", []))
    current_trace.append(trace_step)

    return {
        "detector_result": parsed_output.model_dump(),
        "status": "classified",
        "agent_trace": current_trace
    }

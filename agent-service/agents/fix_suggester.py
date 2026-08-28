"""
fix_suggester.py — Fix-Suggester Agent Node

Responsibility:
  "Given the root-cause diagnosis, fetch real source code from the backend and
   produce a structured, deterministic PatchProposal for the Executor agent."

Workflow:
  1. Determine the target file from root-cause result or external AI output.
  2. If project_id is set, call the backend's internal file-content API to
     retrieve the actual source code from GitHub.
  3. Call the configured LLM with the real source + error context to generate
     a precise old_code → new_code patch.
  4. Produce a structured PatchProposal and include the human-readable
     fix_suggestion payload for UI display.

Fallback behaviour (when GitHub is unconfigured or file not found):
  - patch_proposal is set to None.
  - patch_error_code is set to the specific error code for UI display.
  - fix_suggestion still contains the best available remediation guidance.
  - Status is still set to 'pending_approval' so the operator can decide.
"""

import time
import json
import difflib
import requests
from typing import Dict, Any, Optional
from state import AgentState, AgentTraceStep, PatchProposal
from config import config
from llm import get_llm_provider


# ── Helpers ────────────────────────────────────────────────────────────────────

def _fetch_source_file(incident_id: str, file_path: str) -> tuple[Optional[str], Optional[str]]:
    """
    Calls the backend internal file-content API to fetch real source code.
    Returns (content, error_code).  On success error_code is None.
    On failure, content is None and error_code is a machine-readable error string.
    """
    if not incident_id:
        return None, "NO_INCIDENT_ID"

    url = f"{config.BACKEND_SERVICE_URL}/internal/file-content"
    headers: Dict[str, str] = {"Content-Type": "application/json"}
    if config.INTERNAL_API_KEY:
        headers["x-internal-api-key"] = config.INTERNAL_API_KEY

    try:
        resp = requests.post(
            url,
            json={"incident_id": incident_id, "file_path": file_path},
            headers=headers,
            timeout=15,
        )
        if resp.status_code == 200:
            data = resp.json()
            return data.get("content", ""), None
        else:
            data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
            error_code = data.get("error", f"BACKEND_HTTP_{resp.status_code}")
            return None, error_code
    except requests.exceptions.ConnectionError:
        return None, "BACKEND_UNREACHABLE"
    except requests.exceptions.Timeout:
        return None, "BACKEND_TIMEOUT"
    except Exception as e:
        return None, f"BACKEND_UNKNOWN_ERROR: {str(e)[:80]}"


def _build_patch_via_llm(
    source_content: str,
    file_path: str,
    error_context: Dict[str, Any],
    root_cause: str,
    url: str,
) -> tuple[Optional[Dict[str, Any]], Optional[str]]:
    """
    Calls the configured LLM to generate a structured patch proposal.
    Returns (patch_dict, error_code).
    patch_dict keys: file, operation, old_code, new_code, reason
    """
    llm = get_llm_provider()

    prompt_system = (
        "You are an expert DevOps & software engineer. You will analyze source code and produce "
        "a minimal, safe, targeted code patch to fix the described error. "
        "Your response MUST be valid JSON only with these exact fields:\n"
        "{\n"
        '  "operation": "replace",\n'
        '  "old_code": "<exact original lines to replace>",\n'
        '  "new_code": "<replacement code>",\n'
        '  "reason": "<one-sentence explanation>"\n'
        "}\n"
        "Rules:\n"
        "- old_code must be an exact verbatim substring of the source file provided.\n"
        "- new_code must be syntactically valid for the file's language.\n"
        "- Make the smallest possible change that fixes the issue.\n"
        "- If you cannot produce a safe, targeted patch, respond with exactly: NO_PATCH_POSSIBLE"
    )

    prompt_user = (
        f"# Error Context\n"
        f"URL: {url}\n"
        f"Root Cause: {root_cause}\n"
        f"Error Type: {error_context.get('error_type', 'unknown')}\n"
        f"Error Message: {error_context.get('error_message', '')}\n\n"
        f"# Source File: {file_path}\n"
        f"```\n{source_content[:6000]}\n```\n\n"  # Limit to 6k chars to fit token limits
        f"Generate the patch JSON:"
    )

    try:
        raw_response = llm.generate_patch(prompt_system=prompt_system, prompt_user=prompt_user)
    except AttributeError:
        # LLM provider doesn't implement generate_patch — use analyze_incident as fallback
        return None, "LLM_NO_PATCH_METHOD"
    except Exception as e:
        return None, f"LLM_CALL_FAILED: {str(e)[:80]}"

    if not raw_response or raw_response.strip() == "NO_PATCH_POSSIBLE":
        return None, "LLM_NO_PATCH_POSSIBLE"

    # Parse JSON response
    try:
        # Strip markdown code fences if model added them
        cleaned = raw_response.strip()
        if cleaned.startswith("```"):
            cleaned = "\n".join(cleaned.split("\n")[1:])
        if cleaned.endswith("```"):
            cleaned = "\n".join(cleaned.split("\n")[:-1])
        patch_data = json.loads(cleaned.strip())
        return patch_data, None
    except json.JSONDecodeError as e:
        return None, f"LLM_INVALID_JSON: {str(e)[:60]}"


def _compute_diff(old_code: str, new_code: str, file_path: str) -> str:
    """Generates a unified diff preview string."""
    diff_lines = list(difflib.unified_diff(
        old_code.splitlines(keepends=True),
        new_code.splitlines(keepends=True),
        fromfile=f"a/{file_path}",
        tofile=f"b/{file_path}",
        lineterm="",
    ))
    return "".join(diff_lines) if diff_lines else ""


def _infer_affected_file(root_cause_result: Dict[str, Any], external_ai_result: Dict[str, Any]) -> str:
    """Extracts the most likely affected file from agent results."""
    for source in (root_cause_result, external_ai_result):
        for key in ("affected_file", "target_file", "file"):
            val = source.get(key, "")
            if val and isinstance(val, str) and "/" in val:
                return val
    # Fallback heuristics
    return "backend/src/server.ts"


# ── Main Agent Node ────────────────────────────────────────────────────────────

def fix_suggester_agent_node(state: AgentState) -> Dict[str, Any]:
    """
    Fix-Suggester Agent Node.

    Produces:
      - fix_suggestion   : Human-readable remediation payload (for MongoDB / UI)
      - patch_proposal   : Machine-readable PatchProposal (for Executor)
      - source_file_content : Raw fetched source (None if unavailable)
      - patch_error_code : Error code string if patch generation was blocked
      - confidence_score, risk_level, approval_status, status, agent_trace
    """
    start_time = time.time()
    detector      = state.get("detector_result", {})
    root_cause    = state.get("root_cause_result", {})
    ext_ai        = state.get("external_ai_result", {})
    retrieved     = state.get("retrieved_incidents", [])
    rag_match     = state.get("rag_match_found", False)
    incident_id   = state.get("incident_id", "")
    project_id    = state.get("project_id")
    url           = state.get("url", "")
    norm          = state.get("normalized_error", {})

    severity    = detector.get("severity", "medium")
    error_type  = detector.get("error_type", norm.get("error_type", "unknown_error"))
    error_msg   = norm.get("error_message", "")

    # ── Step 1: Determine fix guidance from RAG / External AI ─────────────────
    if rag_match and retrieved:
        top_match = retrieved[0]
        confidence_score = min(95.0, round(top_match.get("similarity", 0.85) * 100.0, 1))
        suggested_fix    = top_match.get("previous_solution", "Apply historical verified patch.")
        affected_file    = top_match.get("affected_file", _infer_affected_file(root_cause, ext_ai))
        verification_desc = top_match.get("verification", "Run automated unit test suite.")
        source_note      = "Derived from historical RAG incident record."
        likely_root_cause = root_cause.get("likely_root_cause", "Known error — matched via Chroma RAG.")
    elif ext_ai and ext_ai.get("status") == "success":
        confidence_score = float(ext_ai.get("confidence_score", 72.0))
        suggested_fix    = ext_ai.get("recommended_remediation", "Apply external AI recommended fix.")
        affected_file    = ext_ai.get("affected_file", _infer_affected_file(root_cause, ext_ai))
        verification_desc = "Re-analyze site via Playwright and check HTTP response code."
        source_note      = f"Derived from external LLM ({ext_ai.get('provider', 'unknown')})."
        likely_root_cause = root_cause.get("likely_root_cause", ext_ai.get("likely_root_cause", "Unknown."))
    else:
        confidence_score = 40.0
        suggested_fix    = "Manual SRE inspection required. Verify application routes and server health."
        affected_file    = _infer_affected_file(root_cause, ext_ai)
        verification_desc = "Manual review of logs and endpoint health."
        source_note      = "Fallback baseline suggestion."
        likely_root_cause = root_cause.get("likely_root_cause", "Unknown.")

    # ── Step 2: Assess risk level ─────────────────────────────────────────────
    risk_level = "high" if severity == "critical" else ("medium" if severity == "high" else "low")

    # ── Step 3: Attempt to fetch real source code from GitHub ─────────────────
    source_content: Optional[str] = None
    patch_error_code: Optional[str] = None
    patch_proposal: Optional[PatchProposal] = None

    if project_id:
        source_content, fetch_error = _fetch_source_file(incident_id, affected_file)
        if fetch_error:
            patch_error_code = fetch_error
        elif source_content is not None:
            # ── Step 4: Call LLM to produce a precise code patch ──────────────
            error_context = {
                "error_type": error_type,
                "error_message": error_msg,
                "root_cause": likely_root_cause,
                "suggested_fix": suggested_fix,
            }
            patch_data, patch_gen_error = _build_patch_via_llm(
                source_content=source_content,
                file_path=affected_file,
                error_context=error_context,
                root_cause=likely_root_cause,
                url=url,
            )
            if patch_gen_error:
                patch_error_code = patch_gen_error
            elif patch_data:
                old_code = patch_data.get("old_code", "")
                new_code = patch_data.get("new_code", "")
                # Safety: verify old_code exists in source
                if old_code and old_code in source_content:
                    diff_str = _compute_diff(old_code, new_code, affected_file)
                    patch_proposal = {
                        "file":      affected_file,
                        "operation": patch_data.get("operation", "replace"),
                        "old_code":  old_code,
                        "new_code":  new_code,
                        "reason":    patch_data.get("reason", suggested_fix),
                        "diff":      diff_str,
                    }
                    # Update suggested_fix to reflect the actual patch
                    suggested_fix = patch_data.get("reason", suggested_fix)
                    confidence_score = min(confidence_score + 10.0, 98.0)  # Boost for real patch
                else:
                    patch_error_code = "PATCH_OLD_CODE_NOT_FOUND_IN_SOURCE"
            else:
                patch_error_code = "LLM_RETURNED_EMPTY_PATCH"
    else:
        patch_error_code = "NO_PROJECT_ID_FOR_GITHUB_FETCH"

    # ── Step 5: Assemble fix_suggestion payload (UI / MongoDB display) ────────
    fix_payload = {
        "suggested_fix":       suggested_fix,
        "likely_root_cause":   likely_root_cause,
        "source_note":         source_note,
        "patch_available":     patch_proposal is not None,
        "patch_error_code":    patch_error_code,
        "steps": [
            f"1. Review error telemetry and diagnosis for {url}.",
            f"2. Inspect target file '{affected_file}'.",
            f"3. Apply remediation: {suggested_fix}",
            f"4. Verify fix: {verification_desc}",
        ],
        "confidence_score":    confidence_score,
        "risk_level":          risk_level,
        "requires_code_change": error_type not in ["page_timeout", "dns_resolution_failure"],
        "files_affected": [
            {
                "file":           affected_file,
                "location":       "Route / Configuration handler",
                "intended_change": suggested_fix,
                "reason":         f"Fix underlying {error_type} error ({source_note})",
                "has_patch":      patch_proposal is not None,
            }
        ],
        "patch_details": patch_proposal,  # Include structured patch in UI payload too
        "verification_steps": [
            "Re-run Playwright Web Analyzer on target URL",
            "Check for HTTP 200 OK status code",
            "Ensure 0 uncaught JavaScript console errors",
        ],
    }

    # ── Step 6: Build trace entry ─────────────────────────────────────────────
    duration_ms = round((time.time() - start_time) * 1000, 2)
    patch_status = "real_patch" if patch_proposal else f"no_patch ({patch_error_code})"
    trace_step: AgentTraceStep = {
        "agent":        "FixSuggesterAgent",
        "status":       "success",
        "timestamp":    time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "input_summary": (
            f"File: '{affected_file}', Source fetched: {source_content is not None}, "
            f"Confidence: {confidence_score}%, Risk: {risk_level}"
        ),
        "output_summary": f"Patch status: {patch_status}. Fix: {suggested_fix[:80]}...",
        "duration_ms":  duration_ms,
        "error":        patch_error_code,
    }

    current_trace = list(state.get("agent_trace", []))
    current_trace.append(trace_step)

    return {
        "fix_suggestion":       fix_payload,
        "patch_proposal":       patch_proposal,
        "source_file_content":  source_content,
        "patch_error_code":     patch_error_code,
        "confidence_score":     confidence_score,
        "risk_level":           risk_level,
        "approval_status":      "pending",
        "status":               "pending_approval",
        "agent_trace":          current_trace,
    }

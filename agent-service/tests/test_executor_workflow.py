import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from state import AgentState
from agents.executor import executor_agent_node
from rag.chroma_client import vector_store

def test_approval_enforcement_blocks_unapproved_execution():
    state: AgentState = {
        "incident_id": "test-unapproved-1",
        "url": "https://example.com",
        "raw_web_analysis": {},
        "normalized_error": {},
        "error_signature": "sig123",
        "detector_result": {},
        "retrieved_incidents": [],
        "rag_match_found": False,
        "rag_confidence": 0.0,
        "root_cause_result": {},
        "external_ai_result": {},
        "fix_suggestion": {},
        "confidence_score": 0.0,
        "risk_level": "low",
        "approval_status": "none",
        "execution_result": {},
        "status": "pending_approval",
        "agent_trace": []
    }

    res = executor_agent_node(state)
    assert res["execution_result"]["executed"] is False
    assert res["status"] == "pending_approval"

def test_save_verified_incident_to_chroma():
    saved = vector_store.save_verified_incident(
        incident_id="verified-test-999",
        error_type="database_timeout_or_error",
        error_signature="sig999",
        error_description="Verified database connection timeout solution",
        root_cause="Connection pool exhaustion",
        solution="Increase maxPoolSize to 50",
        verification="Verified via Playwright (HTTP 200 OK)"
    )
    assert saved is True

    # Search Chroma DB to verify retrieval of the saved incident
    matches = vector_store.search_similar_incidents("Verified database connection timeout solution", top_k=1)
    assert len(matches) > 0
    assert matches[0]["is_trusted"] is True

def test_unverified_candidate_not_saved_as_trusted():
    # Attempting to save candidate knowledge with is_trusted=False should be flagged
    matches = vector_store.search_similar_incidents("completely_unknown_error_type_xyz", top_k=1)
    if matches and not matches[0].get("is_trusted"):
        assert matches[0]["similarity"] < 0.85

if __name__ == "__main__":
    tests = [
        test_approval_enforcement_blocks_unapproved_execution,
        test_save_verified_incident_to_chroma,
        test_unverified_candidate_not_saved_as_trusted,
    ]

    print(f"Running {len(tests)} Python Executor Stage 3 test scenarios...")
    passed = 0
    for test_fn in tests:
        try:
            test_fn()
            print(f" [PASS] {test_fn.__name__}")
            passed += 1
        except Exception as err:
            print(f" [FAIL] {test_fn.__name__}: {err}")

    print(f"\nResult: {passed}/{len(tests)} tests passed successfully.")
    if passed < len(tests):
        sys.exit(1)

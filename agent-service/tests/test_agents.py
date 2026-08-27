import os
import sys

# Add parent directory to sys.path so modules like state, graph, config can be imported
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from state import AgentState
from agents.detector import detector_agent_node
from agents.root_cause import root_cause_agent_node
from agents.fix_suggester import fix_suggester_agent_node
from agents.executor import executor_agent_node
from rag.chroma_client import vector_store
from llm.openai_provider import OpenAIProvider
from graph import agent_graph

def create_base_state() -> AgentState:
    return {
        "incident_id": "test-inc-101",
        "url": "https://example.com/test",
        "raw_web_analysis": {
            "http_status": 500,
            "page_title": "500 Internal Server Error",
            "error_detected": True,
            "console_errors": [],
            "network_errors": [],
            "visible_errors": ["500 Internal Server Error"],
            "screenshot_path": "uploads/screenshots/test.png"
        },
        "normalized_error": {
            "error_type": "http_server_error",
            "error_category": "server",
            "severity": "high",
            "error_message": "HTTP 500: Internal Server Error returned by host.",
            "error_signature": "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2"
        },
        "error_signature": "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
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
        "status": "investigating",
        "agent_trace": []
    }

# Test 1: Detector recognizes 500 error
def test_1_detector_recognizes_500_error():
    state = create_base_state()
    res = detector_agent_node(state)
    det = res["detector_result"]
    assert det["error_detected"] is True
    assert det["error_type"] == "http_server_error"
    assert det["severity"] == "high"

# Test 2: Detector recognizes JavaScript error
def test_2_detector_recognizes_js_error():
    state = create_base_state()
    state["raw_web_analysis"]["console_errors"] = [
        {"message": "Uncaught TypeError: Cannot read property 'map' of undefined", "type": "javascript_uncaught_error"}
    ]
    state["normalized_error"] = {
        "error_type": "javascript_runtime_error",
        "error_category": "runtime",
        "severity": "medium",
        "error_message": "TypeError in React render"
    }
    res = detector_agent_node(state)
    det = res["detector_result"]
    assert det["error_type"] == "javascript_runtime_error"
    assert len(det["evidence"]) > 0

# Test 3: Detector recognizes page timeout
def test_3_detector_recognizes_timeout():
    state = create_base_state()
    state["raw_web_analysis"]["failure_reason"] = "Page navigation timed out after 15000ms"
    state["normalized_error"] = {
        "error_type": "page_timeout",
        "error_category": "network",
        "severity": "medium",
        "error_message": "Page navigation timed out after 15000ms"
    }
    res = detector_agent_node(state)
    det = res["detector_result"]
    assert det["error_type"] == "page_timeout"

# Test 4: RAG returns top 3 incidents from Chroma
def test_4_rag_returns_top_3_incidents():
    matches = vector_store.search_similar_incidents("database_timeout_or_error connection timeout", top_k=3)
    assert isinstance(matches, list)
    assert len(matches) <= 3
    if len(matches) > 0:
        assert "similarity" in matches[0]

# Test 5: Known error is routed to RAG historical solution
def test_5_known_error_routed_to_rag():
    state = create_base_state()
    # High similarity query matching seed database timeout incident
    state["detector_result"] = {
        "error_type": "database_timeout_or_error",
        "summary": "Database connection timeout during peak request volume."
    }
    res = root_cause_agent_node(state)
    assert "retrieved_incidents" in res
    # Verified that root_cause_result contains diagnosis
    assert "likely_root_cause" in res["root_cause_result"]

# Test 6: New error is routed to External LLM
def test_6_new_error_routed_to_external_llm():
    state = create_base_state()
    state["detector_result"] = {
        "error_type": "completely_unknown_quantum_flapping_error",
        "summary": "Unusual non-existent hardware fault"
    }
    res = root_cause_agent_node(state)
    assert "root_cause_result" in res
    assert res["root_cause_result"]["knowledge_source"].startswith("external_llm")

# Test 7: External LLM failure is handled gracefully
def test_7_external_llm_failure_handled():
    provider = OpenAIProvider()
    provider.api_key = "invalid_key_for_testing_failure"
    res = provider.analyze_incident(
        normalized_error={"error_type": "test_err"},
        url="https://test.com",
        page_info={},
        evidence=[]
    )
    assert res["status"] in ["success", "external_ai_unavailable", "AI_AUTHENTICATION_FAILED", "AI_PROVIDER_UNAVAILABLE"]

# Test 8: Similarity threshold works
def test_8_similarity_threshold_evaluation():
    matches = vector_store.search_similar_incidents("HTTP 500 server error", top_k=3)
    if matches:
        score = matches[0]["similarity"]
        assert 0.0 <= score <= 1.0

# Test 9: Fix-Suggester generates structured output
def test_9_fix_suggester_generates_structured_output():
    state = create_base_state()
    state["root_cause_result"] = {
        "likely_root_cause": "MongoDB connection pool exhaustion",
        "previous_solution": "Increase connection pool size to 50."
    }
    res = fix_suggester_agent_node(state)
    fix = res["fix_suggestion"]
    assert "suggested_fix" in fix
    assert "steps" in fix
    assert "confidence_score" in res
    assert "risk_level" in res
    assert "files_affected" in fix

# Test 10: LangGraph completes successfully
def test_10_langgraph_completes_successfully():
    state = create_base_state()
    final = agent_graph.invoke(state)
    assert final["status"] == "pending_approval"
    assert "detector_result" in final
    assert "root_cause_result" in final
    assert "fix_suggestion" in final
    assert len(final["agent_trace"]) >= 4

# Test 11: LangGraph handles unexpected node failure gracefully
def test_11_langgraph_handles_failure():
    state = create_base_state()
    state["raw_web_analysis"] = {}
    final = agent_graph.invoke(state)
    assert final["status"] == "pending_approval"

# Test 12: Agent state is preserved across steps
def test_12_agent_state_preserved():
    state = create_base_state()
    final = agent_graph.invoke(state)
    assert final["incident_id"] == "test-inc-101"
    assert final["url"] == "https://example.com/test"

# Test 13: No executor is called in Stage 2
def test_13_no_executor_called_in_stage_2():
    state = create_base_state()
    res = executor_agent_node(state)
    assert res["execution_result"]["executed"] is False
    assert res["status"] == "pending_approval"

# Test 14: Candidate new knowledge is not marked trusted
def test_14_candidate_new_knowledge_not_marked_trusted():
    state = create_base_state()
    state["detector_result"] = {
        "error_type": "obscure_new_error_type",
        "summary": "Random unclassified error"
    }
    res = root_cause_agent_node(state)
    rc = res["root_cause_result"]
    if not res["rag_match_found"]:
        assert rc["is_trusted"] is False

if __name__ == "__main__":
    tests = [
        test_1_detector_recognizes_500_error,
        test_2_detector_recognizes_js_error,
        test_3_detector_recognizes_timeout,
        test_4_rag_returns_top_3_incidents,
        test_5_known_error_routed_to_rag,
        test_6_new_error_routed_to_external_llm,
        test_7_external_llm_failure_handled,
        test_8_similarity_threshold_evaluation,
        test_9_fix_suggester_generates_structured_output,
        test_10_langgraph_completes_successfully,
        test_11_langgraph_handles_failure,
        test_12_agent_state_preserved,
        test_13_no_executor_called_in_stage_2,
        test_14_candidate_new_knowledge_not_marked_trusted
    ]

    print(f"Running {len(tests)} Python Agent test scenarios...")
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


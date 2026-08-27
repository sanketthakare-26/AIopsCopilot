import time
from typing import Dict, Any
from state import AgentState, AgentTraceStep
from rag.chroma_client import vector_store
from llm import get_llm_provider
from config import config

def root_cause_agent_node(state: AgentState) -> Dict[str, Any]:
    """
    Root-Cause Agent Node.
    Responsibility: "Why did this happen, and have we solved something similar before?"
    Queries Chroma vector DB for top 3 historical incidents, evaluates similarity,
    and routes to historical RAG solution or external LLM fallback.
    """
    start_time = time.time()
    url = state.get("url", "")
    detector = state.get("detector_result", {})
    norm = state.get("normalized_error", {})
    raw = state.get("raw_web_analysis", {})

    error_type = detector.get("error_type", norm.get("error_type", "unknown"))
    summary = detector.get("summary", norm.get("error_message", ""))

    # 1. Generate retrieval query text
    query_text = f"{error_type}: {summary}"

    # 2. Query Chroma vector database for top 3 similar incidents
    top_3_incidents = vector_store.search_similar_incidents(query_text=query_text, top_k=3)

    # 3. Evaluate similarity score against threshold
    best_match = top_3_incidents[0] if top_3_incidents else None
    highest_similarity = best_match["similarity"] if best_match else 0.0
    threshold = config.RAG_SIMILARITY_THRESHOLD

    rag_match_found = highest_similarity >= threshold and best_match is not None and best_match.get("is_trusted", True)

    root_cause_info: Dict[str, Any] = {}
    external_ai_info: Dict[str, Any] = {}

    if rag_match_found and best_match:
        # Known Error path: Use trusted historical knowledge
        root_cause_info = {
            "match_found": True,
            "match_confidence": highest_similarity,
            "likely_root_cause": best_match.get("root_cause", "Historical matching root cause."),
            "previous_solution": best_match.get("previous_solution", "Historical verified fix."),
            "verification_history": best_match.get("verification", "Previously verified."),
            "knowledge_source": "chroma_vector_db_historical",
            "is_trusted": True
        }
    else:
        # New/Unknown Error path: Call configured external LLM
        llm_provider = get_llm_provider()
        external_ai_info = llm_provider.analyze_incident(
            normalized_error=norm,
            url=url,
            page_info={"http_status": raw.get("http_status"), "title": raw.get("page_title")},
            evidence=detector.get("evidence", [])
        )

        root_cause_info = {
            "match_found": False,
            "match_confidence": highest_similarity,
            "likely_root_cause": external_ai_info.get("likely_root_cause", "External AI inferred root cause."),
            "previous_solution": external_ai_info.get("recommended_remediation", "External AI suggested remediation."),
            "verification_history": "Not yet verified (Candidate Knowledge)",
            "knowledge_source": f"external_llm_{external_ai_info.get('provider', 'mock')}",
            # Candidate knowledge from external LLM is NOT marked trusted until verified in Stage 3
            "is_trusted": False
        }

    duration_ms = round((time.time() - start_time) * 1000, 2)
    source_label = "Chroma RAG Historical Memory" if rag_match_found else f"External AI ({config.LLM_PROVIDER})"
    trace_step: AgentTraceStep = {
        "agent": "RootCauseAgent",
        "status": "success",
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "input_summary": f"Queried Chroma RAG (Top similarity: {highest_similarity:.2f}, Threshold: {threshold})",
        "output_summary": f"Diagnosed via {source_label}: '{root_cause_info['likely_root_cause'][:100]}...'",
        "duration_ms": duration_ms,
        "error": None
    }

    current_trace = list(state.get("agent_trace", []))
    current_trace.append(trace_step)

    return {
        "retrieved_incidents": top_3_incidents,
        "rag_match_found": rag_match_found,
        "rag_confidence": highest_similarity,
        "root_cause_result": root_cause_info,
        "external_ai_result": external_ai_info,
        "status": "investigating",
        "agent_trace": current_trace
    }

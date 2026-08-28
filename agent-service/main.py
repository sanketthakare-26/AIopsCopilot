"""
AI Ops Copilot - Python Agent Service (Stage 3)
Houses the LangGraph stateful multi-agent system:
- Detector Agent
- Root-Cause Agent (Chroma RAG Vector DB Search & External LLM Fallback)
- Fix-Suggester Agent (Real source fetch + structured PatchProposal generation)
- Executor Interface
"""
from fastapi import FastAPI, HTTPException, Body
from pydantic import BaseModel, Field
from typing import Dict, Any, Optional
import uvicorn

from state import AgentState
from graph import agent_graph

app = FastAPI(
    title="AI Ops Agent Service",
    description="Autonomous incident response multi-agent orchestrator powered by LangGraph.",
    version="2.0.0"
)

class AnalyzeRequestPayload(BaseModel):
    incident_id: str = Field(description="Unique Mongo Incident ID")
    project_id: Optional[str] = Field(default=None, description="MonitoredProject ID (None for legacy incidents)")
    url: str = Field(description="Target site URL")
    raw_web_analysis: Dict[str, Any] = Field(default_factory=dict, description="Playwright analyzer output")
    normalized_error: Dict[str, Any] = Field(default_factory=dict, description="Normalized error representation")
    error_signature: Optional[str] = Field(default="", description="Deterministic SHA-256 error signature")

@app.get("/")
def read_root():
    return {
        "service": "AI Ops Agent Service",
        "status": "operational",
        "stage": 2,
        "features": ["langgraph", "chroma_rag", "llm_abstraction", "detector", "root_cause", "fix_suggester"]
    }

@app.get("/health")
def health_check():
    return {"status": "healthy", "service": "agent-service", "stage": 2}

@app.post("/analyze")
def analyze_incident_endpoint(payload: AnalyzeRequestPayload = Body(...)):
    """
    POST /analyze
    Executes the LangGraph Multi-Agent pipeline for an incident alert.
    """
    try:
        initial_state: AgentState = {
            "incident_id": payload.incident_id,
            "project_id": payload.project_id,
            "url": payload.url,
            "raw_web_analysis": payload.raw_web_analysis,
            "normalized_error": payload.normalized_error,
            "error_signature": payload.error_signature or payload.normalized_error.get("error_signature", ""),
            "detector_result": {},
            "retrieved_incidents": [],
            "rag_match_found": False,
            "rag_confidence": 0.0,
            "root_cause_result": {},
            "external_ai_result": {},
            "fix_suggestion": {},
            "patch_proposal": None,
            "source_file_content": None,
            "patch_error_code": None,
            "confidence_score": 0.0,
            "risk_level": "low",
            "approval_status": "none",
            "execution_result": {},
            "status": "investigating",
            "agent_trace": []
        }

        # Invoke LangGraph StateGraph pipeline
        final_state = agent_graph.invoke(initial_state)

        return {
            "success": True,
            "incident_id": final_state["incident_id"],
            "status": final_state["status"],
            "detector_result": final_state["detector_result"],
            "retrieved_incidents": final_state["retrieved_incidents"],
            "rag_match_found": final_state["rag_match_found"],
            "rag_confidence": final_state["rag_confidence"],
            "root_cause_result": final_state["root_cause_result"],
            "external_ai_result": final_state["external_ai_result"],
            "fix_suggestion": final_state["fix_suggestion"],
            "patch_proposal": final_state.get("patch_proposal"),
            "patch_error_code": final_state.get("patch_error_code"),
            "confidence_score": final_state["confidence_score"],
            "risk_level": final_state["risk_level"],
            "approval_status": final_state["approval_status"],
            "agent_trace": final_state["agent_trace"]
        }
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Agent workflow execution error: {str(err)}")

class SaveKnowledgePayload(BaseModel):
    incident_id: str
    error_type: str
    error_signature: Optional[str] = ""
    error_description: str
    root_cause: str
    solution: str
    verification: str
    is_trusted: bool = True

@app.post("/save-knowledge")
def save_knowledge_endpoint(payload: SaveKnowledgePayload = Body(...)):
    """
    POST /save-knowledge
    Embeds and stores a verified resolved incident into Chroma Vector DB.
    """
    if not payload.is_trusted:
        raise HTTPException(status_code=400, detail="Unverified candidate knowledge cannot be saved as trusted memory.")

    from rag.chroma_client import vector_store
    success = vector_store.save_verified_incident(
        incident_id=payload.incident_id,
        error_type=payload.error_type,
        error_signature=payload.error_signature or "",
        error_description=payload.error_description,
        root_cause=payload.root_cause,
        solution=payload.solution,
        verification=payload.verification
    )
    return {"success": success, "incident_id": payload.incident_id, "message": "Saved to Chroma RAG memory."}

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)

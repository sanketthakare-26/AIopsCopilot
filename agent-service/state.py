from typing import TypedDict, List, Dict, Any, Optional

class AgentTraceStep(TypedDict):
    """Trace recording for each agent step execution."""
    agent: str
    status: str
    timestamp: str
    input_summary: str
    output_summary: str
    duration_ms: float
    error: Optional[str]

class AgentState(TypedDict):
    """
    Strongly defined LangGraph Agent State shared across Detector, Root-Cause,
    Chroma RAG Router, External AI Fallback, and Fix-Suggester agents.
    """

    # 1. Primary Identifiers & Inputs
    incident_id: str                   # Unique MongoDB incident ID
    project_id: Optional[str]          # MonitoredProject ID (None for legacy incidents)
    url: str                           # Target website URL analyzed

    # 2. Raw & Normalized Web Evidence
    raw_web_analysis: Dict[str, Any]   # Telemetry output from Playwright Web Analyzer
    normalized_error: Dict[str, Any]   # Deterministic normalized error classification
    error_signature: str               # Stable SHA-256 error signature string

    # 3. Agent 1: Detector Output
    detector_result: Dict[str, Any]    # Detector agent output (error_detected, type, severity, evidence)

    # 4. RAG Memory & Root-Cause Analysis
    retrieved_incidents: List[Dict[str, Any]] # Top 3 similar incidents fetched from Chroma
    rag_match_found: bool              # True if similarity >= RAG_SIMILARITY_THRESHOLD (e.g. 0.85)
    rag_confidence: float              # Highest similarity score (0.0 to 1.0)
    root_cause_result: Dict[str, Any]  # Diagnosis result (from RAG or External LLM)
    external_ai_result: Dict[str, Any] # Response from External LLM fallback if new incident

    # 5. Agent 3: Fix-Suggester Output
    fix_suggestion: Dict[str, Any]     # Remediation plan, code changes, verification steps
    confidence_score: float            # Overall confidence score (0 to 100)
    risk_level: str                    # Risk assessment ('low', 'medium', 'high', 'critical')

    # 6. Stage 3 Executor & Lifecycle Placeholders
    approval_status: str               # Status of human approval ('none', 'pending', 'approved', 'rejected')
    execution_result: Dict[str, Any]   # Placeholder for Stage 3 Executor output
    status: str                        # Lifecycle status ('investigating', 'pending_approval', etc.)

    # 7. Agent Execution Trace Log
    agent_trace: List[AgentTraceStep]  # Chronological operational trace of agent decisions

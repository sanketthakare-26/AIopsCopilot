from langgraph.graph import StateGraph, START, END
from state import AgentState
from agents.detector import detector_agent_node
from agents.root_cause import root_cause_agent_node
from agents.fix_suggester import fix_suggester_agent_node
from agents.executor import executor_agent_node

def create_agent_graph():
    """
    Constructs and compiles the LangGraph StateGraph workflow for Stage 2.
    """
    workflow = StateGraph(AgentState)

    # 1. Add Agent Nodes
    workflow.add_node("detector", detector_agent_node)
    workflow.add_node("root_cause", root_cause_agent_node)
    workflow.add_node("fix_suggester", fix_suggester_agent_node)
    workflow.add_node("executor_placeholder", executor_agent_node)

    # 2. Define Execution Edges
    workflow.add_edge(START, "detector")
    workflow.add_edge("detector", "root_cause")
    workflow.add_edge("root_cause", "fix_suggester")
    workflow.add_edge("fix_suggester", "executor_placeholder")
    workflow.add_edge("executor_placeholder", END)

    # 3. Compile Graph
    app_graph = workflow.compile()
    return app_graph

# Global compiled graph instance
agent_graph = create_agent_graph()

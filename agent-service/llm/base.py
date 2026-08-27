from abc import ABC, abstractmethod
from typing import Dict, Any

class BaseLLMProvider(ABC):
    """
    Abstract Base Class for External LLM Providers (OpenAI, Gemini, Mock).
    """

    @abstractmethod
    def analyze_incident(
        self,
        normalized_error: Dict[str, Any],
        url: str,
        page_info: Dict[str, Any],
        evidence: list
    ) -> Dict[str, Any]:
        """
        Analyzes an incident using external LLM and returns structured diagnosis.

        Returns:
        {
          "likely_root_cause": str,
          "recommended_remediation": str,
          "confidence_score": float,
          "reasoning_summary": str,
          "important_assumptions": list[str],
          "provider": str,
          "status": "success" | "external_ai_unavailable"
        }
        """
        pass

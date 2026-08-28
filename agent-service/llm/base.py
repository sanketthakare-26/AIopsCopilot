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

    @abstractmethod
    def generate_patch(self, prompt_system: str, prompt_user: str) -> str:
        """
        Calls the LLM with a system + user prompt and returns the raw text response.
        Used by the Fix-Suggester to obtain a structured JSON patch.

        Returns:
          - A raw string containing the LLM's response (should be valid JSON).
          - The string "NO_PATCH_POSSIBLE" if the LLM determines no patch can be made.
          - Raises an exception on API errors.
        """
        pass


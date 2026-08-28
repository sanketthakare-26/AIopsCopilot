import os
import json
import httpx
from typing import Dict, Any
from .base import BaseLLMProvider
from config import config

class GeminiProvider(BaseLLMProvider):
    def __init__(self):
        self.api_key = config.GEMINI_API_KEY or os.getenv("GEMINI_API_KEY", "")
        self.model = config.GEMINI_MODEL
        self.execution_mode = os.getenv("EXECUTION_MODE", "real").lower()

    def analyze_incident(
        self,
        normalized_error: Dict[str, Any],
        url: str,
        page_info: Dict[str, Any],
        evidence: list
    ) -> Dict[str, Any]:
        # 1. Unconfigured check - NEVER fallback to mock in real mode
        if not self.api_key or self.api_key.strip() == "" or self.api_key.startswith("mock_"):
            if self.execution_mode == "mock":
                return self._mock_fallback(normalized_error, url)
            return {
                "status": "AI_PROVIDER_NOT_CONFIGURED",
                "error": "External AI provider is not configured. GEMINI_API_KEY is unconfigured or invalid.",
                "likely_root_cause": "External AI provider is not configured.",
                "recommended_remediation": "Configure a valid GEMINI_API_KEY in platform settings.",
                "confidence_score": 0.0,
                "reasoning_summary": "Analysis stopped: Gemini API key missing.",
                "important_assumptions": [],
                "provider": "gemini"
            }

        prompt = (
            f"You are a Senior Site Reliability Engineer analyzing a production incident.\n"
            f"Target URL: {url}\n"
            f"Error Data: {json.dumps(normalized_error)}\n"
            f"Evidence: {json.dumps(evidence)}\n\n"
            f"Respond ONLY in valid JSON format with keys:\n"
            f"- likely_root_cause (string)\n"
            f"- recommended_remediation (string)\n"
            f"- confidence_score (float 0-100)\n"
            f"- reasoning_summary (string)\n"
            f"- important_assumptions (array of strings)\n"
        )

        endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent?key={self.api_key}"
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"response_mime_type": "application/json"}
        }

        try:
            with httpx.Client(timeout=15.0) as client:
                res = client.post(endpoint, json=payload)
                if res.status_code == 200:
                    data = res.json()
                    raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
                    parsed = self._validate_structured_output(raw_text)
                    if parsed:
                        parsed["provider"] = "gemini"
                        parsed["status"] = "success"
                        return parsed

                    # Correction retry 1
                    print("[Gemini Provider] Structured JSON parsing failed. Retrying correction...")
                    correction_payload = {
                        "contents": [{"parts": [{"text": f"Fix invalid JSON output to match schema. Return ONLY valid JSON:\n{raw_text}"}]}],
                        "generationConfig": {"response_mime_type": "application/json"}
                    }
                    corr_res = client.post(endpoint, json=correction_payload)
                    if corr_res.status_code == 200:
                        corr_data = corr_res.json()
                        corr_raw = corr_data["candidates"][0]["content"]["parts"][0]["text"]
                        corr_parsed = self._validate_structured_output(corr_raw)
                        if corr_parsed:
                            corr_parsed["provider"] = "gemini"
                            corr_parsed["status"] = "success"
                            return corr_parsed

                    return {
                        "status": "AI_ANALYSIS_FAILED",
                        "error": "Structured Gemini AI output validation failed after retry.",
                        "likely_root_cause": "Gemini AI output schema validation failed.",
                        "recommended_remediation": "Review error log manually.",
                        "confidence_score": 0.0,
                        "provider": "gemini"
                    }
                else:
                    return {
                        "status": "AI_AUTHENTICATION_FAILED" if res.status_code in (401, 403) else "AI_PROVIDER_UNAVAILABLE",
                        "error": f"Gemini API error (HTTP {res.status_code}): {res.text[:150]}",
                        "likely_root_cause": f"Gemini API error: HTTP {res.status_code}",
                        "recommended_remediation": "Verify GEMINI_API_KEY credentials.",
                        "confidence_score": 0.0,
                        "provider": "gemini"
                    }
        except Exception as err:
            return {
                "status": "AI_PROVIDER_UNAVAILABLE",
                "error": f"Gemini API network exception: {str(err)}",
                "likely_root_cause": "External Gemini AI network call failed.",
                "recommended_remediation": "Inspect network connectivity to Gemini.",
                "confidence_score": 0.0,
                "provider": "gemini"
            }

    def _validate_structured_output(self, content: str) -> Dict[str, Any] | None:
        try:
            data = json.loads(content)
            if not isinstance(data, dict):
                return None
            if "likely_root_cause" not in data or "recommended_remediation" not in data:
                return None
            return {
                "likely_root_cause": str(data.get("likely_root_cause", "")),
                "recommended_remediation": str(data.get("recommended_remediation", "")),
                "confidence_score": float(data.get("confidence_score", 75.0)),
                "reasoning_summary": str(data.get("reasoning_summary", "Analyzed using Gemini model.")),
                "important_assumptions": list(data.get("important_assumptions", [])),
            }
        except Exception:
            return None

    def _mock_fallback(self, normalized_error: Dict[str, Any], url: str) -> Dict[str, Any]:
        return {
            "likely_root_cause": f"Mock Gemini Analysis: Inferred cause for {normalized_error.get('error_type', 'error')}",
            "recommended_remediation": f"Inspect code handlers for {url}",
            "confidence_score": 80.0,
            "reasoning_summary": "Simulated mock Gemini response for unit testing.",
            "important_assumptions": ["Mock mode active"],
            "provider": "gemini_mock",
            "status": "success"
        }

    def generate_patch(self, prompt_system: str, prompt_user: str) -> str:
        """
        Calls Gemini to generate a structured JSON code patch.
        Returns raw LLM text response. Raises on unrecoverable API errors.
        """
        if not self.api_key or self.api_key.strip() == "" or self.api_key.startswith("mock_"):
            if self.execution_mode == "mock":
                return '{"operation":"replace","old_code":"// placeholder","new_code":"// fixed placeholder","reason":"Mock Gemini patch for testing"}'
            raise RuntimeError("GEMINI_NOT_CONFIGURED: GEMINI_API_KEY is missing or invalid.")

        endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent?key={self.api_key}"
        combined_prompt = f"{prompt_system}\n\n{prompt_user}"
        payload = {
            "contents": [{"parts": [{"text": combined_prompt}]}],
            "generationConfig": {
                "temperature": 0.1,
                "response_mime_type": "application/json",
            },
        }

        try:
            with httpx.Client(timeout=30.0) as client:
                res = client.post(endpoint, json=payload)
                if res.status_code == 200:
                    data = res.json()
                    return data["candidates"][0]["content"]["parts"][0]["text"]
                raise RuntimeError(f"GEMINI_HTTP_{res.status_code}: {res.text[:150]}")
        except httpx.TimeoutException:
            raise RuntimeError("GEMINI_TIMEOUT: Request timed out after 30s.")


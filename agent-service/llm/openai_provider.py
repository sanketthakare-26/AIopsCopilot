import os
import json
import httpx
from typing import Dict, Any
from .base import BaseLLMProvider
from config import config

class OpenAIProvider(BaseLLMProvider):
    def __init__(self):
        self.api_key = config.OPENAI_API_KEY or os.getenv("OPENAI_API_KEY", "")
        self.model = config.OPENAI_MODEL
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
                "error": "External AI provider is not configured. OPENAI_API_KEY is unconfigured or invalid.",
                "likely_root_cause": "External AI provider is not configured.",
                "recommended_remediation": "Configure a valid OPENAI_API_KEY in platform settings.",
                "confidence_score": 0.0,
                "reasoning_summary": "Analysis stopped: OpenAI API key missing.",
                "important_assumptions": [],
                "provider": "openai"
            }

        prompt = (
            f"You are a Senior Site Reliability Engineer analyzing a production web incident.\n"
            f"Target URL: {url}\n"
            f"Normalized Error Data: {json.dumps(normalized_error)}\n"
            f"Page Telemetry: {json.dumps(page_info)}\n"
            f"Evidence Stack: {json.dumps(evidence)}\n\n"
            f"Output MUST be valid JSON with keys:\n"
            f"- likely_root_cause (string)\n"
            f"- recommended_remediation (string)\n"
            f"- confidence_score (float between 0 and 100)\n"
            f"- reasoning_summary (string)\n"
            f"- important_assumptions (array of strings)\n"
        )

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json"
        }
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": "You are an SRE incident analysis engine that outputs JSON exclusively."},
                {"role": "user", "content": prompt}
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.2
        }

        # Attempt 1: Call OpenAI API
        try:
            with httpx.Client(timeout=15.0) as client:
                res = client.post("https://api.openai.com/v1/chat/completions", headers=headers, json=payload)
                if res.status_code == 200:
                    data = res.json()
                    raw_content = data["choices"][0]["message"]["content"]
                    parsed = self._validate_structured_output(raw_content)
                    if parsed:
                        parsed["provider"] = "openai"
                        parsed["status"] = "success"
                        return parsed

                    # Correction retry attempt 1
                    print("[OpenAI Provider] Structured JSON parsing failed. Retrying with correction request...")
                    correction_payload = {
                        "model": self.model,
                        "messages": [
                            {"role": "system", "content": "Fix invalid JSON output to match schema exactly."},
                            {"role": "user", "content": f"The previous response failed schema validation. Please fix and return ONLY JSON:\n{raw_content}"}
                        ],
                        "response_format": {"type": "json_object"},
                        "temperature": 0.1
                    }
                    corr_res = client.post("https://api.openai.com/v1/chat/completions", headers=headers, json=correction_payload)
                    if corr_res.status_code == 200:
                        corr_data = corr_res.json()
                        corr_parsed = self._validate_structured_output(corr_data["choices"][0]["message"]["content"])
                        if corr_parsed:
                            corr_parsed["provider"] = "openai"
                            corr_parsed["status"] = "success"
                            return corr_parsed

                    return {
                        "status": "AI_ANALYSIS_FAILED",
                        "error": "Structured AI output validation failed after correction retry.",
                        "likely_root_cause": "AI output validation failed.",
                        "recommended_remediation": "Review error log manually.",
                        "confidence_score": 0.0,
                        "provider": "openai"
                    }
                else:
                    return {
                        "status": "AI_AUTHENTICATION_FAILED" if res.status_code == 401 else "AI_PROVIDER_UNAVAILABLE",
                        "error": f"OpenAI API error (HTTP {res.status_code}): {res.text[:150]}",
                        "likely_root_cause": f"OpenAI API error: HTTP {res.status_code}",
                        "recommended_remediation": "Verify API key credentials and rate limits.",
                        "confidence_score": 0.0,
                        "provider": "openai"
                    }
        except Exception as err:
            return {
                "status": "AI_PROVIDER_UNAVAILABLE",
                "error": f"OpenAI API network exception: {str(err)}",
                "likely_root_cause": "External AI network call failed.",
                "recommended_remediation": "Inspect network connectivity to OpenAI.",
                "confidence_score": 0.0,
                "provider": "openai"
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
                "reasoning_summary": str(data.get("reasoning_summary", "Analyzed using OpenAI model.")),
                "important_assumptions": list(data.get("important_assumptions", [])),
            }
        except Exception:
            return None

    def _mock_fallback(self, normalized_error: Dict[str, Any], url: str) -> Dict[str, Any]:
        return {
            "likely_root_cause": f"Mock OpenAI Analysis: Inferred cause for {normalized_error.get('error_type', 'error')}",
            "recommended_remediation": f"Inspect code handlers for {url}",
            "confidence_score": 80.0,
            "reasoning_summary": "Simulated mock OpenAI response for unit testing.",
            "important_assumptions": ["Mock mode active"],
            "provider": "openai_mock",
            "status": "success"
        }

    def generate_patch(self, prompt_system: str, prompt_user: str) -> str:
        """
        Calls OpenAI to generate a structured JSON code patch.
        Returns raw LLM text response. Raises on unrecoverable API errors.
        """
        if not self.api_key or self.api_key.strip() == "" or self.api_key.startswith("mock_"):
            if self.execution_mode == "mock":
                # Return a safe mock patch JSON for testing
                return '{"operation":"replace","old_code":"// placeholder","new_code":"// fixed placeholder","reason":"Mock patch for testing"}'
            raise RuntimeError("OPENAI_NOT_CONFIGURED: OPENAI_API_KEY is missing or invalid.")

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json"
        }
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": prompt_system},
                {"role": "user",   "content": prompt_user},
            ],
            "temperature": 0.1,
            # Use json_object response format only if supported by model
        }

        try:
            with httpx.Client(timeout=30.0) as client:
                res = client.post("https://api.openai.com/v1/chat/completions", headers=headers, json=payload)
                if res.status_code == 200:
                    data = res.json()
                    return data["choices"][0]["message"]["content"]
                raise RuntimeError(f"OPENAI_HTTP_{res.status_code}: {res.text[:150]}")
        except httpx.TimeoutException:
            raise RuntimeError("OPENAI_TIMEOUT: Request timed out after 30s.")


import os
from dotenv import load_dotenv

load_dotenv()

class Config:
    # RAG Configuration
    RAG_SIMILARITY_THRESHOLD: float = float(os.getenv("RAG_SIMILARITY_THRESHOLD", "0.85"))
    CHROMA_DB_DIR: str = os.getenv("CHROMA_DB_DIR", os.path.join(os.path.dirname(__file__), "chroma_db"))
    CHROMA_COLLECTION_NAME: str = os.getenv("CHROMA_COLLECTION_NAME", "historical_incidents")

    # LLM Provider Configuration
    LLM_PROVIDER: str = os.getenv("LLM_PROVIDER", "mock").lower()  # 'openai' | 'gemini' | 'mock'
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    OPENAI_MODEL: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-1.5-flash")

    # Backend Bridge — used by Fix-Suggester to fetch real source files.
    # Must match INTERNAL_API_KEY env var in backend.
    BACKEND_SERVICE_URL: str = os.getenv("BACKEND_SERVICE_URL", "http://localhost:3000/api")
    INTERNAL_API_KEY: str = os.getenv("INTERNAL_API_KEY", "")

config = Config()


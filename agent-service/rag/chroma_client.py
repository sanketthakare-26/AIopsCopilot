import os
import chromadb
from chromadb.config import Settings
from typing import List, Dict, Any
from .embeddings import LightweightEmbeddingFunction
from .seed_data import SEED_INCIDENTS
from config import config

class IncidentVectorStore:
    """
    Persistent Chroma Vector Database client for historical incident retrieval.
    """
    def __init__(self):
        os.makedirs(config.CHROMA_DB_DIR, exist_ok=True)
        self.embedding_fn = LightweightEmbeddingFunction()

        self.client = chromadb.PersistentClient(
            path=config.CHROMA_DB_DIR,
            settings=Settings(anonymized_telemetry=False)
        )

        self.collection = self.client.get_or_create_collection(
            name=config.CHROMA_COLLECTION_NAME,
            embedding_function=self.embedding_fn,
            metadata={"hnsw:space": "cosine"}
        )

        self._ensure_seeded()

    def _ensure_seeded(self):
        """Seed initial 20 historical incident records if collection is empty."""
        count = self.collection.count()
        if count == 0:
            ids = [item["incident_id"] for item in SEED_INCIDENTS]
            documents = [
                f"{item['error_type']}: {item['error_description']} Root Cause: {item['root_cause']} Solution: {item['solution']}"
                for item in SEED_INCIDENTS
            ]
            metadatas = [
                {
                    "incident_id": item["incident_id"],
                    "error_type": item["error_type"],
                    "severity": item["severity"],
                    "root_cause": item["root_cause"],
                    "solution": item["solution"],
                    "verification": item["verification"],
                    "affected_file": item.get("affected_file", ""),
                    "date": item["date"],
                    "source": item["source"],
                    "is_trusted": item["is_trusted"],
                }
                for item in SEED_INCIDENTS
            ]
            self.collection.add(ids=ids, documents=documents, metadatas=metadatas)

    def search_similar_incidents(self, query_text: str, top_k: int = 3) -> List[Dict[str, Any]]:
        """
        Query Chroma vector DB for top_k most similar historical incidents.
        Returns list of incident records with computed similarity scores.
        """
        if not query_text or not query_text.trim() if hasattr(query_text, 'trim') else not query_text.strip():
            return []

        results = self.collection.query(
            query_texts=[query_text],
            n_results=min(top_k, max(1, self.collection.count()))
        )

        incidents: List[Dict[str, Any]] = []
        if results and results.get("ids") and len(results["ids"]) > 0:
            matched_ids = results["ids"][0]
            matched_metadatas = results["metadatas"][0] if results.get("metadatas") else []
            matched_distances = results["distances"][0] if results.get("distances") else []
            matched_docs = results["documents"][0] if results.get("documents") else []

            for idx in range(len(matched_ids)):
                dist = matched_distances[idx] if idx < len(matched_distances) else 0.5
                # For cosine space in Chroma, distance ranges 0..2. Convert to similarity 0.0..1.0
                similarity = max(0.0, min(1.0, 1.0 - (dist / 2.0)))
                
                meta = matched_metadatas[idx] if idx < len(matched_metadatas) else {}
                doc = matched_docs[idx] if idx < len(matched_docs) else ""

                incidents.append({
                    "incident_id": matched_ids[idx],
                    "error_type": meta.get("error_type", "unknown"),
                    "severity": meta.get("severity", "medium"),
                    "error_description": doc,
                    "root_cause": meta.get("root_cause", ""),
                    "previous_solution": meta.get("solution", ""),
                    "verification": meta.get("verification", ""),
                    "affected_file": meta.get("affected_file", ""),
                    "similarity": round(similarity, 4),
                    "is_trusted": meta.get("is_trusted", True),
                })

        # Sort by highest similarity
        incidents.sort(key=lambda x: x["similarity"], reverse=True)
        return incidents[:top_k]

    def save_verified_incident(
        self,
        incident_id: str,
        error_type: str,
        error_signature: str,
        error_description: str,
        root_cause: str,
        solution: str,
        verification: str
    ) -> bool:
        """
        Embeds and stores a verified resolved incident into Chroma Vector DB as trusted historical memory.
        """
        doc_id = f"verified-{incident_id}"
        doc_text = f"{error_type}: {error_description} Root Cause: {root_cause} Solution: {solution}"
        metadata = {
            "incident_id": incident_id,
            "error_type": error_type,
            "severity": "medium",
            "root_cause": root_cause,
            "solution": solution,
            "verification": verification,
            "date": "2026-08-27T18:00:00Z",
            "source": "verified_live_remediation",
            "is_trusted": True,
        }

        try:
            self.collection.upsert(
                ids=[doc_id],
                documents=[doc_text],
                metadatas=[metadata]
            )
            return True
        except Exception as err:
            print(f"[Chroma RAG] Failed to save verified incident {incident_id}: {err}")
            return False

# Global singleton store
vector_store = IncidentVectorStore()

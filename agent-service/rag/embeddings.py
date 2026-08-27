import math
import re
from typing import List
import chromadb

class LightweightEmbeddingFunction(chromadb.EmbeddingFunction):
    """
    Production-safe, deterministic local embedding function for Chroma DB.
    Generates 384-dimensional normalized vector embeddings from text features.
    Does not require external API keys or heavy GPU model downloads.
    """
    def __init__(self, dim: int = 384):
        self.dim = dim

    def name(self) -> str:
        return "lightweight_embedding_function"

    def _embed_single(self, text: Any) -> List[float]:
        if isinstance(text, list):
            text = " ".join([str(item) for item in text])
        elif not isinstance(text, str):
            text = str(text)

        tokens = re.findall(r'\w+', text.lower())
        vec = [0.0] * self.dim
        if not tokens:
            return vec

        for idx, token in enumerate(tokens):
            for char in token:
                pos = (ord(char) * 31 + idx) % self.dim
                vec[pos] += 1.0

        # L2 Normalize
        norm = math.sqrt(sum(v * v for v in vec))
        if norm > 0:
            vec = [v / norm for v in vec]
        return vec

    def __call__(self, input: Any) -> List[List[float]]:
        if isinstance(input, str):
            return [self._embed_single(input)]
        
        results = []
        for item in input:
            if isinstance(item, list):
                # Flatten sublist if nested
                for subitem in item:
                    results.append(self._embed_single(subitem))
            else:
                results.append(self._embed_single(item))
        return results

    def embed_query(self, input: str) -> List[List[float]]:
        return self.__call__([input])

    def embed_documents(self, input: List[str]) -> List[List[float]]:
        return self.__call__(input)

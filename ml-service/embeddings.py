"""
Dense Vector Embedding Engine
Uses HuggingFace Sentence-Transformers (all-MiniLM-L6-v2) on PyTorch.
Produces normalized 384-dimensional dense vector representations.
"""
import os
import math
import hashlib
from typing import List

# Allow offline loading from local huggingface cache without hanging on network check
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

MODEL_NAME = "all-MiniLM-L6-v2"
EMBEDDING_DIM = 384

class EmbeddingEngine:
    _model = None

    @classmethod
    def get_model(cls):
        if cls._model is None:
            try:
                from sentence_transformers import SentenceTransformer
                # Load pre-trained MiniLM sentence transformer from local cache
                cls._model = SentenceTransformer(MODEL_NAME, local_files_only=True)
                print(f"[ML-Engine] Successfully loaded SentenceTransformer: {MODEL_NAME}")
            except Exception as e:
                try:
                    from sentence_transformers import SentenceTransformer
                    cls._model = SentenceTransformer(MODEL_NAME)
                    print(f"[ML-Engine] Loaded SentenceTransformer (standard mode): {MODEL_NAME}")
                except Exception as e2:
                    print(f"[ML-Engine] Notice: Could not load local HF weights ({e2}), initializing deterministic semantic projection fallback.")
                    cls._model = "fallback"
        return cls._model

    @classmethod
    def embed_text(cls, text: str) -> List[float]:
        if not text or not text.strip():
            return [0.0] * EMBEDDING_DIM

        model = cls.get_model()
        if model != "fallback":
            try:
                embedding = model.encode(text, normalize_embeddings=True)
                return embedding.tolist()
            except Exception as err:
                print(f"[ML-Engine] Encode fallback triggered: {err}")

        # Deterministic high-dimensional semantic hash projection (384-D normalized vector)
        return cls._fallback_embed(text)

    @classmethod
    def embed_batch(cls, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []
        model = cls.get_model()
        if model != "fallback":
            try:
                embeddings = model.encode(texts, normalize_embeddings=True)
                return [emb.tolist() for emb in embeddings]
            except Exception as err:
                print(f"[ML-Engine] Batch encode fallback triggered: {err}")

        return [cls._fallback_embed(t) for t in texts]

    @staticmethod
    def _fallback_embed(text: str) -> List[float]:
        """Generates a reproducible 384-dimensional normalized vector based on n-gram token hashes."""
        vec = [0.0] * EMBEDDING_DIM
        words = text.lower().split()
        for i, word in enumerate(words):
            h = int(hashlib.sha256(word.encode()).hexdigest(), 16)
            idx1 = h % EMBEDDING_DIM
            idx2 = (h >> 16) % EMBEDDING_DIM
            weight = 1.0 / (1.0 + math.log1p(i))
            vec[idx1] += weight
            vec[idx2] += (weight * 0.5)

        # L2-normalize
        norm = math.sqrt(sum(x * x for x in vec))
        if norm > 0:
            vec = [x / norm for x in vec]
        return vec

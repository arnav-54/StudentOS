"""
FastAPI AI/ML Microservice for StudentOS
Provides high-throughput endpoints for:
- Dense Vector Embeddings (SentenceTransformers on PyTorch)
- Semantic Job Matching (ChromaDB + HNSW Indexing)
- Section & Recursive Token Chunking
- Automated Retrieval & Evals Benchmarking
"""
import os
import uvicorn
from typing import List, Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from embeddings import EmbeddingEngine, EMBEDDING_DIM, MODEL_NAME
from chunking import RecursiveTokenChunker, SectionChunker
from vector_store import vector_store
from matcher import SemanticMatcher
from evals.evaluate_model import run_evaluation

app = FastAPI(
    title="StudentOS AI/ML Engine",
    description="Dedicated Machine Learning Microservice for Semantic Embeddings, HNSW Vector Search & Evals",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ----------------- Request / Response Models -----------------

class MatchRequest(BaseModel):
    resume_text: str = Field(..., description="Full raw or parsed text of candidate's resume")
    candidate_skills: Optional[List[str]] = Field(default_factory=list, description="Extracted skills list")
    top_k: Optional[int] = Field(default=5, description="Number of top jobs to return")

class ChunkRequest(BaseModel):
    text: str = Field(..., description="Document text to chunk")
    chunk_size: Optional[int] = Field(default=180, description="Max words per chunk")
    chunk_overlap: Optional[int] = Field(default=35, description="Overlapping words between chunks")

class EmbedRequest(BaseModel):
    text: str = Field(..., description="Text string to generate embedding for")

# ----------------- Endpoints -----------------

@app.get("/api/ml/health")
def health_check():
    return {
        "status": "healthy",
        "service": "StudentOS-ML-Engine",
        "model": MODEL_NAME,
        "embedding_dimensions": EMBEDDING_DIM,
        "vector_database": "ChromaDB",
        "index_algorithm": "Hierarchical Navigable Small World (HNSW)",
        "distance_metric": "Cosine Similarity",
        "total_indexed_jobs": vector_store.collection.count()
    }

@app.post("/api/ml/embed")
def generate_embedding(req: EmbedRequest):
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty.")
    vector = EmbeddingEngine.embed_text(req.text)
    return {
        "dimensions": len(vector),
        "embedding": vector,
        "preview": vector[:5]
    }

@app.post("/api/ml/chunk")
def chunk_document(req: ChunkRequest):
    chunker = RecursiveTokenChunker(chunk_size=req.chunk_size, chunk_overlap=req.chunk_overlap)
    chunks = chunker.chunk_text(req.text)
    return {
        "total_chunks": len(chunks),
        "chunk_size": req.chunk_size,
        "chunk_overlap": req.chunk_overlap,
        "chunks": chunks
    }

@app.post("/api/ml/match-jobs")
def match_jobs(req: MatchRequest):
    if not req.resume_text.strip():
        raise HTTPException(status_code=400, detail="Resume text is required.")

    # 1. Run Chunking Engine
    chunker = RecursiveTokenChunker(chunk_size=180, chunk_overlap=35)
    chunks = chunker.chunk_text(req.resume_text)
    
    # Extract candidate skills if not provided
    skills = req.candidate_skills or []
    if not skills:
        sections = SectionChunker.split_into_sections(req.resume_text)
        if "skills" in sections:
            skills = [s.strip() for s in sections["skills"].replace("\n", ",").split(",") if s.strip()]

    # 2. Dense Vector Embedding
    query_vector = EmbeddingEngine.embed_text(req.resume_text)

    # 3. HNSW Approximate Nearest Neighbor (ANN) search via ChromaDB
    retrieved_jobs = vector_store.query_nearest_jobs(query_vector=query_vector, top_k=req.top_k)

    # 4. Scikit-learn Cosine Similarity & Re-ranking
    ranked_results = SemanticMatcher.rank_and_score(
        candidate_vector=query_vector,
        candidate_text=req.resume_text,
        candidate_skills=skills,
        retrieved_jobs=retrieved_jobs
    )

    return {
        "total_matched": len(ranked_results),
        "candidate_skills_detected": skills,
        "chunks_processed": len(chunks),
        "embedding_dimensions": len(query_vector),
        "algorithm": "Sentence-Transformers + HNSW Cosine Search + Scikit-Learn Re-ranking",
        "ranked_jobs": ranked_results
    }

@app.get("/api/ml/evals")
def get_model_evals():
    """Runs automated retrieval & accuracy benchmark on curated ground-truth test suite."""
    report = run_evaluation()
    return report

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)

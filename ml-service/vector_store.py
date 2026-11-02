"""
Vector Database & Indexing Layer using ChromaDB
Configured with HNSW (Hierarchical Navigable Small World) graph indexing for Approximate Nearest Neighbor (ANN) search.
Metric: Cosine Distance
"""
import os
import chromadb
from typing import List, Dict, Any
from embeddings import EmbeddingEngine

PERSIST_DIR = os.path.join(os.path.dirname(__file__), "chroma_data")

DEFAULT_JOBS = [
    {
        "id": "job-swe-frontend",
        "title": "Frontend Software Engineer (React / TypeScript)",
        "company": "Vercel / Supabase Ecosystem",
        "location": "Remote",
        "experience": "Entry / Mid Level",
        "required_skills": ["React", "JavaScript", "TypeScript", "TailwindCSS", "REST APIs", "State Management"],
        "description": "Looking for a Frontend Engineer passionate about building scalable, high-performance web applications using React, modern JavaScript/TypeScript, component design systems, and fast client-side state management."
    },
    {
        "id": "job-swe-fullstack",
        "title": "Full-Stack Node.js Developer",
        "company": "FastAPI / Node Labs",
        "location": "Bengaluru / Hybrid",
        "experience": "Fresher / 1-2 Years",
        "required_skills": ["Node.js", "Express", "MongoDB", "Prisma", "JWT", "REST APIs", "React"],
        "description": "Join our product engineering squad building high-throughput REST APIs and microservices. Experience with Node.js, Express, MongoDB, Prisma ORM, authentication flows, and real-time WebSockets is highly desired."
    },
    {
        "id": "job-aiml-engineer",
        "title": "Applied AI / LLM Engineer Intern",
        "company": "WhisperFlow / Anthropic Partner",
        "location": "Remote",
        "experience": "Internship / New Grad",
        "required_skills": ["Python", "PyTorch", "NLP", "HuggingFace", "Vector Databases", "Embeddings", "FastAPI"],
        "description": "Seeking an Applied Machine Learning / LLM Engineer with hands-on knowledge of Transformer embeddings, vector databases (ChromaDB / FAISS), HNSW similarity retrieval, prompt evaluation, and Python microservices."
    },
    {
        "id": "job-backend-platform",
        "title": "Backend Systems & Realtime Engineer",
        "company": "Fintech ScaleUp",
        "location": "Mumbai / Remote",
        "experience": "Entry Level",
        "required_skills": ["Node.js", "Socket.IO", "Redis", "PostgreSQL", "Docker", "Microservices"],
        "description": "Develop low-latency distributed event streaming and real-time synchronization services using Socket.IO, Node.js, WebSockets, background job queues, and robust session management."
    },
    {
        "id": "job-data-analyst",
        "title": "Data Analyst & Business Intelligence",
        "company": "Growth Analytics Inc.",
        "location": "Pune / Remote",
        "experience": "0-1 Years",
        "required_skills": ["Python", "SQL", "Tableau", "Pandas", "Statistics", "Data Visualization"],
        "description": "Transform complex business datasets into actionable operational metrics. Strong proficiency in SQL queries, Python data wrangling (Pandas, NumPy), hypothesis testing, and dashboard reporting."
    }
]

class VectorStore:
    def __init__(self):
        # Initialize persistent Chroma client with HNSW indexing
        os.makedirs(PERSIST_DIR, exist_ok=True)
        self.client = chromadb.PersistentClient(path=PERSIST_DIR)
        
        # HNSW index parameters: M (connections per node), construction_ef (search quality during build)
        self.collection = self.client.get_or_create_collection(
            name="job_postings",
            metadata={
                "hnsw:space": "cosine",
                "hnsw:construction_ef": 128,
                "hnsw:M": 16,
                "hnsw:search_ef": 64
            }
        )
        self._seed_default_jobs_if_empty()

    def _seed_default_jobs_if_empty(self):
        count = self.collection.count()
        if count == 0:
            print("[VectorStore] Seeding default career listings into HNSW index...")
            ids = [job["id"] for job in DEFAULT_JOBS]
            documents = [f"{job['title']}. {job['description']} Skills: {', '.join(job['required_skills'])}" for job in DEFAULT_JOBS]
            metadatas = [
                {
                    "title": job["title"],
                    "company": job["company"],
                    "location": job["location"],
                    "skills": ", ".join(job["required_skills"]),
                    "experience": job["experience"]
                }
                for job in DEFAULT_JOBS
            ]
            embeddings = EmbeddingEngine.embed_batch(documents)
            self.collection.add(
                ids=ids,
                documents=documents,
                metadatas=metadatas,
                embeddings=embeddings
            )
            print(f"[VectorStore] Indexed {len(ids)} job postings with 384-D HNSW cosine embeddings.")

    def query_nearest_jobs(self, query_vector: List[float], top_k: int = 5) -> List[Dict[str, Any]]:
        """Performs Approximate Nearest Neighbor (ANN) search on HNSW graph."""
        results = self.collection.query(
            query_embeddings=[query_vector],
            n_results=min(top_k, max(1, self.collection.count())),
            include=["documents", "metadatas", "distances", "embeddings"]
        )
        
        output = []
        if not results or not results.get("ids") or len(results["ids"]) == 0:
            return output

        ids = results["ids"][0]
        distances = results.get("distances", [[]])[0]
        metadatas = results.get("metadatas", [[]])[0]
        documents = results.get("documents", [[]])[0]
        embeddings = results.get("embeddings", [[]])[0] if results.get("embeddings") else [[] for _ in ids]

        for i in range(len(ids)):
            cosine_dist = distances[i] if i < len(distances) else 0.5
            # Cosine similarity = 1 - cosine_distance
            cosine_sim = max(0.0, min(1.0, 1.0 - cosine_dist))
            meta = metadatas[i] if i < len(metadatas) else {}
            
            output.append({
                "job_id": ids[i],
                "title": meta.get("title", "Software Engineer"),
                "company": meta.get("company", "Tech Co"),
                "location": meta.get("location", "Remote"),
                "experience": meta.get("experience", "Entry"),
                "required_skills": [s.strip() for s in meta.get("skills", "").split(",") if s.strip()],
                "description": documents[i] if i < len(documents) else "",
                "ann_cosine_distance": round(cosine_dist, 4),
                "ann_similarity_score": round(cosine_sim, 4),
                "vector": embeddings[i] if len(embeddings[i]) > 0 else None
            })

        return output

# Singleton instance
vector_store = VectorStore()

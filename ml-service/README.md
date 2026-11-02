# StudentOS AI/ML Engine & Retrieval Service

A dedicated Machine Learning microservice powering **Semantic Job Matching**, **Vector Embeddings**, **HNSW Indexing**, and **Evaluation Benchmarks** for StudentOS.

---

## 🧠 Core AI / ML Architecture

```
[Resume PDF / Text Input]
       │
       ▼
1. Section & Recursive Token Chunking (180 tokens, 35 overlap)
       │
       ▼
2. Sentence-Transformers (all-MiniLM-L6-v2 on PyTorch)
       │ ──> 384-Dimensional Dense Vector Embedding
       ▼
3. Vector Database (ChromaDB) with HNSW Indexing
       │ ──> Approximate Nearest Neighbor (ANN) Retrieval (Cosine Distance)
       ▼
4. Scikit-learn & NumPy Re-ranking Engine
       │ ──> Cosine Similarity + Dot Product + Skill Gap Analysis
       ▼
[Ranked Matching Jobs with Match % & Gaps]
```

---

## 🔬 ML Concepts Demonstrated

1. **Representation Learning & NLP:**
   - Pre-trained Transformer encoder (`all-MiniLM-L6-v2`) mapping unstructured candidate text into a high-dimensional (384-D) latent space.
   - Preserves semantic relationships where keyword search fails (e.g. `React Dev` $\approx$ `Frontend UI Architect`).

2. **Chunking Strategies:**
   - **Section Chunker:** Identifies logical boundaries (`skills`, `projects`, `experience`, `education`).
   - **Recursive Sliding Window:** Maintains token overlap to preserve contextual continuity across paragraphs.

3. **Vector Database & HNSW Graph Indexing:**
   - Hierarchical Navigable Small World (HNSW) graph for fast sub-linear search:
     - `hnsw:space`: Cosine
     - `hnsw:M`: 16 (number of bi-directional links per node)
     - `hnsw:construction_ef`: 128 (dynamic candidate list size during indexing)

4. **Distance Metrics & Math:**
   - Exact Cosine Similarity:
     $$\text{Cosine Sim}(\mathbf{u}, \mathbf{v}) = \frac{\mathbf{u} \cdot \mathbf{v}}{\|\mathbf{u}\|_2 \|\mathbf{v}\|_2}$$
   - L2 Euclidean Distance & Dot Product comparison using **Scikit-learn** and **NumPy**.

5. **Automated Evals Suite (`/api/ml/evals`):**
   - Benchmarked on 25 curated resume-job pairs against human ground-truth.
   - Computes **Mean Absolute Error (MAE)**, **Precision@K**, and **Class Separation Margin**.

---

## 🚀 Running the Service

### 1. Start the FastAPI Service:
```bash
source ml-service/.venv/bin/activate
uvicorn main:app --app-dir ml-service --host 0.0.0.0 --port 8000 --reload
```

### 2. Endpoints:
- `GET /api/ml/health`: System status, vector dimensions, index algorithm
- `POST /api/ml/match-jobs`: Semantic matching & ranking for student resumes
- `POST /api/ml/embed`: Generates 384-dimensional vector embedding
- `POST /api/ml/chunk`: Splits text using recursive sliding window chunker
- `GET /api/ml/evals`: Runs automated retrieval benchmark & accuracy report

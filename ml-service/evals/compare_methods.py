"""
Evaluation & Comparison Script (Read-only on live code)
Compares 3 scoring/ranking methods on benchmark_data.json & DEFAULT_JOBS:
  1. Skill Overlap only (SemanticMatcher.analyze_skill_gap coverage ratio)
  2. Sentence-BERT Cosine Similarity only (all-MiniLM-L6-v2)
  3. Live Hybrid Formula (0.70 * cosine_similarity + 0.30 * skill_coverage_ratio)

Verifies that the real SentenceTransformer model is loaded (never fallback).
"""
import os
import sys
import json
import numpy as np
from scipy.stats import spearmanr
from sklearn.metrics import roc_auc_score, mean_absolute_error

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from embeddings import EmbeddingEngine, MODEL_NAME
from matcher import SemanticMatcher
from vector_store import DEFAULT_JOBS

BENCHMARK_FILE = os.path.join(os.path.dirname(__file__), "benchmark_data.json")


def verify_real_model():
    """Confirm SentenceTransformer weights loaded and NOT the hash fallback."""
    model = EmbeddingEngine.get_model()
    if model == "fallback":
        raise RuntimeError("ERROR: EmbeddingEngine fell back to hash projection instead of SentenceTransformer!")
    print(f"[Verified] Model loaded: {type(model).__name__} ('{MODEL_NAME}')")
    print(f"[Verified] Embedding dim: {model.get_sentence_embedding_dimension()}\n")


def match_job_skills(target_job_text: str):
    """Map a benchmark target_job string to DEFAULT_JOBS required_skills."""
    t_lower = target_job_text.lower()
    if "frontend" in t_lower:
        return DEFAULT_JOBS[0]["required_skills"], DEFAULT_JOBS[0]["id"]
    if "full-stack node.js" in t_lower:
        return DEFAULT_JOBS[1]["required_skills"], DEFAULT_JOBS[1]["id"]
    if "applied ai" in t_lower:
        return DEFAULT_JOBS[2]["required_skills"], DEFAULT_JOBS[2]["id"]
    if "backend systems" in t_lower:
        return DEFAULT_JOBS[3]["required_skills"], DEFAULT_JOBS[3]["id"]
    if "data analyst" in t_lower:
        return DEFAULT_JOBS[4]["required_skills"], DEFAULT_JOBS[4]["id"]
    raise ValueError(f"Unknown target_job in benchmark: {target_job_text}")


def score_pair(resume_text: str, job_text: str, required_skills: list):
    """Compute all 3 scores for a (resume, job) pair."""
    cand_vec = EmbeddingEngine.embed_text(resume_text)
    job_vec = EmbeddingEngine.embed_text(job_text)
    cos_sim = SemanticMatcher.calculate_metrics(cand_vec, job_vec)["cosine_similarity"]

    # Extract skills via text match (benchmark_data.json has no separate skills array)
    gap = SemanticMatcher.analyze_skill_gap(
        candidate_text=resume_text,
        candidate_skills=[],
        required_skills=required_skills,
    )
    skill_cov = gap["skill_coverage_ratio"]
    hybrid = (0.70 * cos_sim) + (0.30 * skill_cov)
    return skill_cov, cos_sim, hybrid


def evaluate():
    verify_real_model()

    with open(BENCHMARK_FILE, "r") as f:
        data = json.load(f)

    # 1. Pairwise Evaluation on all 25 pairs
    gt_rel = []
    gt_score = []
    scores_skill = []
    scores_cos = []
    scores_hybrid = []

    for item in data:
        req_skills, _ = match_job_skills(item["target_job"])
        s_skill, s_cos, s_hybrid = score_pair(item["resume_summary"], item["target_job"], req_skills)
        gt_rel.append(item["ground_truth_relevant"])
        gt_score.append(item["ground_truth_score"])
        scores_skill.append(s_skill)
        scores_cos.append(s_cos)
        scores_hybrid.append(s_hybrid)

    print("=== 1. PAIRWISE METRICS (25 pairs: 15 relevant, 10 irrelevant) ===")
    for name, preds in [
        ("Skill Overlap Only      ", scores_skill),
        ("Sentence-BERT Cosine    ", scores_cos),
        ("Live Hybrid (0.70/0.30) ", scores_hybrid),
    ]:
        auc = roc_auc_score(gt_rel, preds)
        rho, _ = spearmanr(gt_score, preds)
        mae = mean_absolute_error(gt_score, preds)
        print(f"{name} | ROC-AUC: {auc:.4f} | Spearman rho: {rho:.4f} | MAE: {mae:.4f}")

    # 2. Retrieval Ranking Evaluation (MRR, Recall@1, Recall@3) across the 5 DEFAULT_JOBS
    # Evaluated on the 15 relevant queries where the true target job is one of DEFAULT_JOBS
    relevant_items = [item for item in data if item["ground_truth_relevant"] == 1]

    print(f"\n=== 2. RANKING METRICS OVER 5 DEFAULT_JOBS ({len(relevant_items)} relevant queries) ===")
    for method_idx, name in [
        (0, "Skill Overlap Only      "),
        (1, "Sentence-BERT Cosine    "),
        (2, "Live Hybrid (0.70/0.30) "),
    ]:
        rr_list = []
        r_at_1 = 0
        r_at_3 = 0

        for item in relevant_items:
            _, true_job_id = match_job_skills(item["target_job"])
            ranked = []
            for job in DEFAULT_JOBS:
                job_doc = f"{job['title']}. {job['description']} Skills: {', '.join(job['required_skills'])}"
                vals = score_pair(item["resume_summary"], job_doc, job["required_skills"])
                ranked.append((job["id"], vals[method_idx]))

            ranked.sort(key=lambda x: x[1], reverse=True)
            ranked_ids = [r[0] for r in ranked]
            rank = ranked_ids.index(true_job_id) + 1
            rr_list.append(1.0 / rank)
            if rank == 1:
                r_at_1 += 1
            if rank <= 3:
                r_at_3 += 1

        mrr = float(np.mean(rr_list))
        recall_1 = r_at_1 / len(relevant_items)
        recall_3 = r_at_3 / len(relevant_items)
        print(f"{name} | MRR: {mrr:.4f} | Recall@1: {recall_1:.4f} ({r_at_1}/{len(relevant_items)}) | Recall@3: {recall_3:.4f} ({r_at_3}/{len(relevant_items)})")


if __name__ == "__main__":
    evaluate()

"""
Semantic Matching & Re-ranking Module
Calculates exact Cosine Similarity and Dot Product using Scikit-Learn and NumPy.
Performs Skill Extraction and Gap Analysis between Candidate Profile and Target Jobs.
"""
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity
from typing import List, Dict, Any
from graph_rag import skill_graph

class SemanticMatcher:
    @staticmethod
    def calculate_metrics(candidate_vector: List[float], job_vector: List[float]) -> Dict[str, float]:
        v_cand = np.array(candidate_vector).reshape(1, -1)
        v_job = np.array(job_vector).reshape(1, -1)
        
        # Scikit-learn Cosine Similarity: (A . B) / (||A|| * ||B||)
        cos_sim = float(cosine_similarity(v_cand, v_job)[0][0])
        # Direct Dot Product
        dot_prod = float(np.dot(v_cand[0], v_job[0]))
        # Euclidean L2 distance: ||A - B||
        l2_dist = float(np.linalg.norm(v_cand[0] - v_job[0]))

        return {
            "cosine_similarity": round(max(0.0, min(1.0, cos_sim)), 4),
            "dot_product": round(dot_prod, 4),
            "l2_distance": round(l2_dist, 4)
        }

    @staticmethod
    def analyze_skill_gap(candidate_text: str, candidate_skills: List[str], required_skills: List[str]) -> Dict[str, Any]:
        cand_text_lower = candidate_text.lower()
        cand_skills_set = {s.strip().lower() for s in candidate_skills}

        matched = []
        missing = []

        for req in required_skills:
            req_lower = req.strip().lower()
            if req_lower in cand_skills_set or req_lower in cand_text_lower:
                matched.append(req)
            else:
                missing.append(req)

        skill_coverage = len(matched) / max(1, len(required_skills))

        return {
            "matched_skills": matched,
            "missing_skills": missing,
            "skill_coverage_ratio": round(skill_coverage, 2)
        }

    @classmethod
    def rank_and_score(
        cls,
        candidate_vector: List[float],
        candidate_text: str,
        candidate_skills: List[str],
        retrieved_jobs: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        scored_jobs = []

        for job in retrieved_jobs:
            job_vec = job.get("vector")
            metrics = (
                cls.calculate_metrics(candidate_vector, job_vec)
                if job_vec is not None and len(job_vec) > 0
                else {
                    "cosine_similarity": job.get("ann_similarity_score", 0.75),
                    "dot_product": job.get("ann_similarity_score", 0.75),
                    "l2_distance": 0.5
                }
            )

            skill_analysis = cls.analyze_skill_gap(
                candidate_text=candidate_text,
                candidate_skills=candidate_skills,
                required_skills=job.get("required_skills", [])
            )

            graph_info = skill_graph.evaluate_job_graph(
                candidate_text=candidate_text,
                candidate_skills=candidate_skills,
                job_id=job["job_id"],
                required_skills=job.get("required_skills", [])
            )

            # Blended Score: 55% Semantic Cosine + 25% GraphRAG Proximity + 20% Exact Skill Coverage
            raw_match = (
                (metrics["cosine_similarity"] * 0.55)
                + (graph_info["graph_score"] * 0.25)
                + (skill_analysis["skill_coverage_ratio"] * 0.20)
            )
            match_percentage = int(round(raw_match * 100))

            scored_jobs.append({
                "job_id": job["job_id"],
                "title": job["title"],
                "company": job["company"],
                "location": job["location"],
                "experience": job["experience"],
                "description": job["description"],
                "match_percentage": min(99, max(30, match_percentage)),
                "cosine_similarity": metrics["cosine_similarity"],
                "dot_product": metrics["dot_product"],
                "l2_distance": metrics["l2_distance"],
                "graph_score": graph_info["graph_score"],
                "inferred_related_skills": graph_info["inferred_related_skills"],
                "reasoning_paths": graph_info["reasoning_paths"],
                "learning_paths": graph_info["learning_paths"],
                "matched_skills": skill_analysis["matched_skills"],
                "missing_skills": skill_analysis["missing_skills"],
                "skill_coverage": f"{len(skill_analysis['matched_skills'])}/{len(job.get('required_skills', []))}"
            })

        # Rank descending by match percentage
        scored_jobs.sort(key=lambda x: x["match_percentage"], reverse=True)
        return scored_jobs

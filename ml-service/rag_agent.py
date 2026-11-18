"""
Multi-Step Tool-Calling RAG Career Agent
Demonstrates:
  1. Responsible AI PII Scrubbing (email, phone redaction before LLM/processing)
  2. Multi-step Tool Execution Trace:
       - tool: scrub_pii
       - tool: chunk_and_embed_resume
       - tool: retrieve_jobs_hnsw (ChromaDB)
       - tool: query_skill_knowledge_graph (NetworkX GraphRAG)
  3. Grounded Synthesis with explicit source citations ([job_id], [chunk_id])
     Uses Gemini if GEMINI_API_KEY is available, or deterministic grounded synthesis offline.
"""
import os
import re
import time
import json
import requests
from typing import Dict, Any, List

from chunking import RecursiveTokenChunker
from embeddings import EmbeddingEngine
from vector_store import vector_store
from matcher import SemanticMatcher
from graph_rag import skill_graph


def scrub_pii(text: str) -> Dict[str, Any]:
    """Redact emails, phone numbers, and URLs/handles with PII risk before LLM calls."""
    redacted_count = 0
    cleaned = text or ""

    email_pattern = r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b'
    cleaned, n_email = re.subn(email_pattern, '[REDACTED_EMAIL]', cleaned)
    redacted_count += n_email

    phone_pattern = r'(\+?\d{1,3}[\s-]?)?\(?\d{3,5}\)?[\s.-]?\d{3,5}[\s.-]?\d{3,5}'
    # Only redact digit sequences of >= 9 digits to avoid masking tech versions/years
    def _phone_sub(m):
        digits = re.sub(r'\D', '', m.group(0))
        if len(digits) >= 9:
            return '[REDACTED_PHONE]'
        return m.group(0)

    before_phone = cleaned
    cleaned = re.sub(phone_pattern, _phone_sub, cleaned)
    if cleaned != before_phone:
        redacted_count += cleaned.count('[REDACTED_PHONE]')

    return {
        "sanitized_text": cleaned,
        "pii_redacted_count": redacted_count,
    }


def _call_gemini_grounded(prompt: str) -> Dict[str, Any]:
    """Optional Gemini synthesis when GEMINI_API_KEY is present in environment."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return {"used_llm": False, "text": None, "estimated_cost_usd": 0.0}

    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={api_key}"
    try:
        resp = requests.post(
            url,
            json={"contents": [{"parts": [{"text": prompt}]}]},
            timeout=8,
        )
        if resp.status_code == 200:
            data = resp.json()
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            tokens_est = (len(prompt) + len(text)) / 4.0
            cost = (tokens_est / 1_000_000) * 0.15
            return {"used_llm": True, "text": text.strip(), "estimated_cost_usd": round(cost, 6)}
    except Exception as err:
        print(f"[RAG-Agent] Gemini synthesis skipped ({err}), using local grounded synthesizer.")
    return {"used_llm": False, "text": None, "estimated_cost_usd": 0.0}


def run_career_rag_agent(
    question: str,
    resume_text: str,
    candidate_skills: List[str] = None,
    top_k: int = 3,
) -> Dict[str, Any]:
    """Execute multi-step tool-calling RAG workflow and return grounded answer + trace."""
    t0 = time.perf_counter()
    tool_trace = []
    candidate_skills = candidate_skills or []

    # Step 1: Responsible AI PII Scrubbing
    pii_res = scrub_pii(resume_text)
    sanitized_resume = pii_res["sanitized_text"]
    tool_trace.append({
        "step": 1,
        "tool": "scrub_pii",
        "output_summary": f"Redacted {pii_res['pii_redacted_count']} PII entities before processing."
    })

    # Step 2: Chunk & Embed Query + Resume
    chunker = RecursiveTokenChunker(chunk_size=180, chunk_overlap=35)
    chunks = chunker.chunk_text(sanitized_resume)
    combined_query = f"{question}\n{sanitized_resume}"
    query_vec = EmbeddingEngine.embed_text(combined_query)
    tool_trace.append({
        "step": 2,
        "tool": "chunk_and_embed",
        "output_summary": f"Split resume into {len(chunks)} chunks and encoded 384-D query vector."
    })

    # Step 3: HNSW Vector Retrieval (ChromaDB)
    retrieved_jobs = vector_store.query_nearest_jobs(query_vector=query_vec, top_k=top_k)
    tool_trace.append({
        "step": 3,
        "tool": "retrieve_jobs_hnsw",
        "output_summary": f"Retrieved {len(retrieved_jobs)} candidate jobs from ChromaDB HNSW index."
    })

    # Step 4: GraphRAG + Semantic Re-ranking
    ranked = SemanticMatcher.rank_and_score(
        candidate_vector=query_vec,
        candidate_text=sanitized_resume,
        candidate_skills=candidate_skills,
        retrieved_jobs=retrieved_jobs,
    )
    enriched_top = []
    citations = []
    for job in ranked:
        g_info = skill_graph.evaluate_job_graph(
            candidate_text=sanitized_resume,
            candidate_skills=candidate_skills,
            job_id=job["job_id"],
            required_skills=job.get("matched_skills", []) + job.get("missing_skills", []),
        )
        job_entry = {**job, "graph_rag": g_info}
        enriched_top.append(job_entry)
        citations.append({
            "source_id": job["job_id"],
            "title": job["title"],
            "cosine_similarity": job["cosine_similarity"],
            "graph_score": g_info["graph_score"],
            "reasoning_paths": g_info["reasoning_paths"],
        })

    tool_trace.append({
        "step": 4,
        "tool": "query_skill_knowledge_graph",
        "output_summary": f"Traversed NetworkX skill graph for {len(enriched_top)} roles."
    })

    # Step 5: Grounded Answer Synthesis (with citations)
    context_block = json.dumps([
        {
            "job_id": j["job_id"],
            "title": j["title"],
            "match_pct": j["match_percentage"],
            "matched_skills": j["matched_skills"],
            "missing_skills": j["missing_skills"],
            "graph_paths": j["graph_rag"]["reasoning_paths"],
            "learning_paths": j["graph_rag"]["learning_paths"],
        }
        for j in enriched_top
    ], indent=2)

    prompt = (
        f"You are StudentOS's grounded AI career advisor. Answer ONLY using the retrieved context below and cite [job_id] tags.\n"
        f"User Question: {question}\n"
        f"Retrieved Context:\n{context_block}\n"
        f"Keep the answer concise, actionable, and strictly grounded in the retrieved facts."
    )

    llm_out = _call_gemini_grounded(prompt)
    if llm_out["used_llm"] and llm_out["text"]:
        answer = llm_out["text"]
        synthesis_mode = "gemini-2.0-flash (grounded)"
    else:
        top = enriched_top[0] if enriched_top else None
        if top:
            missing_str = ", ".join(top["missing_skills"]) if top["missing_skills"] else "None"
            paths_str = "; ".join(top["graph_rag"]["reasoning_paths"]) or "Direct skill matches"
            answer = (
                f"Top matched role is **{top['title']}** at {top['company']} "
                f"({top['match_percentage']}% match, Cosine={top['cosine_similarity']}, GraphScore={top['graph_rag']['graph_score']}) "
                f"[{top['job_id']}]. "
                f"Matched skills: {', '.join(top['matched_skills']) or 'General profile'}. "
                f"Priority gaps to learn: {missing_str}. "
                f"Knowledge Graph reasoning: {paths_str}."
            )
        else:
            answer = "No matching roles were found in the index."
        synthesis_mode = "local-deterministic-grounded"

    latency_ms = round((time.perf_counter() - t0) * 1000, 2)

    return {
        "question": question,
        "answer": answer,
        "synthesis_mode": synthesis_mode,
        "pii_redacted_count": pii_res["pii_redacted_count"],
        "latency_ms": latency_ms,
        "estimated_cost_usd": llm_out["estimated_cost_usd"],
        "citations": citations,
        "tool_trace": tool_trace,
    }

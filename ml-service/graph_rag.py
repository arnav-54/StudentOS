"""
GraphRAG Engine using NetworkX
Models relationships across Skills, Frameworks, Concepts, and Target Job Roles.
Supports multi-hop graph traversal for:
  1. Direct & inferred skill proximity scoring (0-hop, 1-hop, 2-hop)
  2. Shortest learning paths from candidate skills to missing job requirements
"""
import networkx as nx
from typing import List, Dict, Any
from vector_store import DEFAULT_JOBS

# Curated domain knowledge edges: (source_skill, target_skill, relation, weight)
SKILL_RELATIONS = [
    ("javascript", "react", "ecosystem", 0.90),
    ("javascript", "typescript", "superset_of", 0.85),
    ("javascript", "node.js", "runtime", 0.90),
    ("react", "typescript", "commonly_paired", 0.80),
    ("react", "tailwindcss", "styling_stack", 0.80),
    ("react", "state management", "core_concept", 0.85),
    ("react", "next.js", "framework", 0.85),
    ("node.js", "express", "framework", 0.92),
    ("express", "rest apis", "implements", 0.90),
    ("express", "jwt", "auth_pattern", 0.85),
    ("node.js", "socket.io", "realtime_lib", 0.88),
    ("socket.io", "websockets", "protocol", 0.92),
    ("node.js", "microservices", "architecture", 0.80),
    ("mongodb", "prisma", "orm_support", 0.82),
    ("postgresql", "prisma", "orm_support", 0.88),
    ("sql", "postgresql", "dialect", 0.90),
    ("docker", "microservices", "deployment", 0.85),
    ("redis", "microservices", "caching", 0.82),
    ("python", "pytorch", "dl_framework", 0.90),
    ("python", "fastapi", "web_framework", 0.88),
    ("python", "pandas", "data_lib", 0.90),
    ("python", "sql", "analytics_stack", 0.80),
    ("pytorch", "huggingface", "model_hub", 0.88),
    ("huggingface", "nlp", "domain", 0.90),
    ("nlp", "embeddings", "representation", 0.90),
    ("embeddings", "vector databases", "indexed_in", 0.92),
    ("vector databases", "chromadb", "implementation", 0.90),
    ("pandas", "statistics", "analysis", 0.82),
    ("sql", "tableau", "bi_source", 0.82),
    ("tableau", "data visualization", "category", 0.90),
]


class SkillKnowledgeGraph:
    def __init__(self):
        self.graph = nx.Graph()
        self._build_graph()

    def _build_graph(self):
        # Add skill-to-skill semantic edges
        for src, dst, rel, weight in SKILL_RELATIONS:
            self.graph.add_node(src, node_type="skill")
            self.graph.add_node(dst, node_type="skill")
            # Store distance = 1 - weight for shortest-path traversal
            self.graph.add_edge(src, dst, relation=rel, weight=weight, distance=round(1.0 - weight, 3))

        # Add job nodes and REQUIRES edges
        for job in DEFAULT_JOBS:
            job_node = job["id"]
            self.graph.add_node(job_node, node_type="job", title=job["title"])
            for skill in job.get("required_skills", []):
                s_norm = skill.strip().lower()
                self.graph.add_node(s_norm, node_type="skill")
                self.graph.add_edge(job_node, s_norm, relation="requires", weight=1.0, distance=0.1)

    def extract_candidate_nodes(self, candidate_text: str, candidate_skills: List[str]) -> List[str]:
        text_lower = (candidate_text or "").lower()
        found = set()
        for s in candidate_skills:
            s_norm = s.strip().lower()
            if s_norm in self.graph:
                found.add(s_norm)
        for node, attrs in self.graph.nodes(data=True):
            if attrs.get("node_type") == "skill" and node in text_lower:
                found.add(node)
        return sorted(found)

    def evaluate_job_graph(
        self,
        candidate_text: str,
        candidate_skills: List[str],
        job_id: str,
        required_skills: List[str],
    ) -> Dict[str, Any]:
        """Compute GraphRAG proximity score, inferred 1-hop skills, and shortest learning paths."""
        cand_nodes = self.extract_candidate_nodes(candidate_text, candidate_skills)
        cand_set = set(cand_nodes)

        direct_hits = []
        inferred_hits = []
        reasoning_paths = []
        learning_paths = []

        total_score = 0.0
        for req in required_skills:
            req_norm = req.strip().lower()
            if req_norm in cand_set:
                direct_hits.append(req)
                total_score += 1.0
                continue

            # Check 1-hop or 2-hop neighbor in skill subgraph (excluding job nodes)
            best_hop_score = 0.0
            best_path = None

            if req_norm in self.graph:
                for c_node in cand_nodes:
                    if not self.graph.has_node(c_node):
                        continue
                    try:
                        # Traverse only through skill nodes
                        skill_subgraph = self.graph.subgraph(
                            [n for n, d in self.graph.nodes(data=True) if d.get("node_type") == "skill"]
                        )
                        if skill_subgraph.has_node(c_node) and skill_subgraph.has_node(req_norm):
                            path = nx.shortest_path(skill_subgraph, source=c_node, target=req_norm)
                            hops = len(path) - 1
                            if hops == 1:
                                edge_w = skill_subgraph[c_node][req_norm].get("weight", 0.7)
                                score = 0.60 * edge_w
                            elif hops == 2:
                                score = 0.30
                            else:
                                score = 0.0

                            if score > best_hop_score:
                                best_hop_score = score
                                best_path = path
                    except nx.NetworkXNoPath:
                        continue

            if best_path and best_hop_score > 0:
                total_score += best_hop_score
                if len(best_path) == 2:
                    inferred_hits.append(req)
                reasoning_paths.append(" -> ".join(best_path))
                if len(best_path) <= 3:
                    learning_paths.append(f"Bridge {best_path[0]} to {req} via {' -> '.join(best_path)}")

        graph_score = total_score / max(1, len(required_skills))

        return {
            "graph_score": round(min(1.0, graph_score), 4),
            "direct_graph_skills": direct_hits,
            "inferred_related_skills": inferred_hits,
            "reasoning_paths": reasoning_paths[:4],
            "learning_paths": learning_paths[:3],
            "graph_nodes_matched": len(cand_nodes),
        }


skill_graph = SkillKnowledgeGraph()

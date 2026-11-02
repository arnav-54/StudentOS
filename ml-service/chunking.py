"""
NLP Document Chunking Engine for Resumes & Job Descriptions
Supports:
1. Section-based chunking (Skills, Experience, Projects, Education)
2. Recursive Character & Sliding Window Token Chunking with configurable overlap
"""
import re
from typing import List, Dict, Any

class SectionChunker:
    """Chunks documents into logical semantic sections based on common headings."""
    SECTION_HEADERS = [
        "summary", "objective", "profile", "about",
        "skills", "technical skills", "tech stack", "technologies",
        "experience", "work experience", "employment history", "professional experience",
        "projects", "personal projects", "academic projects",
        "education", "academic background", "certifications", "achievements"
    ]

    @classmethod
    def split_into_sections(cls, text: str) -> Dict[str, str]:
        lines = [line.strip() for line in text.split("\n") if line.strip()]
        sections: Dict[str, List[str]] = {"general": []}
        current_section = "general"

        for line in lines:
            normalized_header = re.sub(r'[^a-zA-Z0-9\s]', '', line).strip().lower()
            # Check if this line looks like a header
            matched_header = None
            if len(line.split()) <= 4:
                for h in cls.SECTION_HEADERS:
                    if normalized_header == h or normalized_header.startswith(h + ":"):
                        matched_header = h
                        break

            if matched_header:
                current_section = matched_header
                if current_section not in sections:
                    sections[current_section] = []
            else:
                sections[current_section].append(line)

        # Merge lines back into paragraphs
        return {sec: "\n".join(content) for sec, content in sections.items() if content}

class RecursiveTokenChunker:
    """
    Recursively splits text using separators: double newline -> single newline -> periods -> spaces.
    Implements a sliding window with token overlap to preserve cross-sentence semantic context.
    """
    def __init__(self, chunk_size: int = 180, chunk_overlap: int = 35):
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap

    def chunk_text(self, text: str, source_metadata: Dict[str, Any] = None) -> List[Dict[str, Any]]:
        metadata = source_metadata or {}
        # First attempt section extraction
        sections = SectionChunker.split_into_sections(text)
        chunks = []
        chunk_id = 0

        for section_name, section_text in sections.items():
            words = section_text.split()
            if not words:
                continue

            if len(words) <= self.chunk_size:
                chunks.append({
                    "chunk_id": f"chunk_{chunk_id}",
                    "text": section_text,
                    "section": section_name,
                    "word_count": len(words),
                    **metadata
                })
                chunk_id += 1
            else:
                # Sliding window with overlap
                start = 0
                step = max(1, self.chunk_size - self.chunk_overlap)
                while start < len(words):
                    end = min(len(words), start + self.chunk_size)
                    chunk_slice = " ".join(words[start:end])
                    chunks.append({
                        "chunk_id": f"chunk_{chunk_id}",
                        "text": chunk_slice,
                        "section": section_name,
                        "word_count": len(words[start:end]),
                        "start_idx": start,
                        "end_idx": end,
                        **metadata
                    })
                    chunk_id += 1
                    if end >= len(words):
                        break
                    start += step

        return chunks

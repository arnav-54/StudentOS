# 🎓 StudentOS - Academic Operating System

**Next-Gen Academic & Career Management Platform**

A comprehensive full-stack web application designed to streamline the entire student journey — from academic tracking to career placement preparation.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)
![React](https://img.shields.io/badge/React_19-61DAFB?logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)

---

## ✨ Features

### 🎯 Career Management
- **Job Application Tracker** - Kanban-style board for managing internship/job applications
- **AI-Powered Resume Builder** - ATS-optimized resume generator with Gemini AI
- **Cover Letter Generator** - Customizable AI-generated cover letters
- **Mock Interview Simulator** - AI grading and feedback system

### 📊 Academic Tools
- **Interactive Timeline Portfolio** - Visual representation of academic achievements
- **Study Notes** - Markdown-powered note-taking with syntax highlighting
- **Smart Calendar** - Integrated deadline and event management
- **Document Locker** - Secure storage for transcripts and certificates

### 🤖 AI Integration
- **Career Roadmap Generator** - Personalized learning paths powered by Gemini AI
- **AI Chat Assistant** - 24/7 academic and career guidance
- **Resume Optimization** - Automatic bullet point enhancement
- **Bio Generator** - Professional profile summary creation

### 📈 Analytics & Insights
- **GitHub Integration** - Contribution heatmap and language breakdown
- **LeetCode Tracker** - Real-time coding stats display
- **Performance Dashboard** - Application success rate and trends
- **Gamification** - XP system with achievement badges

---

## 🛠️ Tech Stack

### Frontend
- **React 19** with Modern JavaScript (ES Modules)
- **Vite** for lightning-fast builds
- **Tailwind CSS v4** for modern styling
- **Framer Motion** for physics-based fluid animations
- **Axios** with centralized API client

### Backend
- **Node.js** with Express
- **Prisma ORM** for database management
- **MongoDB** for data persistence
- **JWT** for authentication
- **Google Gemini API** for AI features

### DevOps
- **Vercel** (Frontend hosting)
- **Render** (Backend hosting)
- **MongoDB Atlas** (Database)

---

## 🚀 Quick Start

### Prerequisites
- Node.js 18+ 
- MongoDB connection string
- Google Gemini API key

### Installation

```bash
# Clone repository
git clone https://github.com/arnav-54/StudentOS.git
cd StudentOS

# Install dependencies
npm install --prefix server
npm install --prefix client

# Setup environment variables
cp server/.env.example server/.env
# Edit server/.env with your credentials

# Generate Prisma client
cd server && npx prisma generate

# Start backend
npm run dev --prefix server

# Start frontend (new terminal)
npm run dev --prefix client
```

Visit `http://localhost:5173` 🎉

---

## 📝 Environment Variables

### Backend (`server/.env`)
```env
DATABASE_URL="your_mongodb_connection_string"
ACCESS_TOKEN_SECRET="your_access_secret"
REFRESH_TOKEN_SECRET="your_refresh_secret"
GEMINI_API_KEY="your_gemini_api_key"
PORT=5001
```

### Frontend (`client/.env`)
```env
VITE_API_URL="http://localhost:5001/api"
```

---

## 📸 Screenshots

### Dashboard
![Dashboard](docs/dashboard.png)

### Job Tracker
![Job Tracker](docs/job-tracker.png)

### AI Hub
![AI Hub](docs/ai-hub.png)

---

## 🎯 Project Structure

```
StudentOS/
├── client/               # React frontend
│   ├── src/
│   │   ├── components/  # Reusable components
│   │   ├── pages/       # Page components
│   │   ├── context/     # React Context APIs
│   │   └── App.tsx      # Main app component
│   └── package.json
├── server/              # Node.js backend
│   ├── src/
│   │   ├── controllers/ # Route controllers
│   │   ├── routes/      # API routes
│   │   ├── services/    # Business logic
│   │   ├── middlewares/ # Auth & validation
│   │   └── index.js     # Server entry point
│   ├── prisma/
│   │   └── schema.prisma # Database schema
│   └── package.json
├── ml-service/          # Python FastAPI ML & Job Matching service
│   ├── chunking.py      # Section & sliding-window chunker
│   ├── embeddings.py    # Sentence-BERT (all-MiniLM-L6-v2) loader
│   ├── vector_store.py  # ChromaDB HNSW index (5 sample jobs)
│   ├── graph_rag.py     # NetworkX skill knowledge graph
│   ├── matcher.py       # Hybrid ranker (vector + graph + skill overlap)
│   ├── rag_agent.py     # Career Assistant pipeline with PII scrubbing
│   ├── evals/           # Curated benchmarks & SQLite tradeoff eval
│   └── train_pytorch_cv.py # PyTorch MLP vs LogReg 5-fold CV script
└── README.md
```

---

## 🧠 ML Job Matching Service (Technical Details)

Technical architecture and benchmark metrics live here rather than inside the student-facing UI:

- **Embedding Model:** `sentence-transformers/all-MiniLM-L6-v2` (384-D L2-normalized vectors, PyTorch) loaded locally from Hugging Face cache (`local_files_only=True`) with `HF_HUB_OFFLINE=1`.
- **Chunking:** Section-based parser (`skills`, `projects`, `experience`, `education`) + recursive sliding window (`180` words, `35`-word overlap).
- **Vector Index:** **ChromaDB** persistent HNSW graph (`hnsw:space: cosine`, `M=16`, `construction_ef=128`, `search_ef=64`) indexing **5 sample job postings**.
- **Skill Knowledge Graph:** **NetworkX** graph (`graph_rag.py`) with 30 curated skill-relation edges plus job `requires` edges for 1-hop / 2-hop proximity scoring and learning-path suggestions.
- **Hybrid Ranker (`matcher.py`):**
  `0.55 * cosine_similarity + 0.25 * graph_score + 0.20 * skill_coverage_ratio`
- **Career Assistant (`rag_agent.py`):** Sequential pipeline: `scrub_pii` → `chunk_and_embed` → `retrieve_jobs_hnsw` → `query_skill_knowledge_graph` → grounded synthesis with `[job_id]` citations (uses Gemini when `GEMINI_API_KEY` is configured, otherwise deterministic grounded text).
- **Benchmarks (`ml-service/evals/tradeoff_eval.py`, 30 curated pairs incl. 5 hard cross-tech negatives, stored in SQLite):**

| Method | ROC-AUC | Spearman ρ | p95 Latency (ms) | Local Cost / 1k |
| :--- | :---: | :---: | :---: | :---: |
| Skill Overlap Only | `0.8504` | `0.7677` | `0.00` | `$0.00` |
| Sentence-BERT Cosine | `0.9152` | `0.7892` | `9.65` | `$0.00` |
| **Hybrid (Vector + Graph + Skill)** | **`0.9286`** | **`0.8504`** | **`8.13`** | **`$0.00`** |

- **Supervised Classifier Experiments (`train_pytorch_cv.py`, 50 curated pairs — 33 positive / 17 negative, 5-fold stratified CV):**
  - PyTorch MLP (`4 → 16 → 1`): `86.00% ± 10.20%` Acc | `0.8917` F1 | `0.9536` ROC-AUC
  - Logistic Regression: `84.00% ± 8.00%` Acc | `0.8845` F1 | `0.9631` ROC-AUC
- **Safety Checks:** Email/phone PII scrubbing (`100%` pass on test cases) and prompt-injection resilience test (`adversarial_cosine_score: 0.1879`).
- **Current Limitations:** Job listings are **5 sample postings**; benchmarks and knowledge-graph edges are manually curated/synthetic; `ml-service` must be running and reachable via `ML_SERVICE_URL` for live matching (the frontend shows an error state instead of fake fallback scores when the ML service is unavailable).

---

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

---

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---

## 👨‍💻 Author

**Arnav Kumar**
- GitHub: [@arnav-54](https://github.com/arnav-54)
- Email: arnav.kumar@adypu.edu.in

---

## 🙏 Acknowledgments

- [Gemini API](https://ai.google.dev/) for AI capabilities
- [Tailwind CSS](https://tailwindcss.com/) for styling
- [Prisma](https://www.prisma.io/) for database ORM
- [Vercel](https://vercel.com/) & [Render](https://render.com/) for hosting

---

## 📊 Project Stats

![GitHub stars](https://img.shields.io/github/stars/arnav-54/StudentOS?style=social)
![GitHub forks](https://img.shields.io/github/forks/arnav-54/StudentOS?style=social)
![GitHub issues](https://img.shields.io/github/issues/arnav-54/StudentOS)

---

**Built with ❤️ for students, by students**

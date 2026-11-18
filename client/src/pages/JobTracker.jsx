import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Briefcase, Plus, Trash2, MapPin, X, Sparkles, Cpu, CheckCircle2, AlertCircle, ArrowRight, Activity, BarChart2 } from 'lucide-react';
import api from '../services/api';

const JobTracker = () => {
    const [activeTab, setActiveTab] = useState('kanban'); // 'kanban' | 'semantic'
    const [applications, setApplications] = useState([]);
    const [loading, setLoading] = useState(true);

    // AI / ML Semantic matching & GraphRAG Agent states
    const [matchingLoading, setMatchingLoading] = useState(false);
    const [matchResults, setMatchResults] = useState(null);
    const [evalResults, setEvalResults] = useState(null);
    const [tradeoffResults, setTradeoffResults] = useState(null);
    const [evalLoading, setEvalLoading] = useState(false);
    const [showEvalModal, setShowEvalModal] = useState(false);
    const [ragQuestion, setRagQuestion] = useState('Which role fits me best and what skills should I learn next?');
    const [ragLoading, setRagLoading] = useState(false);
    const [ragResult, setRagResult] = useState(null);

    // Fetch applications from backend
    useEffect(() => {
        const fetchApplications = async () => {
            try {
                const response = await api.get('/jobs');
                if (response.data) {
                    const list = Array.isArray(response.data) ? response.data : (response.data.applications || []);
                    setApplications(list);
                }
            }
            catch (err) {
                console.error('Failed to fetch applications:', err);
            }
            finally {
                setLoading(false);
            }
        };
        fetchApplications();
    }, []);

    // Sync to localStorage for Calendar integration
    useEffect(() => {
        if (applications.length > 0) {
            localStorage.setItem('studentos_applications', JSON.stringify(applications));
        }
    }, [applications]);

    const [showAddModal, setShowAddModal] = useState(false);
    const [company, setCompany] = useState('');
    const [role, setRole] = useState('');
    const [status, setStatus] = useState('wishlist');
    const [location, setLocation] = useState('Remote');
    const [notes, setNotes] = useState('');

    const columns = [
        { id: 'wishlist', label: 'Wishlist', color: 'border-t-purple-500' },
        { id: 'applied', label: 'Applied', color: 'border-t-brand-primary' },
        { id: 'interview', label: 'Interview', color: 'border-t-brand-warning' },
        { id: 'offer', label: 'Offer', color: 'border-t-brand-success' },
        { id: 'rejected', label: 'Rejected', color: 'border-t-brand-danger' },
    ];

    const handleAddApplication = async (e) => {
        e.preventDefault();
        if (!company || !role) return;
        try {
            const response = await api.post('/jobs', {
                company,
                role,
                status,
                location,
                notes,
            });
            if (response.data) {
                const newApp = response.data.application || response.data;
                setApplications([...applications, newApp]);
            }
            setShowAddModal(false);
            setCompany('');
            setRole('');
            setStatus('wishlist');
            setLocation('Remote');
            setNotes('');
        }
        catch (err) {
            console.error('Failed to add application:', err);
        }
    };

    const handleMoveStatus = async (id, nextStatus) => {
        try {
            await api.put(`/jobs/${id}`, { status: nextStatus });
            setApplications(applications.map(app => app.id === id ? { ...app, status: nextStatus } : app));
        }
        catch (err) {
            console.error('Failed to move status:', err);
        }
    };

    const handleDelete = async (id) => {
        try {
            await api.delete(`/jobs/${id}`);
            setApplications(applications.filter(app => app.id !== id));
        }
        catch (err) {
            console.error('Failed to delete application:', err);
        }
    };

    const getDraftContext = () => {
        const savedDraft = localStorage.getItem('studentos_resume_draft');
        let resumeText = '';
        let skills = [];
        if (savedDraft) {
            try {
                const parsed = JSON.parse(savedDraft);
                resumeText = `${parsed.summary || ''}\nSkills: ${parsed.skillsText || ''}\nProjects: ${JSON.stringify(parsed.projects || [])}`;
                if (parsed.skillsText) {
                    skills = parsed.skillsText.split(',').map(s => s.trim()).filter(Boolean);
                }
            } catch (e) {
                console.error('Draft parse notice:', e);
            }
        }
        return {
            resumeText,
            skills: skills.length > 0 ? skills : ['React', 'Node.js', 'Express', 'MongoDB', 'JavaScript'],
        };
    };

    // Trigger AI / ML Semantic Matching via Python microservice
    const handleRunSemanticMatch = async () => {
        setMatchingLoading(true);
        try {
            const { resumeText, skills } = getDraftContext();
            const res = await api.post('/jobs/semantic-match', {
                resume_text: resumeText,
                candidate_skills: skills,
                top_k: 5
            });

            if (res.data) {
                setMatchResults(res.data);
            }
        } catch (err) {
            console.error('Semantic match error:', err);
        } finally {
            setMatchingLoading(false);
        }
    };

    const handleAskRagAgent = async (e) => {
        e.preventDefault();
        if (!ragQuestion.trim()) return;
        setRagLoading(true);
        try {
            const { resumeText, skills } = getDraftContext();
            const res = await api.post('/jobs/rag-agent', {
                question: ragQuestion,
                resume_text: resumeText,
                candidate_skills: skills,
                top_k: 3
            });
            if (res.data) {
                setRagResult(res.data);
            }
        } catch (err) {
            console.error('RAG agent error:', err);
        } finally {
            setRagLoading(false);
        }
    };

    const handleFetchEvals = async () => {
        setEvalLoading(true);
        setShowEvalModal(true);
        try {
            const [res, tradeoffRes] = await Promise.all([
                api.get('/jobs/ml/evals'),
                api.get('/jobs/ml/tradeoff-evals').catch(() => ({ data: null }))
            ]);
            if (res.data) {
                setEvalResults(res.data);
            }
            if (tradeoffRes?.data) {
                setTradeoffResults(tradeoffRes.data);
            }
        } catch (err) {
            console.error('Failed to fetch ML evals:', err);
        } finally {
            setEvalLoading(false);
        }
    };

    const handleQuickAddJob = async (job) => {
        try {
            const response = await api.post('/jobs', {
                company: job.company,
                role: job.title,
                status: 'wishlist',
                location: job.location,
                notes: `AI Match: ${job.match_percentage}% • Cosine: ${job.cosine_similarity} • Missing: ${job.missing_skills.join(', ')}`,
            });
            if (response.data) {
                const newApp = response.data.application || response.data;
                setApplications(prev => [...prev, newApp]);
                setActiveTab('kanban');
            }
        } catch (err) {
            console.error('Quick add error:', err);
        }
    };

    return (
        <div className="space-y-6">
            {/* Header section with Tab Toggle */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <div className="flex items-center gap-3">
                        <div className="w-1 h-7 bg-brand-primary rounded-full"/>
                        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                            <Briefcase className="h-8 w-8 text-brand-primary"/>
                            Internship & Career Engine
                        </h1>
                    </div>
                    <p className="text-slate-500 dark:text-zinc-400 text-sm ml-[19px]">
                        Pipeline tracking & deep semantic vector matching powered by Sentence-BERT.
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    {/* View Switcher */}
                    <div className="flex bg-slate-100 dark:bg-zinc-900 p-1 rounded-xl border border-slate-200 dark:border-zinc-800 text-xs font-bold">
                        <button
                            onClick={() => setActiveTab('kanban')}
                            className={`px-3.5 py-1.5 rounded-lg transition-all ${
                                activeTab === 'kanban' 
                                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm' 
                                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                            }`}
                        >
                            Kanban Board
                        </button>
                        <button
                            onClick={() => {
                                setActiveTab('semantic');
                                if (!matchResults) handleRunSemanticMatch();
                            }}
                            className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                                activeTab === 'semantic' 
                                    ? 'bg-brand-primary text-white shadow-sm' 
                                    : 'text-slate-500 hover:text-brand-primary dark:hover:text-white'
                            }`}
                        >
                            <Sparkles className="h-3.5 w-3.5" />
                            AI Semantic Matcher
                        </button>
                    </div>

                    <button 
                        onClick={() => setShowAddModal(true)} 
                        className="flex items-center gap-1.5 px-4 py-2 bg-brand-primary text-white rounded-xl text-xs font-semibold hover:bg-brand-primary/95 transition-all shadow-md"
                    >
                        <Plus className="h-4 w-4"/>
                        Add Application
                    </button>
                </div>
            </div>

            {/* TAB 1: KANBAN BOARD */}
            {activeTab === 'kanban' && (
                <>
                    {/* Analytics stats */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div className="p-4 rounded-xl border border-slate-200/60 dark:border-zinc-800/60 bg-white/75 dark:bg-[#0A0A0C]/75 backdrop-blur-xl shadow-sm">
                            <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Total Active</p>
                            <p className="text-2xl font-black text-slate-800 dark:text-zinc-100">{applications.length}</p>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-200/60 dark:border-zinc-800/60 bg-white/75 dark:bg-[#0A0A0C]/75 backdrop-blur-xl shadow-sm">
                            <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Interviews</p>
                            <p className="text-2xl font-black text-brand-warning">{applications.filter(a => a.status === 'interview').length}</p>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-200/60 dark:border-zinc-800/60 bg-white/75 dark:bg-[#0A0A0C]/75 backdrop-blur-xl shadow-sm">
                            <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Offers Received</p>
                            <p className="text-2xl font-black text-brand-success">{applications.filter(a => a.status === 'offer').length}</p>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-200/60 dark:border-zinc-800/60 bg-white/75 dark:bg-[#0A0A0C]/75 backdrop-blur-xl shadow-sm">
                            <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Success Rate</p>
                            <p className="text-2xl font-black text-brand-primary">
                                {applications.length ? Math.round((applications.filter(a => ['interview', 'offer'].includes(a.status)).length / applications.length) * 100) : 0}%
                            </p>
                        </div>
                    </div>

                    {/* Kanban Board Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-5 gap-4 overflow-x-auto pb-4">
                        {columns.map((col) => {
                            const colApps = applications.filter((app) => app.status === col.id);
                            return (
                                <div key={col.id} className="min-w-[200px] flex flex-col space-y-3">
                                    <div className={`p-3 border-t-2 ${col.color} bg-white/60 dark:bg-[#0A0A0C]/60 backdrop-blur-sm rounded-xl flex items-center justify-between shadow-sm`}>
                                        <span className="text-xs font-bold text-slate-700 dark:text-zinc-300 uppercase tracking-wide">{col.label}</span>
                                        <span className="text-xs font-semibold bg-slate-100 dark:bg-zinc-900 px-2 py-0.5 rounded-full text-slate-500">{colApps.length}</span>
                                    </div>

                                    <div className="flex-1 space-y-3 min-h-[350px]">
                                        <AnimatePresence mode="popLayout">
                                            {colApps.map((app) => (
                                                <motion.div 
                                                    key={app.id} 
                                                    layout 
                                                    initial={{ opacity: 0, scale: 0.95 }} 
                                                    animate={{ opacity: 1, scale: 1 }} 
                                                    exit={{ opacity: 0, scale: 0.95 }} 
                                                    transition={{ duration: 0.2 }} 
                                                    className="p-4 rounded-xl border border-slate-200/40 dark:border-zinc-800/60 bg-white/75 dark:bg-[#0A0A0C]/75 backdrop-blur-xl flex flex-col justify-between hover:shadow-md transition-all group"
                                                >
                                                    <div className="space-y-2">
                                                        <div className="flex justify-between items-start">
                                                            <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">{app.company}</h4>
                                                            <button onClick={() => handleDelete(app.id)} className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-brand-danger transition-opacity">
                                                                <Trash2 className="h-3.5 w-3.5"/>
                                                            </button>
                                                        </div>
                                                        <p className="text-[10px] font-medium text-slate-500 truncate">{app.role}</p>
                                                        <div className="flex items-center gap-1.5 text-[9px] text-slate-400">
                                                            <MapPin className="h-3 w-3 shrink-0"/>
                                                            <span>{app.location}</span>
                                                        </div>
                                                        {app.notes && (
                                                            <p className="text-[9px] text-slate-400 dark:text-zinc-500 bg-slate-50 dark:bg-zinc-900/60 p-1.5 rounded border border-slate-100/50 dark:border-zinc-900/40 leading-normal line-clamp-2">
                                                                {app.notes}
                                                            </p>
                                                        )}
                                                    </div>

                                                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-zinc-900 flex justify-between items-center text-[10px] text-slate-400 font-semibold">
                                                        <span>Move state:</span>
                                                        <div className="flex gap-1">
                                                            {columns.filter(c => c.id !== app.status).map(c => (
                                                                <button 
                                                                    key={c.id} 
                                                                    onClick={() => handleMoveStatus(app.id, c.id)} 
                                                                    className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-900 text-slate-500 hover:text-brand-primary transition-colors"
                                                                >
                                                                    {c.label.substring(0, 1)}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </motion.div>
                                            ))}
                                        </AnimatePresence>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}

            {/* TAB 2: AI / ML SEMANTIC RETRIEVAL & VECTOR MATCHING */}
            {activeTab === 'semantic' && (
                <div className="space-y-6">
                    {/* ML Model Architecture Banner */}
                    <div className="p-5 rounded-2xl border border-brand-primary/30 bg-gradient-to-r from-brand-primary/5 via-purple-500/5 to-transparent dark:from-brand-primary/10 dark:via-purple-500/10 dark:to-transparent backdrop-blur-xl">
                        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                            <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                    <Cpu className="h-5 w-5 text-brand-primary" />
                                    <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                                        PyTorch Sentence-BERT & ChromaDB HNSW Vector Retrieval
                                    </h3>
                                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                                        Active Model
                                    </span>
                                </div>
                                <p className="text-xs text-slate-500 dark:text-zinc-400">
                                    Architecture: <code className="text-brand-primary font-mono font-bold">all-MiniLM-L6-v2</code> (384-D dense embeddings) indexed into a <strong>ChromaDB HNSW graph</strong> (cosine metric space) with <strong>Scikit-Learn</strong> re-ranking.
                                </p>
                            </div>

                            <div className="flex items-center gap-3">
                                <button
                                    onClick={handleFetchEvals}
                                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/80 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-all cursor-pointer"
                                >
                                    <BarChart2 className="h-4 w-4 text-purple-500" />
                                    View Evals Benchmark
                                </button>
                                <button
                                    onClick={handleRunSemanticMatch}
                                    disabled={matchingLoading}
                                    className="flex items-center gap-2 px-4 py-2 bg-brand-primary text-white rounded-xl text-xs font-bold hover:bg-brand-primary/95 transition-all shadow-md disabled:opacity-50 cursor-pointer"
                                >
                                    <Sparkles className="h-4 w-4" />
                                    {matchingLoading ? 'Encoding & Querying...' : 'Re-run Semantic Match'}
                                </button>
                            </div>
                        </div>

                        {/* ML Specs bar */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-200/50 dark:border-zinc-800/50 text-[11px]">
                            <div>
                                <span className="text-slate-400 block">Embedding Model</span>
                                <span className="font-bold text-slate-700 dark:text-zinc-200">SentenceTransformer (384-D)</span>
                            </div>
                            <div>
                                <span className="text-slate-400 block">Vector Index</span>
                                <span className="font-bold text-slate-700 dark:text-zinc-200">ChromaDB HNSW (M=16, ef=128)</span>
                            </div>
                            <div>
                                <span className="text-slate-400 block">Distance Metric</span>
                                <span className="font-bold text-slate-700 dark:text-zinc-200">Cosine Distance & Dot Product</span>
                            </div>
                            <div>
                                <span className="text-slate-400 block">Re-ranking Engine</span>
                                <span className="font-bold text-slate-700 dark:text-zinc-200">Scikit-Learn Pairwise Cosine</span>
                            </div>
                        </div>
                    </div>

                                {/* GraphRAG & Tool-Calling Agent Bar */}
                    <div className="p-4 rounded-2xl border border-slate-200/70 dark:border-zinc-800/80 bg-white/80 dark:bg-[#0A0A0C]/80 backdrop-blur-xl space-y-3">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5">
                                <Sparkles className="h-3.5 w-3.5 text-brand-primary" />
                                Ask GraphRAG Career Agent (PII-Scrubbed + Tool Calling)
                            </span>
                            {ragResult && (
                                <span className="text-[10px] font-mono text-slate-400">
                                    {ragResult.latency_ms}ms • PII redacted: {ragResult.pii_redacted_count} • {ragResult.synthesis_mode}
                                </span>
                            )}
                        </div>
                        <form onSubmit={handleAskRagAgent} className="flex gap-2">
                            <input
                                type="text"
                                value={ragQuestion}
                                onChange={(e) => setRagQuestion(e.target.value)}
                                placeholder="Ask about best-fit roles, skill gaps, or graph learning paths..."
                                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/60 text-xs focus:outline-none"
                            />
                            <button
                                type="submit"
                                disabled={ragLoading}
                                className="px-4 py-2 bg-slate-900 dark:bg-brand-primary text-white rounded-xl text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                            >
                                {ragLoading ? 'Running Tools...' : 'Ask Agent'}
                            </button>
                        </form>
                        {ragResult && (
                            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200/50 dark:border-zinc-800 space-y-2 text-xs">
                                <p className="text-slate-700 dark:text-zinc-200 leading-relaxed">{ragResult.answer}</p>
                                {ragResult.tool_trace && (
                                    <div className="flex flex-wrap gap-1.5 pt-1">
                                        {ragResult.tool_trace.map((t) => (
                                            <span key={t.step} className="px-2 py-0.5 rounded text-[10px] font-mono bg-brand-primary/10 text-brand-primary border border-brand-primary/20">
                                                {t.step}. {t.tool}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Matched Job Results */}
                    {matchingLoading ? (
                        <div className="py-16 text-center space-y-3">
                            <div className="h-8 w-8 mx-auto animate-spin rounded-full border-4 border-brand-primary border-t-transparent" />
                            <p className="text-xs font-semibold text-slate-500">Chunking resume tokens & calculating cosine similarity on HNSW graph...</p>
                        </div>
                    ) : matchResults && matchResults.ranked_jobs ? (
                        <div className="space-y-4">
                            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                                <span>
                                    Found <strong>{matchResults.total_matched}</strong> matching opportunities based on your skills: {' '}
                                    <span className="text-brand-primary font-bold">{matchResults.candidate_skills_detected.slice(0, 5).join(', ')}</span>
                                </span>
                                <span className="text-[10px] bg-slate-100 dark:bg-zinc-800 px-2 py-1 rounded">
                                    Processed {matchResults.chunks_processed} semantic chunks
                                </span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {matchResults.ranked_jobs.map((job) => (
                                    <div 
                                        key={job.job_id} 
                                        className="p-5 rounded-2xl border border-slate-200/70 dark:border-zinc-800/80 bg-white/80 dark:bg-[#0A0A0C]/80 backdrop-blur-xl shadow-sm hover:border-brand-primary/40 transition-all flex flex-col justify-between space-y-4"
                                    >
                                        <div className="space-y-3">
                                            {/* Header */}
                                            <div className="flex justify-between items-start gap-3">
                                                <div>
                                                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{job.title}</h3>
                                                    <p className="text-xs text-slate-500">{job.company} • {job.location}</p>
                                                </div>
                                                <div className="text-right">
                                                    <div className={`px-2.5 py-1 rounded-lg text-xs font-black inline-flex items-center gap-1 ${
                                                        job.match_percentage >= 85 
                                                            ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' 
                                                            : 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                                                    }`}>
                                                        {job.match_percentage}% Match
                                                    </div>
                                                </div>
                                            </div>

                                            <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                                                {job.description}
                                            </p>

                                            {/* Vector & GraphRAG Metrics */}
                                            <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono bg-slate-50 dark:bg-zinc-900/60 p-2 rounded-lg border border-slate-100 dark:border-zinc-900">
                                                <span className="text-slate-400">Cosine Sim: <strong className="text-slate-700 dark:text-zinc-200">{job.cosine_similarity}</strong></span>
                                                {job.graph_score !== undefined && (
                                                    <span className="text-slate-400">• GraphRAG: <strong className="text-purple-500">{job.graph_score}</strong></span>
                                                )}
                                                <span className="text-slate-400">• Coverage: <strong className="text-slate-700 dark:text-zinc-200">{job.skill_coverage}</strong></span>
                                            </div>

                                            {/* GraphRAG Reasoning Paths */}
                                            {job.reasoning_paths && job.reasoning_paths.length > 0 && (
                                                <div className="text-[10px] font-mono text-purple-600 dark:text-purple-400 bg-purple-500/5 border border-purple-500/15 px-2.5 py-1.5 rounded-lg">
                                                    Graph Path: {job.reasoning_paths[0]}
                                                </div>
                                            )}

                                            {/* Matched Skills */}
                                            <div className="space-y-1.5">
                                                <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Matched Skills</span>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {job.matched_skills.map((skill) => (
                                                        <span key={skill} className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 flex items-center gap-1">
                                                            <CheckCircle2 className="h-2.5 w-2.5" />
                                                            {skill}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>

                                            {/* Missing Gaps */}
                                            {job.missing_skills && job.missing_skills.length > 0 && (
                                                <div className="space-y-1.5">
                                                    <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Skill Gap (Learn for 100% Fit)</span>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {job.missing_skills.map((skill) => (
                                                            <span key={skill} className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/20 flex items-center gap-1">
                                                                <AlertCircle className="h-2.5 w-2.5" />
                                                                {skill}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        <button
                                            onClick={() => handleQuickAddJob(job)}
                                            className="w-full py-2 bg-slate-900 dark:bg-zinc-800 hover:bg-brand-primary dark:hover:bg-brand-primary text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                                        >
                                            Add to My Pipeline
                                            <ArrowRight className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : null}
                </div>
            )}

            {/* EVALUATION BENCHMARK MODAL */}
            {showEvalModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-sm" onClick={() => setShowEvalModal(false)}/>
                    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="w-full max-w-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-2xl p-6 relative z-10 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-100 dark:border-zinc-900 pb-3">
                            <div className="flex items-center gap-2">
                                <Activity className="h-5 w-5 text-brand-primary" />
                                <h3 className="text-sm font-bold text-slate-900 dark:text-white">ML Model Evaluation & Benchmark</h3>
                            </div>
                            <button onClick={() => setShowEvalModal(false)} className="text-slate-400 hover:text-slate-600">
                                <X className="h-4 w-4"/>
                            </button>
                        </div>

                        {evalLoading ? (
                            <div className="py-8 text-center space-y-2">
                                <div className="h-6 w-6 mx-auto animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
                                <p className="text-xs text-slate-500">Executing benchmark test on 25 curated resume pairs...</p>
                            </div>
                        ) : evalResults ? (
                            <div className="space-y-4 text-xs">
                                <div className="p-3 bg-slate-50 dark:bg-zinc-900 rounded-xl border border-slate-200/60 dark:border-zinc-800">
                                    <div className="flex justify-between items-center mb-2">
                                        <span className="font-bold text-slate-700 dark:text-zinc-200">Benchmark Test Status</span>
                                        <span className="px-2 py-0.5 rounded font-extrabold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                                            {evalResults.status}
                                        </span>
                                    </div>
                                    <p className="text-[11px] text-slate-500">Tested on {evalResults.dataset_pairs} curated technical candidate and job description pairs against human ground truth labels.</p>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="p-3 bg-white dark:bg-zinc-900/50 rounded-xl border border-slate-200/50 dark:border-zinc-800">
                                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Precision Score</span>
                                        <span className="text-xl font-black text-emerald-500">{(evalResults.precision_score * 100).toFixed(1)}%</span>
                                    </div>
                                    <div className="p-3 bg-white dark:bg-zinc-900/50 rounded-xl border border-slate-200/50 dark:border-zinc-800">
                                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Mean Reciprocal Rank (MRR)</span>
                                        <span className="text-xl font-black text-brand-primary">{evalResults.mean_reciprocal_rank.toFixed(2)}</span>
                                    </div>
                                    <div className="p-3 bg-white dark:bg-zinc-900/50 rounded-xl border border-slate-200/50 dark:border-zinc-800">
                                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Mean Absolute Error (MAE)</span>
                                        <span className="text-xl font-black text-slate-700 dark:text-zinc-200">{evalResults.mean_absolute_error.toFixed(4)}</span>
                                    </div>
                                    <div className="p-3 bg-white dark:bg-zinc-900/50 rounded-xl border border-slate-200/50 dark:border-zinc-800">
                                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Class Separation Margin</span>
                                        <span className="text-xl font-black text-purple-500">+{evalResults.class_separation_margin.toFixed(4)}</span>
                                    </div>
                                </div>

                                <div className="text-[11px] text-slate-500 dark:text-zinc-400 space-y-1">
                                    <p>• Relevant pair average cosine: <strong>{evalResults.mean_relevant_cosine_similarity}</strong></p>
                                    <p>• Irrelevant pair average cosine: <strong>{evalResults.mean_irrelevant_cosine_similarity}</strong></p>
                                </div>

                                {tradeoffResults && tradeoffResults.tradeoff_comparison && (
                                    <div className="pt-3 border-t border-slate-200/60 dark:border-zinc-800 space-y-2">
                                        <span className="text-[10px] uppercase font-bold text-slate-400 block">
                                            SQLite Trade-Off & Safety Eval ({tradeoffResults.dataset_size} pairs incl. hard negatives)
                                        </span>
                                        <div className="space-y-1">
                                            {tradeoffResults.tradeoff_comparison.map((row) => (
                                                <div key={row.method} className="flex justify-between items-center text-[11px] bg-slate-50 dark:bg-zinc-900/60 px-2.5 py-1.5 rounded-lg">
                                                    <span className="font-semibold text-slate-700 dark:text-zinc-200">{row.method}</span>
                                                    <span className="font-mono text-[10px] text-slate-500">
                                                        AUC {row.roc_auc} • ρ {row.spearman_rho} • p95 {row.p95_latency_ms}ms
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                        {tradeoffResults.responsible_ai_safety && (
                                            <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                                                Safety: PII Scrub {(tradeoffResults.responsible_ai_safety.pii_scrub_pass_rate * 100).toFixed(0)}% • Injection Resisted: {String(tradeoffResults.responsible_ai_safety.prompt_injection_resisted)}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        ) : null}
                    </motion.div>
                </div>
            )}

            {/* Modal dialog for adding applications manually */}
            {showAddModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-sm" onClick={() => setShowAddModal(false)}/>
                    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="w-full max-w-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-2xl p-6 relative z-10 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-100 dark:border-zinc-900 pb-3">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Add Application Card</h3>
                            <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-600">
                                <X className="h-4 w-4"/>
                            </button>
                        </div>

                        <form onSubmit={handleAddApplication} className="space-y-4 text-xs font-semibold">
                            <div>
                                <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1.5">Company Name</label>
                                <input type="text" required placeholder="e.g. Vercel" value={company} onChange={(e) => setCompany(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/40 focus:outline-none"/>
                            </div>

                            <div>
                                <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1.5">Role / Position</label>
                                <input type="text" required placeholder="e.g. Developer Relations Intern" value={role} onChange={(e) => setRole(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/40 focus:outline-none"/>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1.5">Status</label>
                                    <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs focus:outline-none">
                                        <option value="wishlist">Wishlist</option>
                                        <option value="applied">Applied</option>
                                        <option value="interview">Interview</option>
                                        <option value="offer">Offer</option>
                                        <option value="rejected">Rejected</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1.5">Location</label>
                                    <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/40 focus:outline-none"/>
                                </div>
                            </div>

                            <div>
                                <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1.5">Application Notes</label>
                                <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Referral details, interview dates..." className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/40 focus:outline-none"/>
                            </div>

                            <button type="submit" className="w-full py-2.5 bg-brand-primary text-white rounded-xl font-bold hover:bg-brand-primary/95 transition-all text-center">
                                Create Card
                            </button>
                        </form>
                    </motion.div>
                </div>
            )}
        </div>
    );
};

export default JobTracker;

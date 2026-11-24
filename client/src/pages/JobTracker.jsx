import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Briefcase, Plus, Trash2, MapPin, X, Sparkles, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';
import api from '../services/api';

// Strip section prefixes like "Languages: JavaScript" -> "JavaScript"
const cleanSkillsList = (raw) => {
    const items = Array.isArray(raw) ? raw : String(raw || '').split(/[,|\n]/);
    return Array.from(
        new Set(
            items
                .map((s) => String(s).replace(/^[a-zA-Z\s/]+:\s*/, '').trim())
                .filter((s) => s.length > 0 && s.length <= 40)
        )
    );
};

// Detect the static fallback returned by server/src/controllers/jobs.js when ml-service is unreachable
const isFallbackMatchResponse = (data) => {
    if (!data || !Array.isArray(data.ranked_jobs)) return true;
    const first = data.ranked_jobs[0];
    return typeof data.pii_redacted_count !== 'number' || !first || typeof first.graph_score !== 'number';
};

const JobTracker = () => {
    const [activeTab, setActiveTab] = useState('kanban'); // 'kanban' | 'matcher'
    const [applications, setApplications] = useState([]);
    const [loading, setLoading] = useState(true);

    // Profile skills for accurate job matching
    const [profileSkills, setProfileSkills] = useState([]);

    // Job Matcher & Career Assistant states
    const [matchingLoading, setMatchingLoading] = useState(false);
    const [matchResults, setMatchResults] = useState(null);
    const [matchError, setMatchError] = useState('');
    const [assistantQuestion, setAssistantQuestion] = useState('Which role fits me best and what skills should I learn next?');
    const [assistantLoading, setAssistantLoading] = useState(false);
    const [assistantResult, setAssistantResult] = useState(null);
    const [assistantError, setAssistantError] = useState('');

    // Fetch applications & profile skills from backend
    useEffect(() => {
        const fetchInitialData = async () => {
            try {
                const [jobsRes, profileRes] = await Promise.all([
                    api.get('/jobs'),
                    api.get('/profile').catch(() => ({ data: null })),
                ]);
                if (jobsRes.data) {
                    const list = Array.isArray(jobsRes.data) ? jobsRes.data : (jobsRes.data.applications || []);
                    setApplications(list);
                }
                if (profileRes?.data?.skills && Array.isArray(profileRes.data.skills)) {
                    setProfileSkills(cleanSkillsList(profileRes.data.skills));
                }
            }
            catch (err) {
                console.error('Failed to fetch initial data:', err);
            }
            finally {
                setLoading(false);
            }
        };
        fetchInitialData();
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

    const getUserProfileContext = async () => {
        let skills = profileSkills;
        let resumeText = '';

        // Always prefer live profile skills from /profile
        try {
            const profileRes = await api.get('/profile');
            if (profileRes?.data?.skills && Array.isArray(profileRes.data.skills) && profileRes.data.skills.length > 0) {
                skills = cleanSkillsList(profileRes.data.skills);
                setProfileSkills(skills);
            }
            if (profileRes?.data?.bio) {
                resumeText = `${profileRes.data.bio}\n`;
            }
        } catch {
            // Continue with any previously loaded profile skills
        }

        // Add resume summary/projects for matching context, and use draft skills only if profile has none
        const savedDraft = localStorage.getItem('studentos_resume_draft');
        if (savedDraft) {
            try {
                const parsed = JSON.parse(savedDraft);
                resumeText += `${parsed.summary || ''}\nSkills: ${parsed.skillsText || ''}\nProjects: ${JSON.stringify(parsed.projects || [])}`;
                if (skills.length === 0 && parsed.skillsText) {
                    skills = cleanSkillsList(parsed.skillsText);
                }
            } catch (e) {
                console.error('Draft parse notice:', e);
            }
        }

        if (!resumeText.trim() && skills.length > 0) {
            resumeText = `Skills: ${skills.join(', ')}`;
        }

        return { resumeText: resumeText.trim(), skills };
    };

    // Align displayed matched/missing pills strictly with user's profile skills
    const reconcileSkillsWithProfile = (job, userSkills) => {
        const userSkillSet = new Set(userSkills.map((s) => s.toLowerCase()));
        const allJobSkills = Array.from(new Set([...(job.matched_skills || []), ...(job.missing_skills || [])]));
        const matched = allJobSkills.filter((skill) => userSkillSet.has(skill.toLowerCase()));
        const missing = allJobSkills.filter((skill) => !userSkillSet.has(skill.toLowerCase()));
        return { matched, missing };
    };

    const handleRunJobMatch = async () => {
        setMatchingLoading(true);
        setMatchError('');
        try {
            const { resumeText, skills } = await getUserProfileContext();
            if (skills.length === 0 && !resumeText) {
                setMatchResults(null);
                setMatchError('Add skills to your Profile or Resume Builder first to see matching jobs.');
                return;
            }

            const res = await api.post('/jobs/semantic-match', {
                resume_text: resumeText,
                candidate_skills: skills,
                top_k: 5
            });

            if (isFallbackMatchResponse(res.data)) {
                setMatchResults(null);
                setMatchError('The Job Matcher service is currently unavailable. Please try again later — no placeholder scores are shown.');
                return;
            }

            setMatchResults({
                ...res.data,
                ranked_jobs: res.data.ranked_jobs.map((job) => {
                    const { matched, missing } = reconcileSkillsWithProfile(job, skills);
                    return { ...job, matched_skills: matched, missing_skills: missing };
                }),
            });
        } catch (err) {
            console.error('Job match error:', err);
            setMatchResults(null);
            setMatchError('Could not reach the Job Matcher service. Please check your connection and try again.');
        } finally {
            setMatchingLoading(false);
        }
    };

    const handleAskCareerAssistant = async (e) => {
        e.preventDefault();
        if (!assistantQuestion.trim()) return;
        setAssistantLoading(true);
        setAssistantError('');
        try {
            const { resumeText, skills } = await getUserProfileContext();
            if (skills.length === 0 && !resumeText) {
                setAssistantResult(null);
                setAssistantError('Please add your skills in Profile or Resume Builder before asking the Career Assistant.');
                return;
            }

            const res = await api.post('/jobs/rag-agent', {
                question: assistantQuestion,
                resume_text: resumeText,
                candidate_skills: skills,
                top_k: 3
            });

            if (!res.data || res.data.synthesis_mode === 'fallback-grounded') {
                setAssistantResult(null);
                setAssistantError('Career Assistant is currently unavailable. Please try again later.');
                return;
            }

            setAssistantResult(res.data);
        } catch (err) {
            console.error('Career Assistant error:', err);
            setAssistantResult(null);
            setAssistantError('Could not reach the Career Assistant right now. Please try again later.');
        } finally {
            setAssistantLoading(false);
        }
    };

    const handleQuickAddJob = async (job) => {
        try {
            const response = await api.post('/jobs', {
                company: job.company,
                role: job.title,
                status: 'wishlist',
                location: job.location,
                notes: `Sample job • Match: ${job.match_percentage}% • Skills to learn: ${(job.missing_skills || []).join(', ')}`,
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
                            Job Tracker
                        </h1>
                    </div>
                    <p className="text-slate-500 dark:text-zinc-400 text-sm ml-[19px]">
                        Track your applications and discover roles that match your profile.
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    {/* View Switcher */}
                    <div className="flex bg-slate-100 dark:bg-zinc-900 p-1 rounded-xl border border-slate-200 dark:border-zinc-800 text-xs font-bold">
                        <button
                            onClick={() => setActiveTab('kanban')}
                            className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                                activeTab === 'kanban'
                                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                            }`}
                        >
                            Kanban Board
                        </button>
                        <button
                            onClick={() => {
                                setActiveTab('matcher');
                                if (!matchResults && !matchError) handleRunJobMatch();
                            }}
                            className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                                activeTab === 'matcher'
                                    ? 'bg-brand-primary text-white shadow-sm'
                                    : 'text-slate-500 hover:text-brand-primary dark:hover:text-white'
                            }`}
                        >
                            <Sparkles className="h-3.5 w-3.5" />
                            Job Matcher
                        </button>
                    </div>

                    <button
                        onClick={() => setShowAddModal(true)}
                        className="flex items-center gap-1.5 px-4 py-2 bg-brand-primary text-white rounded-xl text-xs font-semibold hover:bg-brand-primary/95 transition-all shadow-md cursor-pointer"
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
                                                                    className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-900 text-slate-500 hover:text-brand-primary transition-colors cursor-pointer"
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

            {/* TAB 2: SIMPLE STUDENT-FRIENDLY JOB MATCHER */}
            {activeTab === 'matcher' && (
                <div className="space-y-6">
                    {/* Ask Career Assistant */}
                    <div className="p-5 rounded-2xl border border-slate-200/70 dark:border-zinc-800/80 bg-white/80 dark:bg-[#0A0A0C]/80 backdrop-blur-xl space-y-3 shadow-sm">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                <Sparkles className="h-4 w-4 text-brand-primary" />
                                Ask Career Assistant
                            </span>
                            <button
                                onClick={handleRunJobMatch}
                                disabled={matchingLoading}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                            >
                                {matchingLoading ? 'Matching...' : 'Refresh Matches'}
                            </button>
                        </div>

                        <form onSubmit={handleAskCareerAssistant} className="flex flex-col sm:flex-row gap-2">
                            <input
                                type="text"
                                value={assistantQuestion}
                                onChange={(e) => setAssistantQuestion(e.target.value)}
                                placeholder="Ask which role fits you best or what skills to learn next..."
                                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/60 text-xs focus:outline-none"
                            />
                            <button
                                type="submit"
                                disabled={assistantLoading}
                                className="px-4 py-2.5 bg-brand-primary text-white rounded-xl text-xs font-bold hover:bg-brand-primary/95 disabled:opacity-50 cursor-pointer shrink-0"
                            >
                                {assistantLoading ? 'Thinking...' : 'Ask Career Assistant'}
                            </button>
                        </form>

                        {assistantError && (
                            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                                <AlertCircle className="h-4 w-4 shrink-0" />
                                <span>{assistantError}</span>
                            </div>
                        )}

                        {assistantResult && (
                            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200/60 dark:border-zinc-800 text-xs text-slate-700 dark:text-zinc-200 leading-relaxed">
                                {assistantResult.answer}
                            </div>
                        )}
                    </div>

                    {/* Job Match Results or Honest Error State */}
                    {matchingLoading ? (
                        <div className="py-16 text-center space-y-3">
                            <div className="h-8 w-8 mx-auto animate-spin rounded-full border-4 border-brand-primary border-t-transparent" />
                            <p className="text-xs font-semibold text-slate-500">Finding roles that match your profile...</p>
                        </div>
                    ) : matchError ? (
                        <div className="p-6 rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-center space-y-3">
                            <AlertCircle className="h-7 w-7 mx-auto text-rose-500" />
                            <div className="space-y-1">
                                <h3 className="text-sm font-bold text-rose-700 dark:text-rose-300">Unable to load job matches</h3>
                                <p className="text-xs text-rose-600 dark:text-rose-300/90 max-w-md mx-auto">{matchError}</p>
                            </div>
                            <button
                                onClick={handleRunJobMatch}
                                className="px-4 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 transition-colors cursor-pointer"
                            >
                                Try Again
                            </button>
                        </div>
                    ) : matchResults && matchResults.ranked_jobs ? (
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
                                <span>
                                    Showing <strong>{matchResults.ranked_jobs.length}</strong> sample roles matched against your profile skills.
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
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{job.title}</h3>
                                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400 border border-slate-200 dark:border-zinc-700">
                                                            Sample
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-slate-500 mt-0.5">{job.company} • {job.location}</p>
                                                </div>
                                                <div className={`px-2.5 py-1 rounded-lg text-xs font-black shrink-0 ${
                                                    job.match_percentage >= 70
                                                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                                                        : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                                                }`}>
                                                    {job.match_percentage}% Match
                                                </div>
                                            </div>

                                            <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                                                {job.description}
                                            </p>

                                            {/* Matched Skills */}
                                            <div className="space-y-1.5">
                                                <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Matched Skills</span>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {job.matched_skills && job.matched_skills.length > 0 ? (
                                                        job.matched_skills.map((skill) => (
                                                            <span key={skill} className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 flex items-center gap-1">
                                                                <CheckCircle2 className="h-2.5 w-2.5" />
                                                                {skill}
                                                            </span>
                                                        ))
                                                    ) : (
                                                        <span className="text-[11px] text-slate-400">No direct profile skill matches yet.</span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Skill Gap */}
                                            {job.missing_skills && job.missing_skills.length > 0 && (
                                                <div className="space-y-1.5">
                                                    <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">Skill Gap</span>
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

                            <button type="submit" className="w-full py-2.5 bg-brand-primary text-white rounded-xl font-bold hover:bg-brand-primary/95 transition-all text-center cursor-pointer">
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

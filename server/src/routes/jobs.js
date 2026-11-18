import { Router } from 'express';
import { 
    getApplications, 
    createApplication, 
    updateApplicationStatus, 
    deleteApplication,
    getSemanticJobMatches,
    runCareerRagAgent,
    getMLEngineHealth,
    getMLEngineEvals,
    getMLTradeoffEvals
} from '../controllers/jobs.js';
import { authenticateToken } from '../middlewares/auth.js';

const router = Router();

router.get('/', authenticateToken, getApplications);
router.post('/', authenticateToken, createApplication);
router.put('/:id', authenticateToken, updateApplicationStatus);
router.delete('/:id', authenticateToken, deleteApplication);

// AI / ML Endpoints
router.post('/semantic-match', authenticateToken, getSemanticJobMatches);
router.post('/rag-agent', authenticateToken, runCareerRagAgent);
router.get('/ml/health', authenticateToken, getMLEngineHealth);
router.get('/ml/evals', authenticateToken, getMLEngineEvals);
router.get('/ml/tradeoff-evals', authenticateToken, getMLTradeoffEvals);

export default router;

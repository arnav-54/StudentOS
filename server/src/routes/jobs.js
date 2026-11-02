import { Router } from 'express';
import { 
    getApplications, 
    createApplication, 
    updateApplicationStatus, 
    deleteApplication,
    getSemanticJobMatches,
    getMLEngineHealth,
    getMLEngineEvals
} from '../controllers/jobs.js';
import { authenticateToken } from '../middlewares/auth.js';

const router = Router();

router.get('/', authenticateToken, getApplications);
router.post('/', authenticateToken, createApplication);
router.put('/:id', authenticateToken, updateApplicationStatus);
router.delete('/:id', authenticateToken, deleteApplication);

// AI / ML Endpoints
router.post('/semantic-match', authenticateToken, getSemanticJobMatches);
router.get('/ml/health', authenticateToken, getMLEngineHealth);
router.get('/ml/evals', authenticateToken, getMLEngineEvals);

export default router;

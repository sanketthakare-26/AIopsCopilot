import { Router } from 'express';
import { validateUrlInput } from '../middleware/urlValidator.js';
import {
  createAlert,
  getIncidents,
  getIncidentById,
  approveIncident,
  rejectIncident,
  getAuditLogs,
} from '../controllers/incidentController.js';
import {
  saveCredentials,
  getIntegrationStatuses,
  testAIConnection,
  testGitHubConnection,
} from '../controllers/integrationController.js';
import {
  createProject,
  listProjects,
  getProjectById,
  updateProject,
  deleteProject,
  analyzeProject,
} from '../controllers/projectController.js';
import {
  createGitHubCredential,
  listGitHubCredentials,
  deleteGitHubCredential,
} from '../controllers/credentialController.js';
import { getRepositoryFile } from '../controllers/fileController.js';

const router = Router();

// Health check
router.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'backend', stage: 3, execution_mode: process.env.EXECUTION_MODE || 'real' });
});

// Incident Alert submission & web analyzer trigger
router.post('/alerts', validateUrlInput, createAlert);

// Incident query & retrieval
router.get('/incidents', getIncidents);
router.get('/incidents/:id', getIncidentById);

// Stage 3 Human Approval & Execution Endpoints
router.post('/incidents/:id/approve', approveIncident);
router.post('/incidents/:id/reject', rejectIncident);
router.get('/incidents/:id/audit-logs', getAuditLogs);

// Integration Management & Real Connection Test Endpoints
router.post('/integrations/credentials', saveCredentials);
router.get('/integrations/status', getIntegrationStatuses);
router.post('/integrations/ai/test', testAIConnection);
router.post('/integrations/github/test', testGitHubConnection);

// ── Per-Project GitHub Credentials ──────────────────────────────────────────
router.post('/credentials/github', createGitHubCredential);
router.get('/credentials/github', listGitHubCredentials);
router.delete('/credentials/github/:id', deleteGitHubCredential);

// ── Monitored Projects ───────────────────────────────────────────────────────
router.post('/projects', createProject);
router.get('/projects', listProjects);
router.get('/projects/:id', getProjectById);
router.put('/projects/:id', updateProject);
router.delete('/projects/:id', deleteProject);
router.post('/projects/:id/analyze', analyzeProject);

// ── Internal Agent-Service Bridge (localhost only) ───────────────────────────
// Used by the Fix-Suggester agent to fetch real source files for patch generation.
// Protected by x-internal-api-key header (set INTERNAL_API_KEY env var).
router.post('/internal/file-content', getRepositoryFile);

export default router;

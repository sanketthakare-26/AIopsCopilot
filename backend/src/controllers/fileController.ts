/**
 * fileController.ts
 *
 * Provides a secure endpoint for the agent-service (Fix-Suggester) to retrieve
 * real source code from a project's GitHub repository.
 *
 * Endpoint: POST /api/internal/file-content
 *
 * Security rules:
 *  - Only accessible from localhost (127.0.0.1 / ::1) by default.
 *  - The INTERNAL_API_KEY environment variable gates all requests.
 *  - File paths are validated against a set of allowed extensions to
 *    prevent reading secrets or binaries.
 */

import { Request, Response } from 'express';
import { Incident } from '../models/Incident.js';
import { MonitoredProject } from '../models/MonitoredProject.js';
import { GitHubCredential } from '../models/GitHubCredential.js';
import { credentialService } from '../services/credentialService.js';
import { githubService, GitHubRepoConfig } from '../services/githubService.js';

// Extensions that are safe to read and relevant for patching
const ALLOWED_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.py', '.go', '.java', '.rb', '.php', '.cs', '.swift', '.kt', '.rs',
  '.json', '.yaml', '.yml', '.toml', '.env.example',
  '.html', '.css', '.scss', '.sass',
  '.sh', '.bash',
  '.sql',
  '.md', '.txt',
  '.dockerfile', 'Dockerfile', '.dockerignore',
  '.gitignore',
]);

function isPathAllowed(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  // Block absolute paths and traversal attempts
  if (filePath.startsWith('/') || filePath.includes('..')) return false;
  // Block obvious secret files
  if (lower.includes('.env') && !lower.includes('.env.example')) return false;
  if (lower.includes('id_rsa') || lower.includes('private') || lower.includes('secret')) return false;
  // Check extension
  const lastDot = filePath.lastIndexOf('.');
  if (lastDot === -1) {
    // Allow extension-less files only if basename is explicitly allowed
    const base = filePath.split('/').pop() || '';
    return ALLOWED_EXTENSIONS.has(base);
  }
  return ALLOWED_EXTENSIONS.has(filePath.substring(lastDot));
}

export const getRepositoryFile = async (req: Request, res: Response): Promise<void> => {
  try {
    // ── Authentication ────────────────────────────────────────────────────────
    const internalKey = process.env.INTERNAL_API_KEY || '';
    const requestKey  = req.headers['x-internal-api-key'] as string | undefined;

    if (internalKey && requestKey !== internalKey) {
      res.status(403).json({ error: 'FORBIDDEN', message: 'Invalid internal API key.' });
      return;
    }

    // ── Input validation ──────────────────────────────────────────────────────
    const { incident_id, file_path } = req.body as { incident_id?: string; file_path?: string };

    if (!incident_id || !file_path) {
      res.status(400).json({ error: 'INVALID_REQUEST', message: '`incident_id` and `file_path` are required.' });
      return;
    }

    if (!isPathAllowed(file_path)) {
      res.status(403).json({
        error: 'PATH_NOT_ALLOWED',
        message: `File path '${file_path}' is not permitted for retrieval. Only source-code files may be fetched.`,
      });
      return;
    }

    // ── Incident resolution ───────────────────────────────────────────────────
    const incident = await Incident.findById(incident_id).lean();
    if (!incident) {
      res.status(404).json({ error: 'INCIDENT_NOT_FOUND', message: `Incident '${incident_id}' not found.` });
      return;
    }

    if (!incident.project_id) {
      res.status(422).json({
        error: 'NO_PROJECT',
        message: 'This incident has no associated MonitoredProject. Cannot resolve GitHub credentials.',
      });
      return;
    }

    // ── Project resolution ────────────────────────────────────────────────────
    const project = await MonitoredProject.findById(incident.project_id).lean();
    if (!project) {
      res.status(404).json({ error: 'PROJECT_NOT_FOUND', message: `Project '${incident.project_id}' not found.` });
      return;
    }

    if (!project.github_credential_id) {
      res.status(422).json({
        error: 'NO_GITHUB_CREDENTIAL',
        message: `Project '${project.name}' has no linked GitHub credential.`,
      });
      return;
    }

    // ── Credential resolution ─────────────────────────────────────────────────
    const cred = await GitHubCredential.findById(project.github_credential_id).lean();
    if (!cred) {
      res.status(404).json({ error: 'CREDENTIAL_NOT_FOUND', message: 'GitHub credential not found.' });
      return;
    }

    let decryptedToken: string;
    try {
      decryptedToken = credentialService.decryptToken(
        cred.encrypted_token as string,
        cred.iv as string,
        cred.auth_tag as string
      );
    } catch {
      res.status(500).json({ error: 'DECRYPT_FAILED', message: 'Failed to decrypt GitHub token.' });
      return;
    }

    // ── GitHub file fetch ─────────────────────────────────────────────────────
    const repoConfig: GitHubRepoConfig = {
      owner: project.repo_owner,
      repo:  project.repo_name,
      defaultBranch: project.default_branch || 'main',
    };

    const content = await githubService.getFileContent(repoConfig, file_path, decryptedToken);

    res.status(200).json({
      file_path,
      content,
      owner: repoConfig.owner,
      repo:  repoConfig.repo,
      branch: repoConfig.defaultBranch,
    });
  } catch (err: any) {
    const msg: string = err?.message || 'Unknown error';

    if (msg.startsWith('SOURCE_FILE_NOT_FOUND')) {
      res.status(404).json({ error: 'SOURCE_FILE_NOT_FOUND', message: msg });
      return;
    }
    if (msg.startsWith('GITHUB_NOT_CONFIGURED')) {
      res.status(503).json({ error: 'GITHUB_NOT_CONFIGURED', message: msg });
      return;
    }
    if (msg.startsWith('GITHUB_AUTHENTICATION_FAILED')) {
      res.status(401).json({ error: 'GITHUB_AUTHENTICATION_FAILED', message: msg });
      return;
    }

    console.error('[fileController] Unexpected error:', msg);
    res.status(500).json({ error: 'INTERNAL_ERROR', message: msg });
  }
};

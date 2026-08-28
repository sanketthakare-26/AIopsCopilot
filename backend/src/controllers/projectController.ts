import { Request, Response, NextFunction } from 'express';
import { MonitoredProject } from '../models/MonitoredProject.js';
import { GitHubCredential } from '../models/GitHubCredential.js';
import { Incident } from '../models/Incident.js';
import { runWebAnalyzer } from '../services/webAnalyzer.js';
import { normalizeErrorData } from '../services/errorNormalizer.js';
import { createAuditRecord } from '../services/executorService.js';
import { validateUrl } from '../middleware/urlValidator.js';

// ──────────────────────────────────────────────────────────────────────────────
// Single-tenant owner sentinel — replace with req.user.id when auth is added.
// ──────────────────────────────────────────────────────────────────────────────
function getOwnerId(_req: Request): string {
  return 'default_owner';
}

// ──────────────────────────────────────────────────────────────────────────────
// Ownership guard helper — throws a 403-style error if owner mismatches.
// ──────────────────────────────────────────────────────────────────────────────
function assertOwnership(projectOwnerId: string, requestOwnerId: string): void {
  if (projectOwnerId !== requestOwnerId) {
    throw Object.assign(new Error('Access denied.'), { statusCode: 403 });
  }
}

/**
 * POST /api/projects
 * Creates a new MonitoredProject.
 */
export async function createProject(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const {
      name,
      url,
      github_credential_id,
      repo_owner,
      repo_name,
      default_branch,
      deploy_command,
      monitoring_interval_min,
    } = req.body as Record<string, any>;

    // ── Validate required fields ──────────────────────────────────────────────
    if (!name?.trim() || !url?.trim() || !github_credential_id || !repo_owner?.trim() || !repo_name?.trim()) {
      res.status(400).json({
        success: false,
        error: 'name, url, github_credential_id, repo_owner, and repo_name are required.',
      });
      return;
    }

    // ── SSRF protection on the monitored URL ──────────────────────────────────
    const urlError = validateUrl(url.trim());
    if (urlError) {
      res.status(400).json({ success: false, error: urlError });
      return;
    }

    // ── Verify the referenced credential belongs to this owner ────────────────
    const ownerId = getOwnerId(req);
    const cred = await GitHubCredential.findById(github_credential_id);
    if (!cred) {
      res.status(400).json({ success: false, error: 'GitHub credential not found.' });
      return;
    }
    if (cred.owner_id !== ownerId) {
      res.status(403).json({ success: false, error: 'GitHub credential access denied.' });
      return;
    }

    const project = new MonitoredProject({
      name: name.trim(),
      url: url.trim(),
      owner_id: ownerId,
      github_credential_id,
      repo_owner: repo_owner.trim(),
      repo_name: repo_name.trim(),
      default_branch: default_branch?.trim() || 'main',
      deploy_command: deploy_command?.trim() || '',
      monitoring_interval_min: Number(monitoring_interval_min) || 60,
    });

    await project.save();
    res.status(201).json({ success: true, project: project.toJSON() });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/projects
 * Lists all projects owned by the authenticated user.
 */
export async function listProjects(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const projects = await MonitoredProject.find({
      owner_id: getOwnerId(req),
    })
      .populate('github_credential_id', 'label github_username')
      .sort({ created_at: -1 });

    res.json({ success: true, projects: projects.map((p) => p.toJSON()) });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/projects/:id
 * Returns a single project (ownership enforced).
 */
export async function getProjectById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const project = await MonitoredProject.findById(req.params.id).populate(
      'github_credential_id',
      'label github_username'
    );
    if (!project) {
      res.status(404).json({ success: false, error: 'Project not found.' });
      return;
    }
    assertOwnership(project.owner_id, getOwnerId(req));
    res.json({ success: true, project: project.toJSON() });
  } catch (err: any) {
    if (err.statusCode === 403) {
      res.status(403).json({ success: false, error: err.message });
    } else {
      next(err);
    }
  }
}

/**
 * PUT /api/projects/:id
 * Updates a project (ownership enforced).
 */
export async function updateProject(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const project = await MonitoredProject.findById(req.params.id);
    if (!project) {
      res.status(404).json({ success: false, error: 'Project not found.' });
      return;
    }
    assertOwnership(project.owner_id, getOwnerId(req));

    const allowed = [
      'name',
      'url',
      'github_credential_id',
      'repo_owner',
      'repo_name',
      'default_branch',
      'deploy_command',
      'monitoring_interval_min',
      'is_active',
    ] as const;

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        (project as any)[key] = req.body[key];
      }
    }

    // Re-validate URL on update
    if (req.body.url) {
      const urlError = validateUrl(req.body.url);
      if (urlError) {
        res.status(400).json({ success: false, error: urlError });
        return;
      }
    }

    await project.save();
    res.json({ success: true, project: project.toJSON() });
  } catch (err: any) {
    if (err.statusCode === 403) {
      res.status(403).json({ success: false, error: err.message });
    } else {
      next(err);
    }
  }
}

/**
 * DELETE /api/projects/:id
 * Deletes a project (ownership enforced).
 */
export async function deleteProject(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const project = await MonitoredProject.findById(req.params.id);
    if (!project) {
      res.status(404).json({ success: false, error: 'Project not found.' });
      return;
    }
    assertOwnership(project.owner_id, getOwnerId(req));
    await project.deleteOne();
    res.json({ success: true, message: 'Project deleted.' });
  } catch (err: any) {
    if (err.statusCode === 403) {
      res.status(403).json({ success: false, error: err.message });
    } else {
      next(err);
    }
  }
}

/**
 * POST /api/projects/:id/analyze
 * Convenience endpoint: submit the project's monitored URL for immediate analysis.
 */
export async function analyzeProject(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const project = await MonitoredProject.findById(req.params.id);
    if (!project) {
      res.status(404).json({ success: false, error: 'Project not found.' });
      return;
    }
    assertOwnership(project.owner_id, getOwnerId(req));

    // 1. Create Incident linked to project
    const incident = new Incident({
      url: project.url,
      project_id: project._id,
      raw_alert: { alert_source: 'project_analyze', project_id: project.id },
      status: 'new',
      affected_page: project.url,
      repository_config: {
        provider: 'github',
        owner: project.repo_owner,
        repository: project.repo_name,
        branch: project.default_branch,
      },
    });
    await incident.save();
    await createAuditRecord(
      incident.id,
      'INCIDENT_CREATED',
      'info',
      `Alert submitted via project "${project.name}" for URL: ${project.url}`
    );

    // 2. Run analysis pipeline asynchronously (don't block the HTTP response)
    res.status(202).json({
      success: true,
      message: 'Analysis started.',
      incident_id: incident.id,
      project_id: project.id,
    });

    // Fire-and-forget: Web Analyzer → Agent Service
    (async () => {
      try {
        incident.status = 'analyzing';
        await incident.save();

        const analyzerResult = await runWebAnalyzer(project.url, incident.id);
        const normalized = normalizeErrorData(analyzerResult);

        incident.page_title = analyzerResult.page_title;
        incident.http_status = analyzerResult.http_status;
        incident.error_detected = analyzerResult.error_detected;
        incident.console_errors = analyzerResult.console_errors;
        incident.network_errors = analyzerResult.network_errors;
        incident.screenshot_reference = analyzerResult.screenshot_path;
        incident.error_type = normalized.error_type;
        incident.error_category = normalized.error_category;
        incident.severity = normalized.severity;
        incident.error_message = normalized.error_message;
        incident.error_signature = normalized.error_signature;
        incident.status = 'classified';
        await incident.save();

        const agentServiceUrl = process.env.AGENT_SERVICE_URL || 'http://127.0.0.1:8000';
        incident.status = 'investigating';
        await incident.save();

        const agentRes = await fetch(`${agentServiceUrl}/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            incident_id: incident.id,
            project_id: project.id,
            url: incident.url,
            raw_web_analysis: analyzerResult,
            normalized_error: normalized,
            error_signature: normalized.error_signature,
          }),
        });

        if (agentRes.ok) {
          const agentData = (await agentRes.json()) as any;
          incident.status = agentData.status || 'pending_approval';
          incident.detector_result = agentData.detector_result;
          incident.retrieved_incidents = agentData.retrieved_incidents || [];
          incident.rag_match_found = agentData.rag_match_found;
          incident.fix_suggestion = agentData.fix_suggestion;
          incident.agent_trace = agentData.agent_trace;
          incident.likely_root_cause =
            agentData.root_cause_result?.likely_root_cause || '';
          incident.suggested_fix =
            agentData.fix_suggestion?.suggested_fix || '';
          incident.confidence_score = agentData.confidence_score;
          incident.risk_level = agentData.risk_level;
          incident.approval_status = agentData.approval_status || 'pending';
          await incident.save();
        }
      } catch (bgErr: any) {
        console.error('[ProjectAnalyze] Background pipeline error:', bgErr.message);
        incident.status = 'failed';
        await incident.save();
      }
    })();
  } catch (err: any) {
    if (err.statusCode === 403) {
      res.status(403).json({ success: false, error: err.message });
    } else {
      next(err);
    }
  }
}

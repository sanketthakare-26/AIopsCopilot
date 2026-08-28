import { Request, Response, NextFunction } from 'express';
import { Incident } from '../models/Incident.js';
import { AuditLog } from '../models/AuditLog.js';
import { MonitoredProject } from '../models/MonitoredProject.js';
import { runWebAnalyzer } from '../services/webAnalyzer.js';
import { normalizeErrorData } from '../services/errorNormalizer.js';
import { runControlledExecutor, createAuditRecord } from '../services/executorService.js';

/**
 * POST /api/alerts
 * Submits a new URL for analysis, runs Playwright Web Analyzer, and invokes
 * the Python LangGraph Multi-Agent Service for root-cause diagnosis & remediation planning.
 */
export async function createAlert(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { url, raw_alert, repository_config, project_id } = req.body;

    // Build repository_config: prefer project-scoped config over submitted payload
    let resolvedRepoConfig = repository_config || null;
    let resolvedProjectId = project_id || null;

    if (project_id) {
      const project = await MonitoredProject.findById(project_id);
      if (project) {
        resolvedRepoConfig = {
          provider: 'github',
          owner: project.repo_owner,
          repository: project.repo_name,
          branch: project.default_branch,
        };
        resolvedProjectId = project._id;
      }
    }

    // 1. Create initial incident record (status: new)
    const incident = new Incident({
      url,
      project_id: resolvedProjectId,
      raw_alert: raw_alert || { alert_source: 'web_dashboard', submitted_url: url },
      status: 'new',
      affected_page: url,
      repository_config: resolvedRepoConfig,
    });

    await incident.save();
    await createAuditRecord(incident.id, 'INCIDENT_CREATED', 'info', `Alert submitted for URL: ${url}`);
    // 2. Transition status to 'analyzing'
    incident.status = 'analyzing';
    await incident.save();

    // 3. Execute Web Analyzer
    const analyzerResult = await runWebAnalyzer(url, incident.id);

    // 4. Normalize error information
    const normalized = normalizeErrorData(analyzerResult);

    // 5. Update incident with evidence & normalized classification (status: classified)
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
    await createAuditRecord(incident.id, 'ANALYSIS_COMPLETED', 'info', `Web analysis finished. Error: ${normalized.error_type}`);

    // 6. Stage 2: Invoke Python Agent Service (LangGraph Multi-Agent Pipeline)
    const agentServiceUrl = process.env.AGENT_SERVICE_URL || 'http://127.0.0.1:8000';
    try {
      incident.status = 'investigating';
      await incident.save();

      const response = await fetch(`${agentServiceUrl}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          incident_id: incident.id,
          project_id: incident.project_id ? incident.project_id.toString() : null,
          url: incident.url,
          raw_web_analysis: analyzerResult,
          normalized_error: normalized,
          error_signature: normalized.error_signature,
        }),
      });

      if (response.ok) {
        const agentData = (await response.json()) as any;
        incident.detector_result = agentData.detector_result || {};
        incident.retrieved_incidents = agentData.retrieved_incidents || [];
        incident.rag_match_found = Boolean(agentData.rag_match_found);
        
        const rootCauseRes = agentData.root_cause_result || {};
        incident.likely_root_cause = rootCauseRes.likely_root_cause || normalized.error_message;
        
        const fixSug = agentData.fix_suggestion || {};
        incident.fix_suggestion = fixSug;
        incident.suggested_fix = fixSug.suggested_fix || rootCauseRes.previous_solution || '';
        incident.confidence_score = agentData.confidence_score || 0;
        incident.risk_level = agentData.risk_level || 'low';
        incident.approval_status = agentData.approval_status || 'pending';
        incident.agent_trace = agentData.agent_trace || [];

        // Persist structured patch (PatchProposal) into patch_details for the Executor to consume
        const patchProposal = agentData.patch_proposal;
        if (patchProposal && patchProposal.file && patchProposal.old_code) {
          incident.patch_details = {
            file:      patchProposal.file,
            operation: patchProposal.operation || 'replace',
            old_code:  patchProposal.old_code,
            new_code:  patchProposal.new_code,
            reason:    patchProposal.reason,
            diff:      patchProposal.diff,
          };
        }

        incident.status = 'pending_approval';
        await createAuditRecord(
          incident.id,
          'FIX_PROPOSED',
          'info',
          `Fix proposed (Confidence: ${incident.confidence_score}%, Risk: ${incident.risk_level}, Patch: ${patchProposal ? 'AVAILABLE' : agentData.patch_error_code || 'NONE'}). Awaiting human approval.`
        );

      } else {
        console.warn(`[Agent Service] Response status ${response.status}. Fallback mode applied.`);
        incident.status = 'classified';
      }
    } catch (agentErr: any) {
      console.warn(`[Agent Service] Unreachable at ${agentServiceUrl}: ${agentErr.message}. Fallback mode active.`);
      incident.status = 'classified';
    }

    await incident.save();

    res.status(201).json({
      success: true,
      incident_id: incident.id,
      status: incident.status,
      data: incident,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/incidents
 * Retrieves paginated list of incidents with optional filters
 */
export async function getIncidents(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const page = parseInt(req.query.page as string, 10) || 1;
    const limit = parseInt(req.query.limit as string, 10) || 10;
    const status = req.query.status as string;
    const severity = req.query.severity as string;

    const query: Record<string, any> = {};
    if (status) query.status = status;
    if (severity) query.severity = severity;

    const skip = (page - 1) * limit;

    const [incidents, total] = await Promise.all([
      Incident.find(query).sort({ created_at: -1 }).skip(skip).limit(limit),
      Incident.countDocuments(query),
    ]);

    res.status(200).json({
      success: true,
      incidents,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/incidents/:id
 * Retrieves detailed current state of a specific incident by ID
 */
export async function getIncidentById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;

    const incident = await Incident.findById(id);
    if (!incident) {
      res.status(404).json({
        success: false,
        error: `Incident with ID "${id}" was not found.`,
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: incident,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/incidents/:id/approve
 * Explicitly grants human approval to proceed with execution.
 */
export async function approveIncident(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const approved_by = req.body.approved_by || 'demo_devops_engineer';

    const incident = await Incident.findById(id);
    if (!incident) {
      res.status(404).json({ success: false, error: `Incident "${id}" not found.` });
      return;
    }

    if (incident.status !== 'pending_approval') {
      res.status(400).json({
        success: false,
        error: `Invalid status transition: Only incidents in 'pending_approval' status can be approved (Current status: '${incident.status}').`,
      });
      return;
    }

    // Grant approval
    incident.approval_status = 'approved';
    incident.approved_by = approved_by;
    incident.approved_at = new Date();
    incident.status = 'approved';
    await incident.save();

    await createAuditRecord(incident.id, 'APPROVAL_GRANTED', 'success', `Human approval granted by ${approved_by}`, approved_by);

    // Asynchronously trigger controlled executor
    runControlledExecutor(incident.id).catch((err) => {
      console.error('[Executor background error]', err);
    });

    res.status(200).json({
      success: true,
      message: 'Incident remediation approved. Controlled executor started.',
      data: incident,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/incidents/:id/reject
 * Explicitly declines human approval and stops remediation.
 */
export async function rejectIncident(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const rejected_by = req.body.approved_by || 'demo_devops_engineer';

    const incident = await Incident.findById(id);
    if (!incident) {
      res.status(404).json({ success: false, error: `Incident "${id}" not found.` });
      return;
    }

    if (incident.status !== 'pending_approval') {
      res.status(400).json({
        success: false,
        error: `Invalid status transition: Only incidents in 'pending_approval' status can be rejected (Current status: '${incident.status}').`,
      });
      return;
    }

    incident.approval_status = 'rejected';
    incident.approved_by = rejected_by;
    incident.approved_at = new Date();
    incident.status = 'rejected';
    await incident.save();

    await createAuditRecord(incident.id, 'APPROVAL_REJECTED', 'info', `Human approval declined by ${rejected_by}. Execution stopped.`, rejected_by);

    res.status(200).json({
      success: true,
      message: 'Incident remediation rejected. Executor will not be run.',
      data: incident,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/incidents/:id/audit-logs
 * Retrieves audit log trail for an incident
 */
export async function getAuditLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const logs = await AuditLog.find({ incident_id: id }).sort({ timestamp: 1 });
    res.status(200).json({
      success: true,
      audit_logs: logs,
    });
  } catch (error) {
    next(error);
  }
}

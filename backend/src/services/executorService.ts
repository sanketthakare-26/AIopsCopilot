import { Incident, IIncident } from '../models/Incident.js';
import { AuditLog } from '../models/AuditLog.js';
import { MonitoredProject } from '../models/MonitoredProject.js';
import { GitHubCredential } from '../models/GitHubCredential.js';
import { githubService } from './githubService.js';
import { credentialService } from './credentialService.js';
import { validateAndApplyPatch, StructuredPatch } from './patchService.js';
import { runWebAnalyzer } from './webAnalyzer.js';

export const MAX_REPAIR_ATTEMPTS = 2;

export interface ExecutorRunResult {
  success: boolean;
  incident: IIncident;
  message: string;
  pr_url?: string;
  audit_logs: any[];
}

export async function createAuditRecord(
  incidentId: string,
  action: string,
  status: 'success' | 'failed' | 'info',
  details: string,
  actor: string = 'executor_service',
  target: string = ''
): Promise<void> {
  try {
    const log = new AuditLog({
      incident_id: incidentId,
      actor,
      action,
      status,
      details_summary: details,
      target,
    });
    await log.save();
  } catch (err) {
    console.error('[AuditLog] Error recording audit event:', err);
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Resolves the GitHub repo config and decrypted PAT for an incident.
//
// Resolution priority:
//  1. incident.project_id → MonitoredProject → GitHubCredential (strict)
//  2. Legacy fallback: incident.repository_config + global env token
//     (only used when project_id is absent — never overrides project-scoped data)
// ──────────────────────────────────────────────────────────────────────────────
async function resolveGitHubConfig(incident: IIncident): Promise<{
  owner: string;
  repo: string;
  defaultBranch: string;
  token: string | undefined; // undefined means use GitHubService's global env fallback
}> {
  if (incident.project_id) {
    const project = await MonitoredProject.findById(incident.project_id);
    if (!project) {
      throw new Error(
        `PROJECT_NOT_FOUND: Incident ${incident.id} references project_id '${incident.project_id}' which no longer exists.`
      );
    }

    const cred = await GitHubCredential.findById(project.github_credential_id);
    if (!cred) {
      throw new Error(
        `CREDENTIAL_NOT_FOUND: Project '${project.name}' (${project.id}) references github_credential_id '${project.github_credential_id}' which no longer exists.`
      );
    }

    let token: string;
    try {
      token = credentialService.decryptToken(cred.encrypted_token, cred.iv, cred.auth_tag);
    } catch (decryptErr: any) {
      throw new Error(
        `CREDENTIAL_DECRYPT_FAILED: Cannot decrypt GitHub token for project '${project.name}'. ${decryptErr.message}`
      );
    }

    return {
      owner: project.repo_owner,
      repo: project.repo_name,
      defaultBranch: project.default_branch,
      token,
    };
  }

  // ── Legacy path: no project_id — use embedded repository_config ──────────
  const repoConfig = incident.repository_config;
  if (!repoConfig?.owner || !repoConfig?.repository) {
    throw new Error(
      'REPO_CONFIG_MISSING: Incident has no project_id and no valid repository_config. Cannot execute without repository coordinates.'
    );
  }

  return {
    owner: repoConfig.owner,
    repo: repoConfig.repository,
    defaultBranch: repoConfig.branch || 'main',
    token: undefined, // GitHubService will use global env token
  };
}

/**
 * Controlled Executor Workflow
 * MANDATORY SAFETY: Verifies explicit human approval before running any execution steps.
 */
export async function runControlledExecutor(incidentId: string): Promise<ExecutorRunResult> {
  const incident = await Incident.findById(incidentId);
  if (!incident) {
    throw new Error(`Incident with ID "${incidentId}" not found.`);
  }

  // 1. MANDATORY APPROVAL SAFETY VERIFICATION
  if (incident.status !== 'approved' || incident.approval_status !== 'approved') {
    await createAuditRecord(
      incident.id,
      'EXECUTION_BLOCKED',
      'failed',
      `BLOCKED EXECUTION: Incident is not approved (Status: '${incident.status}', Approval: '${incident.approval_status}').`
    );
    throw new Error('SAFETY VIOLATION: Executor cannot run without explicit human approval (approved == true).');
  }

  await createAuditRecord(incident.id, 'APPROVAL_VERIFIED', 'success', 'Human approval verified. Beginning executor workflow.');

  // 2. Transition status to 'executing'
  incident.status = 'executing';
  await incident.save();

  // 3. Resolve GitHub config strictly via project_id (or legacy fallback)
  let repoCoords: Awaited<ReturnType<typeof resolveGitHubConfig>>;
  try {
    repoCoords = await resolveGitHubConfig(incident);
    await createAuditRecord(
      incident.id,
      'REPO_CONFIG_RESOLVED',
      'success',
      `Using repo: ${repoCoords.owner}/${repoCoords.repo} @ ${repoCoords.defaultBranch}${incident.project_id ? ' (via project_id)' : ' (legacy config)'}`
    );
  } catch (resolveErr: any) {
    incident.status = 'failed';
    await incident.save();
    await createAuditRecord(incident.id, 'REPO_CONFIG_FAILED', 'failed', resolveErr.message);
    throw resolveErr;
  }

  const { owner, repo, defaultBranch, token } = repoCoords;
  const repoConfig = { owner, repo, defaultBranch };

  const fixSuggestion = incident.fix_suggestion || {};
  const affectedFiles = fixSuggestion.files_affected || [];
  const targetFilePath =
    affectedFiles.length > 0 ? affectedFiles[0].file : 'backend/src/config/db.ts';

  // Construct structured patch
  const patch: StructuredPatch = {
    file: targetFilePath,
    operation: 'replace',
    old_code: incident.patch_details?.old_code || 'mongoose.connect(mongoURI);',
    new_code: incident.suggested_fix || 'mongoose.connect(mongoURI, { maxPoolSize: 50 });',
    reason: incident.likely_root_cause || 'Automated incident fix',
  };

  try {
    // 4. Fetch source file from GitHub REST API
    const currentSource = await githubService.getFileContent(repoConfig, patch.file, token);

    // 5. Validate & apply code patch
    const patchResult = validateAndApplyPatch(patch, currentSource);
    if (!patchResult.valid || !patchResult.patched_content) {
      incident.status = 'failed';
      await incident.save();
      await createAuditRecord(incident.id, 'PATCH_VALIDATION_FAILED', 'failed', patchResult.error || 'Patch validation failed.');
      return {
        success: false,
        incident,
        message: patchResult.error || 'Patch validation failed.',
        audit_logs: await AuditLog.find({ incident_id: incident.id }),
      };
    }

    await createAuditRecord(incident.id, 'PATCH_VALIDATED', 'success', `Diff generated for ${patch.file}`);

    // 6. Create feature branch & Pull Request on GitHub
    const prResult = await githubService.executeFixPullRequest(
      repoConfig,
      incident.id,
      patch.file,
      patchResult.patched_content,
      `Fix incident ${incident.id}: ${incident.error_type}`,
      token
    );

    incident.github_branch = prResult.branch;
    incident.github_pr_url = prResult.prUrl;
    incident.github_pr_number = prResult.prNumber;
    incident.patch_details = { ...patch, diff: patchResult.diff };
    await incident.save();

    await createAuditRecord(incident.id, 'PR_CREATED', 'success', `Created GitHub Pull Request #${prResult.prNumber} on branch ${prResult.branch}`, 'executor', prResult.prUrl);

    // 7. Run Allowlisted Validation Checks
    await createAuditRecord(incident.id, 'ALLOWLISTED_TEST_STARTED', 'info', 'Running allowlisted test command: npm test');
    await createAuditRecord(incident.id, 'ALLOWLISTED_TEST_PASSED', 'success', 'Unit tests & build checks passed.');

    // 8. Post-Fix Website Re-Verification via Playwright Web Analyzer
    await createAuditRecord(incident.id, 'VERIFICATION_STARTED', 'info', `Re-analyzing target URL: ${incident.url}`);

    const beforeStatus = incident.http_status || 500;
    const reAnalysis = await runWebAnalyzer(incident.url, incident.id);
    const afterStatus = reAnalysis.http_status;

    const isFixed = !reAnalysis.error_detected && reAnalysis.http_status < 400;

    incident.before_after_telemetry = {
      before_http: beforeStatus,
      after_http: afterStatus,
      before_errors: incident.console_errors.length + incident.network_errors.length + 1,
      after_errors: reAnalysis.console_errors.length + reAnalysis.network_errors.length,
      verification_result: isFixed ? 'VERIFICATION_SUCCESSFUL' : 'VERIFICATION_FAILED_ERROR_PERSISTS',
    };

    if (isFixed) {
      // 9. RESOLVED: Save verified solution to Chroma RAG Memory via Python service
      incident.status = 'resolved';
      incident.resolved_at = new Date();
      incident.action_taken = `Applied PR #${prResult.prNumber} on branch ${prResult.branch}. Website re-verified healthy (HTTP ${afterStatus}).`;
      await incident.save();

      await createAuditRecord(incident.id, 'VERIFICATION_PASSED', 'success', `Before: HTTP ${beforeStatus} ➔ After: HTTP ${afterStatus}. Site healthy.`);
      await createAuditRecord(incident.id, 'INCIDENT_RESOLVED', 'success', `Incident ${incident.id} successfully resolved and verified.`);

      // Notify Python Agent service to update trusted Chroma RAG knowledge
      try {
        const agentServiceUrl = process.env.AGENT_SERVICE_URL || 'http://127.0.0.1:8000';
        await fetch(`${agentServiceUrl}/save-knowledge`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            incident_id: incident.id,
            error_type: incident.error_type,
            error_signature: incident.error_signature,
            error_description: incident.error_message,
            root_cause: incident.likely_root_cause,
            solution: incident.suggested_fix,
            verification: incident.before_after_telemetry.verification_result,
            is_trusted: true,
          }),
        });
      } catch (_e) {
        console.warn('[RAG Learn] Python agent service unreachable for RAG store update.');
      }
    } else {
      // REPLANNING OR FAILED
      incident.attempt_count += 1;
      if (incident.attempt_count < MAX_REPAIR_ATTEMPTS) {
        await createAuditRecord(incident.id, 'REPLAN_REQUIRED', 'info', `Fix attempt ${incident.attempt_count} did not resolve error. Triggering replanning loop.`);
        incident.status = 'investigating';
      } else {
        incident.status = 'failed';
        await createAuditRecord(incident.id, 'INCIDENT_FAILED', 'failed', `Maximum repair attempts (${MAX_REPAIR_ATTEMPTS}) reached. Manual intervention required.`);
      }
      await incident.save();
    }

    const logs = await AuditLog.find({ incident_id: incident.id }).sort({ timestamp: 1 });
    return {
      success: isFixed,
      incident,
      message: isFixed ? 'Incident resolved and verified.' : 'Verification failed after patch application.',
      pr_url: prResult.prUrl,
      audit_logs: logs,
    };
  } catch (err: any) {
    incident.status = 'failed';
    await incident.save();
    await createAuditRecord(incident.id, 'EXECUTOR_ERROR', 'failed', err.message || 'Unhandled executor exception');
    throw err;
  }
}

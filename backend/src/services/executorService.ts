/**
 * executorService.ts
 *
 * Controlled Executor Workflow — Phase 2
 *
 * Status lifecycle (granular):
 *  approved
 *    → VALIDATING        (checking patch_proposal completeness)
 *    → FETCHING_SOURCE   (fetching current source from GitHub)
 *    → CREATING_BRANCH   (branch creation)
 *    → APPLYING_PATCH    (applying patch via GitHub API)
 *    → COMMITTING
 *    → COMMIT_CREATED
 *    → CREATING_PR
 *    → PR_CREATED
 *    → VERIFYING         (Playwright re-analysis)
 *    → RESOLVED          (verified healthy)
 *    → FAILED / MANUAL_INTERVENTION_REQUIRED
 *
 * Safety Rules:
 *  - NEVER runs without explicit human approval (status === 'approved' AND approval_status === 'approved').
 *  - NEVER modifies the default branch directly.
 *  - NEVER executes arbitrary shell commands.
 *  - NEVER invents patch content — reads patch_proposal from the Fix-Suggester.
 *  - Resolves GitHub config strictly: incident.project_id → MonitoredProject → GitHubCredential.
 */

import { Incident, IIncident } from '../models/Incident.js';
import { AuditLog } from '../models/AuditLog.js';
import { MonitoredProject } from '../models/MonitoredProject.js';
import { GitHubCredential } from '../models/GitHubCredential.js';
import { githubService, GitHubRepoConfig } from './githubService.js';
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

// ── Audit Helpers ──────────────────────────────────────────────────────────────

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

/**
 * Sets executor diagnostic fields on an incident and saves.
 * Used on failure at any stage to give the operator clear debugging info.
 */
async function markExecutorFailure(
  incident: IIncident,
  stage: string,
  errorCode: string,
  errorMessage: string,
  githubStatus?: number,
  safeResponse?: Record<string, any>
): Promise<void> {
  incident.status = 'FAILED';
  incident.executorStage = stage;
  incident.executorErrorCode = errorCode;
  incident.executorErrorMessage = errorMessage;
  if (githubStatus !== undefined) incident.githubResponseStatus = githubStatus;
  if (safeResponse !== undefined) incident.safeGithubResponse = safeResponse;
  await incident.save();
  await createAuditRecord(
    incident.id,
    `EXECUTOR_FAILED_AT_${stage}`,
    'failed',
    `[${errorCode}] ${errorMessage}`
  );
}

// ── GitHub Resolution ──────────────────────────────────────────────────────────

/**
 * Resolves the GitHub repo config and decrypted PAT for an incident.
 *
 * Resolution priority:
 *  1. incident.project_id → MonitoredProject → GitHubCredential (strict)
 *  2. Legacy fallback: incident.repository_config + global env token
 *     (only used when project_id is absent — never overrides project-scoped data)
 */
async function resolveGitHubConfig(incident: IIncident): Promise<{
  owner: string;
  repo: string;
  defaultBranch: string;
  token: string | undefined;
}> {
  if (incident.project_id) {
    const project = await MonitoredProject.findById(incident.project_id);
    if (!project) {
      throw Object.assign(
        new Error(`PROJECT_NOT_FOUND: Incident ${incident.id} references project_id '${incident.project_id}' which no longer exists.`),
        { code: 'PROJECT_NOT_FOUND' }
      );
    }

    const cred = await GitHubCredential.findById(project.github_credential_id);
    if (!cred) {
      throw Object.assign(
        new Error(`CREDENTIAL_NOT_FOUND: Project '${project.name}' (${project.id}) references github_credential_id '${project.github_credential_id}' which no longer exists.`),
        { code: 'CREDENTIAL_NOT_FOUND' }
      );
    }

    let token: string;
    try {
      token = credentialService.decryptToken(cred.encrypted_token, cred.iv, cred.auth_tag);
    } catch (decryptErr: any) {
      throw Object.assign(
        new Error(`CREDENTIAL_DECRYPT_FAILED: Cannot decrypt GitHub token for project '${project.name}'. ${decryptErr.message}`),
        { code: 'CREDENTIAL_DECRYPT_FAILED' }
      );
    }

    return {
      owner: project.repo_owner,
      repo: project.repo_name,
      defaultBranch: project.default_branch,
      token,
    };
  }

  // ── Legacy path: no project_id ────────────────────────────────────────────
  const repoConfig = incident.repository_config;
  if (!repoConfig?.owner || !repoConfig?.repository) {
    throw Object.assign(
      new Error('REPO_CONFIG_MISSING: Incident has no project_id and no valid repository_config.'),
      { code: 'REPO_CONFIG_MISSING' }
    );
  }

  return {
    owner: repoConfig.owner,
    repo: repoConfig.repository,
    defaultBranch: repoConfig.branch || 'main',
    token: undefined,
  };
}

// ── Main Executor ──────────────────────────────────────────────────────────────

/**
 * Controlled Executor Workflow
 * MANDATORY SAFETY: Verifies explicit human approval before running any execution steps.
 */
export async function runControlledExecutor(incidentId: string): Promise<ExecutorRunResult> {
  const incident = await Incident.findById(incidentId);
  if (!incident) {
    throw new Error(`Incident with ID "${incidentId}" not found.`);
  }

  // ── Stage: VALIDATING ─────────────────────────────────────────────────────
  // 1. MANDATORY APPROVAL SAFETY CHECK
  const approvalOk =
    (incident.status === 'approved' || incident.status === 'APPROVED') &&
    (incident.approval_status === 'approved' || incident.approval_status === 'APPROVED');

  if (!approvalOk) {
    await createAuditRecord(
      incident.id,
      'EXECUTION_BLOCKED',
      'failed',
      `BLOCKED: Incident is not approved (Status: '${incident.status}', Approval: '${incident.approval_status}').`
    );
    throw new Error('SAFETY_VIOLATION: Executor cannot run without explicit human approval.');
  }

  incident.status = 'VALIDATING';
  incident.executorStage = 'VALIDATING';
  await incident.save();
  await createAuditRecord(incident.id, 'APPROVAL_VERIFIED', 'success', 'Human approval verified. Beginning executor workflow.');

  // 2. Extract the patch_proposal from fix_suggestion (set by the new Fix-Suggester)
  const fixSuggestion = incident.fix_suggestion || {};
  const patchProposal: any = fixSuggestion.patch_details || incident.patch_details;

  if (!patchProposal || !patchProposal.file || !patchProposal.old_code || !patchProposal.new_code) {
    const patchErrCode = fixSuggestion.patch_error_code || 'PATCH_PROPOSAL_MISSING';
    const patchErrMsg = `No structured patch proposal found for this incident. patch_error_code: '${patchErrCode}'. ` +
      `The Fix-Suggester could not generate a precise code patch. Manual SRE review required.`;
    await markExecutorFailure(incident, 'VALIDATING', patchErrCode, patchErrMsg);
    return {
      success: false,
      incident,
      message: patchErrMsg,
      audit_logs: await AuditLog.find({ incident_id: incident.id }).sort({ timestamp: 1 }),
    };
  }

  await createAuditRecord(
    incident.id,
    'PATCH_PROPOSAL_VALIDATED',
    'success',
    `Patch proposal found for file: '${patchProposal.file}'. Operation: '${patchProposal.operation}'.`
  );

  // ── Stage: FETCHING_SOURCE ────────────────────────────────────────────────
  incident.status = 'FETCHING_SOURCE';
  incident.executorStage = 'FETCHING_SOURCE';
  await incident.save();

  // 3. Resolve GitHub config
  let repoCoords: Awaited<ReturnType<typeof resolveGitHubConfig>>;
  try {
    repoCoords = await resolveGitHubConfig(incident);
    await createAuditRecord(
      incident.id,
      'REPO_CONFIG_RESOLVED',
      'success',
      `Repo: ${repoCoords.owner}/${repoCoords.repo} @ ${repoCoords.defaultBranch}${incident.project_id ? ' (via project_id)' : ' (legacy)'}`
    );
  } catch (resolveErr: any) {
    const code = resolveErr.code || 'REPO_RESOLUTION_FAILED';
    await markExecutorFailure(incident, 'FETCHING_SOURCE', code, resolveErr.message);
    throw resolveErr;
  }

  const { owner, repo, defaultBranch, token } = repoCoords;
  const repoConfig: GitHubRepoConfig = { owner, repo, defaultBranch };

  // 4. Fetch current source file from GitHub to verify old_code still exists
  let currentSource: string;
  try {
    currentSource = await githubService.getFileContent(repoConfig, patchProposal.file, token);
    await createAuditRecord(incident.id, 'SOURCE_FETCHED', 'success', `Fetched ${patchProposal.file} (${currentSource.length} chars).`);
  } catch (fetchErr: any) {
    const code = fetchErr.message?.split(':')[0] || 'SOURCE_FETCH_FAILED';
    await markExecutorFailure(incident, 'FETCHING_SOURCE', code, fetchErr.message);
    throw fetchErr;
  }

  // 5. Validate patch against fetched source
  const patch: StructuredPatch = {
    file: patchProposal.file,
    operation: patchProposal.operation || 'replace',
    old_code: patchProposal.old_code,
    new_code: patchProposal.new_code,
    reason: patchProposal.reason || incident.likely_root_cause || 'Automated incident fix',
  };

  const patchResult = validateAndApplyPatch(patch, currentSource);
  if (!patchResult.valid || !patchResult.patched_content) {
    const errMsg = patchResult.error || 'Patch validation failed: old_code not found in current source.';
    await markExecutorFailure(incident, 'FETCHING_SOURCE', 'PATCH_VALIDATION_FAILED', errMsg);
    return {
      success: false,
      incident,
      message: errMsg,
      audit_logs: await AuditLog.find({ incident_id: incident.id }).sort({ timestamp: 1 }),
    };
  }
  await createAuditRecord(incident.id, 'PATCH_VALIDATED', 'success', `Diff verified for ${patch.file}`);

  // ── Stage: CREATING_BRANCH ────────────────────────────────────────────────
  incident.status = 'CREATING_BRANCH';
  incident.executorStage = 'CREATING_BRANCH';
  await incident.save();

  // ── Stage: APPLYING_PATCH → COMMITTING → COMMIT_CREATED → CREATING_PR → PR_CREATED ─
  incident.status = 'APPLYING_PATCH';
  incident.executorStage = 'APPLYING_PATCH';
  await incident.save();

  let prResult: Awaited<ReturnType<typeof githubService.executeFixPullRequest>>;
  try {
    incident.status = 'COMMITTING';
    incident.executorStage = 'COMMITTING';
    await incident.save();

    prResult = await githubService.executeFixPullRequest(
      repoConfig,
      incident.id,
      patch.file,
      patchResult.patched_content,
      `[AI Ops Copilot] Fix incident ${incident.id}: ${incident.error_type}`,
      token
    );

    incident.status = 'PR_CREATED';
    incident.executorStage = 'PR_CREATED';
    incident.github_branch = prResult.branch;
    incident.github_pr_url = prResult.prUrl;
    incident.github_pr_number = prResult.prNumber;
    incident.commit_sha = prResult.commitSha;
    incident.patch_details = { ...patch, diff: patchResult.diff };
    await incident.save();

    await createAuditRecord(
      incident.id,
      'PR_CREATED',
      'success',
      `Created PR #${prResult.prNumber} on branch '${prResult.branch}'${prResult.isMock ? ' (MOCK MODE)' : ''}.`,
      'executor',
      prResult.prUrl
    );
  } catch (prErr: any) {
    const code = prErr.message?.split(':')[0] || 'GITHUB_PR_FAILED';
    await markExecutorFailure(incident, 'CREATING_PR', code, prErr.message);
    throw prErr;
  }

  // ── Stage: VERIFYING ──────────────────────────────────────────────────────
  incident.status = 'VERIFYING';
  incident.executorStage = 'VERIFYING';
  await incident.save();
  await createAuditRecord(incident.id, 'VERIFICATION_STARTED', 'info', `Re-analyzing: ${incident.url}`);

  const beforeHttpStatus = incident.http_status || 500;
  const beforeErrors = incident.console_errors.length + incident.network_errors.length;

  let reAnalysis: Awaited<ReturnType<typeof runWebAnalyzer>>;
  try {
    reAnalysis = await runWebAnalyzer(incident.url, incident.id);
  } catch (verifyErr: any) {
    // Verification failure doesn't necessarily mean the fix didn't work — log and flag
    await createAuditRecord(incident.id, 'VERIFICATION_ERROR', 'failed', `Web analyzer threw during re-check: ${verifyErr.message}`);
    await markExecutorFailure(incident, 'VERIFYING', 'VERIFICATION_ANALYZER_ERROR', verifyErr.message);
    throw verifyErr;
  }

  const afterHttpStatus = reAnalysis.http_status;
  const isFixed = !reAnalysis.error_detected && reAnalysis.http_status < 400;

  incident.before_after_telemetry = {
    before_http: beforeHttpStatus,
    after_http: afterHttpStatus,
    before_errors: beforeErrors + 1,
    after_errors: (reAnalysis.console_errors?.length || 0) + (reAnalysis.network_errors?.length || 0),
    verification_result: isFixed ? 'VERIFICATION_SUCCESSFUL' : 'VERIFICATION_FAILED_ERROR_PERSISTS',
  };

  if (isFixed) {
    // ── Terminal: RESOLVED ────────────────────────────────────────────────
    incident.status = 'RESOLVED';
    incident.executorStage = 'RESOLVED';
    incident.executorErrorCode = '';
    incident.executorErrorMessage = '';
    incident.resolved_at = new Date();
    incident.action_taken = `PR #${prResult.prNumber} applied on branch '${prResult.branch}'. Re-verified HTTP ${afterHttpStatus} — site healthy.`;
    await incident.save();

    await createAuditRecord(incident.id, 'VERIFICATION_PASSED', 'success', `Before: HTTP ${beforeHttpStatus} → After: HTTP ${afterHttpStatus}. Site healthy.`);
    await createAuditRecord(incident.id, 'INCIDENT_RESOLVED', 'success', `Incident ${incident.id} fully resolved and verified.`);

    // Notify Python agent service to save verified solution to Chroma RAG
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
          affected_file: patch.file,
          old_code: patch.old_code,
          new_code: patch.new_code,
          verification: incident.before_after_telemetry.verification_result,
          is_trusted: true,
        }),
      });
      await createAuditRecord(incident.id, 'RAG_KNOWLEDGE_SAVED', 'success', 'Verified solution saved to Chroma RAG memory.');
    } catch (_e) {
      console.warn('[RAG Learn] Python agent service unreachable for RAG store update.');
      await createAuditRecord(incident.id, 'RAG_KNOWLEDGE_SAVE_SKIPPED', 'info', 'Agent service unreachable — RAG update skipped.');
    }
  } else {
    // ── Terminal: FAILED or REPLAN ────────────────────────────────────────
    incident.attempt_count += 1;
    if (incident.attempt_count < MAX_REPAIR_ATTEMPTS) {
      incident.status = 'investigating';
      incident.executorStage = 'REPLAN';
      await incident.save();
      await createAuditRecord(
        incident.id,
        'REPLAN_REQUIRED',
        'info',
        `Fix attempt ${incident.attempt_count} did not resolve error. Triggering replanning loop.`
      );
    } else {
      await markExecutorFailure(
        incident,
        'VERIFYING',
        'MAX_ATTEMPTS_REACHED',
        `Maximum repair attempts (${MAX_REPAIR_ATTEMPTS}) reached. Manual SRE intervention required.`
      );
      incident.status = 'MANUAL_INTERVENTION_REQUIRED';
      await incident.save();
    }
  }

  const logs = await AuditLog.find({ incident_id: incident.id }).sort({ timestamp: 1 });
  return {
    success: isFixed,
    incident,
    message: isFixed
      ? `Incident resolved and verified (HTTP ${afterHttpStatus}).`
      : `Verification failed after patch. HTTP ${afterHttpStatus}. PR #${prResult.prNumber} created but site not healthy.`,
    pr_url: prResult.prUrl,
    audit_logs: logs,
  };
}

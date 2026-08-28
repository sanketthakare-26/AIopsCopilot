export type IncidentStatus =
  // Analysis pipeline
  | 'new'
  | 'analyzing'
  | 'classified'
  | 'investigating'
  // Approval workflow
  | 'pending_approval'
  | 'WAITING_APPROVAL'
  | 'approved'
  | 'APPROVED'
  | 'rejected'
  // Executor granular stages
  | 'executing'
  | 'VALIDATING'
  | 'FETCHING_SOURCE'
  | 'CREATING_BRANCH'
  | 'APPLYING_PATCH'
  | 'COMMITTING'
  | 'COMMIT_CREATED'
  | 'CREATING_PR'
  | 'PR_CREATED'
  | 'TESTING'
  | 'TEST_FAILED'
  | 'DEPLOYING'
  | 'VERIFYING'
  // Terminal
  | 'resolved'
  | 'RESOLVED'
  | 'failed'
  | 'FAILED'
  | 'MANUAL_INTERVENTION_REQUIRED';

export type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface ConsoleError {
  message: string;
  type?: string;
  location?: string;
  timestamp?: string;
}

export interface NetworkError {
  url: string;
  status: number;
  statusText?: string;
  method?: string;
  errorText?: string;
}

export interface AgentTraceStep {
  agent: string;
  status: string;
  timestamp: string;
  input_summary: string;
  output_summary: string;
  duration_ms: number;
  error?: string | null;
}

export interface AuditLog {
  id?: string;
  incident_id: string;
  actor: string;
  action: string;
  timestamp: string;
  status: 'success' | 'failed' | 'info';
  target?: string;
  details_summary: string;
}

export interface RetrievedIncident {
  incident_id: string;
  error_type: string;
  severity: string;
  error_description: string;
  root_cause: string;
  previous_solution: string;
  verification: string;
  affected_file?: string;
  similarity: number;
  is_trusted: boolean;
}

export interface AffectedFile {
  file: string;
  location?: string;
  intended_change?: string;
  reason?: string;
  has_patch?: boolean;
}

export interface PatchDetails {
  file?: string;
  operation?: string;
  old_code?: string;
  new_code?: string;
  diff?: string;
  reason?: string;
}

export interface FixSuggestion {
  suggested_fix?: string;
  likely_root_cause?: string;
  source_note?: string;
  patch_available?: boolean;
  patch_error_code?: string;
  steps?: string[];
  confidence_score?: number;
  risk_level?: string;
  requires_code_change?: boolean;
  files_affected?: AffectedFile[];
  verification_steps?: string[];
  patch_details?: PatchDetails;
}

export interface BeforeAfterTelemetry {
  before_http?: number;
  after_http?: number;
  before_errors?: number;
  after_errors?: number;
  verification_result?: string;
}

export interface Incident {
  id: string;
  _id?: string;
  url: string;
  project_id?: string;
  raw_alert?: any;
  page_title?: string;
  http_status?: number;
  error_detected: boolean;
  error_type?: string;
  error_category?: string;
  error_message?: string;
  error_signature?: string;
  severity?: IncidentSeverity;
  affected_page?: string;
  console_errors: ConsoleError[];
  network_errors: NetworkError[];
  screenshot_reference?: string;
  status: IncidentStatus;
  detector_result?: any;
  rag_match_found?: boolean;
  retrieved_incidents?: RetrievedIncident[];
  fix_suggestion?: FixSuggestion;
  agent_trace?: AgentTraceStep[];
  likely_root_cause?: string;
  suggested_fix?: string;
  confidence_score?: number;
  risk_level?: string;
  approval_status?: string;
  approved_by?: string;
  approved_at?: string;
  repository_config?: any;
  patch_details?: PatchDetails;
  github_branch?: string;
  github_pr_url?: string;
  github_pr_number?: number;
  commit_sha?: string;
  attempt_count?: number;
  before_after_telemetry?: BeforeAfterTelemetry;
  action_taken?: string;
  // Executor diagnostics — populated on failure
  executorErrorCode?: string;
  executorErrorMessage?: string;
  executorStage?: string;
  githubResponseStatus?: number;
  created_at: string;
  updated_at: string;
  resolved_at?: string;
}

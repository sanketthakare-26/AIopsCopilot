import { Schema, model, Document, Types } from 'mongoose';

export type IncidentStatus =
  // Analysis pipeline states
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
  // Terminal states
  | 'resolved'
  | 'RESOLVED'
  | 'failed'
  | 'FAILED'
  | 'MANUAL_INTERVENTION_REQUIRED';

export type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface IConsoleError {
  message: string;
  type?: string;
  location?: string;
  timestamp?: string;
}

export interface INetworkError {
  url: string;
  status: number;
  statusText?: string;
  method?: string;
  errorText?: string;
}

export interface IRepositoryConfig {
  provider: 'github' | 'gitlab' | 'local';
  owner: string;
  repository: string;
  branch: string;
}

export interface IPatchDetails {
  file: string;
  operation: 'replace' | 'insert' | 'delete';
  old_code: string;
  new_code: string;
  diff?: string;
  reason: string;
}

export interface IBeforeAfterTelemetry {
  before_http: number;
  after_http: number;
  before_errors: number;
  after_errors: number;
  verification_result: string;
}

export interface IIncident extends Document {
  url: string;
  /** Optional reference to MonitoredProject. When present, executor resolves
   *  GitHub credentials/repo coords from the project — never from global env. */
  project_id?: Types.ObjectId;
  raw_alert?: Record<string, any> | string;
  page_title?: string;
  http_status?: number;
  error_detected: boolean;
  error_type?: string;
  error_category?: string;
  error_message?: string;
  error_signature?: string;
  severity?: IncidentSeverity;
  affected_page?: string;
  console_errors: IConsoleError[];
  network_errors: INetworkError[];
  screenshot_reference?: string;
  status: IncidentStatus;
  detector_result?: Record<string, any>;
  rag_match_found?: boolean;
  fix_suggestion?: Record<string, any>;
  agent_trace?: Record<string, any>[];
  retrieved_incidents: any[];
  likely_root_cause?: string;
  suggested_fix?: string;
  confidence_score?: number;
  risk_level?: string;
  approval_status?: string;
  approved_by?: string;
  approved_at?: Date;
  repository_config?: IRepositoryConfig;
  patch_details?: IPatchDetails;
  github_branch?: string;
  github_pr_url?: string;
  github_pr_number?: number;
  attempt_count: number;
  before_after_telemetry?: IBeforeAfterTelemetry;
  action_taken?: string;
  created_at: Date;
  updated_at: Date;
  resolved_at?: Date;
  // Executor diagnostic fields — populated on failure for precise debugging
  executorErrorCode?: string;
  executorErrorMessage?: string;
  executorStage?: string;
  githubResponseStatus?: number;
  safeGithubResponse?: Record<string, any>;
  commit_sha?: string;
}

const ConsoleErrorSchema = new Schema<IConsoleError>(
  {
    message: { type: String, required: true },
    type: { type: String },
    location: { type: String },
    timestamp: { type: String },
  },
  { _id: false }
);

const NetworkErrorSchema = new Schema<INetworkError>(
  {
    url: { type: String, required: true },
    status: { type: Number, required: true },
    statusText: { type: String },
    method: { type: String },
    errorText: { type: String },
  },
  { _id: false }
);

const IncidentSchema = new Schema<IIncident>(
  {
    url: {
      type: String,
      required: [true, 'URL is required'],
      trim: true,
    },
    /** Optional: links this incident to a MonitoredProject for project-scoped execution */
    project_id: {
      type: Schema.Types.ObjectId,
      ref: 'MonitoredProject',
      default: null,
      index: true,
    },
    raw_alert: {
      type: Schema.Types.Mixed,
      default: {},
    },
    page_title: {
      type: String,
      default: '',
    },
    http_status: {
      type: Number,
      default: 0,
    },
    error_detected: {
      type: Boolean,
      default: false,
    },
    error_type: {
      type: String,
      default: 'none',
    },
    error_category: {
      type: String,
      default: 'unknown',
    },
    error_message: {
      type: String,
      default: '',
    },
    error_signature: {
      type: String,
      default: '',
      index: true,
    },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'low',
    },
    affected_page: {
      type: String,
      default: '',
    },
    console_errors: {
      type: [ConsoleErrorSchema],
      default: [],
    },
    network_errors: {
      type: [NetworkErrorSchema],
      default: [],
    },
    screenshot_reference: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: [
        // Analysis
        'new', 'analyzing', 'classified', 'investigating',
        // Approval
        'pending_approval', 'WAITING_APPROVAL', 'approved', 'APPROVED', 'rejected',
        // Executor stages
        'executing', 'VALIDATING', 'FETCHING_SOURCE', 'CREATING_BRANCH',
        'APPLYING_PATCH', 'COMMITTING', 'COMMIT_CREATED', 'CREATING_PR',
        'PR_CREATED', 'TESTING', 'TEST_FAILED', 'DEPLOYING', 'VERIFYING',
        // Terminal
        'resolved', 'RESOLVED', 'failed', 'FAILED', 'MANUAL_INTERVENTION_REQUIRED',
      ],
      default: 'new',
      required: true,
      index: true,
    },
    retrieved_incidents: [Schema.Types.Mixed],
    detector_result: {
      type: Schema.Types.Mixed,
      default: {},
    },
    rag_match_found: {
      type: Boolean,
      default: false,
    },
    fix_suggestion: {
      type: Schema.Types.Mixed,
      default: {},
    },
    agent_trace: {
      type: [Schema.Types.Mixed],
      default: [],
    },
    likely_root_cause: {
      type: String,
      default: '',
    },
    suggested_fix: {
      type: String,
      default: '',
    },
    confidence_score: {
      type: Number,
      default: 0,
    },
    risk_level: {
      type: String,
      default: 'low',
    },
    approval_status: {
      type: String,
      default: 'none',
    },
    approved_by: {
      type: String,
      default: '',
    },
    approved_at: {
      type: Date,
    },
    repository_config: {
      type: Schema.Types.Mixed,
      default: {
        provider: 'github',
        owner: 'devops-team',
        repository: 'ai-ops-copilot',
        branch: 'main',
      },
    },
    patch_details: {
      type: Schema.Types.Mixed,
      default: {},
    },
    github_branch: {
      type: String,
      default: '',
    },
    github_pr_url: {
      type: String,
      default: '',
    },
    github_pr_number: {
      type: Number,
      default: 0,
    },
    attempt_count: {
      type: Number,
      default: 0,
    },
    before_after_telemetry: {
      type: Schema.Types.Mixed,
      default: {},
    },
    action_taken: {
      type: String,
      default: '',
    },
    resolved_at: {
      type: Date,
    },
    // Executor diagnostic fields
    executorErrorCode: { type: String, default: '' },
    executorErrorMessage: { type: String, default: '' },
    executorStage: { type: String, default: '' },
    githubResponseStatus: { type: Number, default: 0 },
    safeGithubResponse: { type: Schema.Types.Mixed, default: {} },
    commit_sha: { type: String, default: '' },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

// Virtual for id format compatibility
IncidentSchema.set('toJSON', {
  virtuals: true,
  transform: function (_doc, ret: Record<string, any>) {
    if (ret._id) {
      ret.id = ret._id.toString();
    }
    return ret;
  },
});

export const Incident = model<IIncident>('Incident', IncidentSchema);

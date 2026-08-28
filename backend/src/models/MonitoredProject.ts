import { Schema, model, Document, Types } from 'mongoose';

/**
 * MonitoredProject — central entity linking a monitored website to its
 * GitHub repository, credential, and deployment/monitoring configuration.
 *
 * Every Incident should reference a MonitoredProject via project_id so that
 * the Executor can resolve repository coordinates and a decrypted PAT without
 * relying on any global environment-level defaults.
 */
export interface IMonitoredProject extends Document {
  name: string;                          // e.g. "Acme Marketing Site"
  url: string;                           // monitored website URL
  owner_id: string;                      // user/org identifier (for ownership checks)
  github_credential_id: Types.ObjectId;  // ref → GitHubCredential._id
  repo_owner: string;                    // GitHub account or org that owns the repo
  repo_name: string;                     // repository name
  default_branch: string;                // branch to base PRs on (default: "main")
  deploy_command?: string;               // optional post-merge deploy command
  monitoring_interval_min: number;       // how often to re-check the URL (minutes)
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

const MonitoredProjectSchema = new Schema<IMonitoredProject>(
  {
    name: {
      type: String,
      required: [true, 'Project name is required'],
      trim: true,
    },
    url: {
      type: String,
      required: [true, 'Website URL is required'],
      trim: true,
    },
    owner_id: {
      type: String,
      required: [true, 'owner_id is required'],
      index: true,
    },
    github_credential_id: {
      type: Schema.Types.ObjectId,
      ref: 'GitHubCredential',
      required: [true, 'GitHub credential reference is required'],
    },
    repo_owner: {
      type: String,
      required: [true, 'Repository owner is required'],
      trim: true,
    },
    repo_name: {
      type: String,
      required: [true, 'Repository name is required'],
      trim: true,
    },
    default_branch: {
      type: String,
      default: 'main',
      trim: true,
    },
    deploy_command: {
      type: String,
      default: '',
      trim: true,
    },
    monitoring_interval_min: {
      type: Number,
      default: 60,
      min: [1, 'Monitoring interval must be at least 1 minute'],
    },
    is_active: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

MonitoredProjectSchema.set('toJSON', {
  virtuals: true,
  transform: function (_doc, ret: Record<string, any>) {
    if (ret._id) ret.id = ret._id.toString();
    if (ret.github_credential_id) {
      ret.github_credential_id = ret.github_credential_id.toString();
    }
    return ret;
  },
});

export const MonitoredProject = model<IMonitoredProject>(
  'MonitoredProject',
  MonitoredProjectSchema
);

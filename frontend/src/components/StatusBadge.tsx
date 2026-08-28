import React from 'react';
import { IncidentStatus, IncidentSeverity } from '../types/incident';

interface StatusBadgeProps {
  status?: IncidentStatus | string;
  severity?: IncidentSeverity;
}

/** Human-readable labels for internal uppercase status codes */
const STATUS_LABELS: Partial<Record<string, string>> = {
  new: 'New',
  analyzing: 'Analyzing',
  classified: 'Classified',
  investigating: 'Investigating',
  pending_approval: 'Pending Approval',
  WAITING_APPROVAL: 'Awaiting Approval',
  approved: 'Approved',
  APPROVED: 'Approved',
  rejected: 'Rejected',
  executing: 'Executing',
  VALIDATING: 'Validating',
  FETCHING_SOURCE: 'Fetching Source',
  CREATING_BRANCH: 'Creating Branch',
  APPLYING_PATCH: 'Applying Patch',
  COMMITTING: 'Committing',
  COMMIT_CREATED: 'Commit Created',
  CREATING_PR: 'Creating PR',
  PR_CREATED: 'PR Created',
  TESTING: 'Testing',
  TEST_FAILED: 'Test Failed',
  DEPLOYING: 'Deploying',
  VERIFYING: 'Verifying',
  resolved: 'Resolved',
  RESOLVED: 'Resolved',
  failed: 'Failed',
  FAILED: 'Failed',
  MANUAL_INTERVENTION_REQUIRED: 'Manual Intervention',
};

/** Tailwind CSS classes grouped by semantic meaning */
const STATUS_STYLES: Record<string, string> = {
  // Neutral / initial
  new:      'bg-slate-500/10 text-slate-400 border-slate-500/30',
  // Analysis
  analyzing:     'bg-cyan-500/10 text-cyan-400 border-cyan-500/30 animate-pulse',
  classified:    'bg-purple-500/10 text-purple-400 border-purple-500/30',
  investigating: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30',
  // Approval
  pending_approval:  'bg-amber-500/10 text-amber-400 border-amber-500/30',
  WAITING_APPROVAL:  'bg-amber-500/10 text-amber-400 border-amber-500/30',
  approved:          'bg-teal-500/10 text-teal-400 border-teal-500/30',
  APPROVED:          'bg-teal-500/10 text-teal-400 border-teal-500/30',
  rejected:          'bg-gray-500/10 text-gray-400 border-gray-500/30',
  // Executor — in-progress (blue/cyan pulsing)
  executing:       'bg-blue-500/10 text-blue-400 border-blue-500/30 animate-pulse',
  VALIDATING:      'bg-blue-500/10 text-blue-400 border-blue-500/30 animate-pulse',
  FETCHING_SOURCE: 'bg-blue-500/10 text-blue-400 border-blue-500/30 animate-pulse',
  CREATING_BRANCH: 'bg-sky-500/10 text-sky-400 border-sky-500/30 animate-pulse',
  APPLYING_PATCH:  'bg-violet-500/10 text-violet-400 border-violet-500/30 animate-pulse',
  COMMITTING:      'bg-violet-500/10 text-violet-400 border-violet-500/30 animate-pulse',
  COMMIT_CREATED:  'bg-violet-500/10 text-violet-400 border-violet-500/30',
  CREATING_PR:     'bg-fuchsia-500/10 text-fuchsia-400 border-fuchsia-500/30 animate-pulse',
  PR_CREATED:      'bg-fuchsia-500/10 text-fuchsia-400 border-fuchsia-500/30',
  TESTING:         'bg-blue-500/10 text-blue-400 border-blue-500/30 animate-pulse',
  TEST_FAILED:     'bg-orange-500/10 text-orange-400 border-orange-500/30',
  DEPLOYING:       'bg-teal-500/10 text-teal-400 border-teal-500/30 animate-pulse',
  VERIFYING:       'bg-cyan-500/10 text-cyan-400 border-cyan-500/30 animate-pulse',
  // Terminal — success
  resolved: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  RESOLVED: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  // Terminal — failure
  failed: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
  FAILED: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
  MANUAL_INTERVENTION_REQUIRED: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
};

const DEFAULT_STYLE = 'bg-slate-500/10 text-slate-400 border-slate-500/30';

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, severity }) => {
  if (severity) {
    const severityStyles: Record<IncidentSeverity, string> = {
      low:      'bg-blue-500/10 text-blue-400 border-blue-500/30',
      medium:   'bg-amber-500/10 text-amber-400 border-amber-500/30',
      high:     'bg-orange-500/10 text-orange-400 border-orange-500/30',
      critical: 'bg-rose-500/10 text-rose-400 border-rose-500/30 animate-pulse',
    };
    return (
      <span className={`px-2.5 py-1 text-xs font-semibold rounded-full border uppercase tracking-wider ${severityStyles[severity] || severityStyles.low}`}>
        {severity}
      </span>
    );
  }

  if (status) {
    const style = STATUS_STYLES[status] || DEFAULT_STYLE;
    const label = STATUS_LABELS[status] || status.replace(/_/g, ' ');
    return (
      <span className={`px-2.5 py-1 text-xs font-medium rounded-full border tracking-wide ${style}`}>
        {label}
      </span>
    );
  }

  return null;
};

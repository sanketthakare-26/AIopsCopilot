import React from 'react';
import { IncidentStatus, IncidentSeverity } from '../types/incident';

interface StatusBadgeProps {
  status?: IncidentStatus;
  severity?: IncidentSeverity;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, severity }) => {
  if (severity) {
    const severityStyles: Record<IncidentSeverity, string> = {
      low: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
      medium: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
      high: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
      critical: 'bg-rose-500/10 text-rose-400 border-rose-500/30 border-rose-500/50 animate-pulse',
    };
    return (
      <span className={`px-2.5 py-1 text-xs font-semibold rounded-full border uppercase tracking-wider ${severityStyles[severity] || severityStyles.low}`}>
        {severity}
      </span>
    );
  }

  if (status) {
    const statusStyles: Record<IncidentStatus, string> = {
      new: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
      analyzing: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30 animate-pulse',
      classified: 'bg-purple-500/10 text-purple-400 border-purple-500/30',
      investigating: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30',
      pending_approval: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
      approved: 'bg-teal-500/10 text-teal-400 border-teal-500/30',
      executing: 'bg-blue-500/10 text-blue-400 border-blue-500/30 animate-spin-slow',
      resolved: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
      rejected: 'bg-gray-500/10 text-gray-400 border-gray-500/30',
      failed: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
    };
    return (
      <span className={`px-2.5 py-1 text-xs font-medium rounded-full border tracking-wide capitalize ${statusStyles[status] || statusStyles.new}`}>
        {status.replace('_', ' ')}
      </span>
    );
  }

  return null;
};

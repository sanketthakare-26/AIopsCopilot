import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { StatusBadge } from '../components/StatusBadge';
import { Incident } from '../types/incident';
import { ShieldAlert, Eye, ChevronLeft, ChevronRight, Filter } from 'lucide-react';

interface IncidentListProps {
  onSelectIncident: (incidentId: string) => void;
}

export const IncidentList: React.FC<IncidentListProps> = ({ onSelectIncident }) => {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<string>('');

  const fetchIncidents = async () => {
    setLoading(true);
    try {
      let query = `/api/incidents?page=${page}&limit=10`;
      if (statusFilter) query += `&status=${statusFilter}`;
      if (severityFilter) query += `&severity=${severityFilter}`;

      const res = await axios.get(query);
      if (res.data.success) {
        setIncidents(res.data.incidents);
        setTotalPages(res.data.pagination.pages);
      }
    } catch (err) {
      console.error('Failed to fetch incident list:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIncidents();
  }, [page, statusFilter, severityFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-cyan-400" />
            Incident Repository
          </h2>
          <p className="text-xs text-slate-400 mt-1">Browse, filter, and inspect recorded web alerts and analysis results.</p>
        </div>

        {/* Filter Controls */}
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-400">
            <Filter className="w-3.5 h-3.5" />
            <span>Filter:</span>
          </div>

          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="bg-slate-900 border border-slate-800 text-slate-300 text-xs rounded-xl px-3 py-2 focus:outline-none focus:border-cyan-500"
          >
            <option value="">All Statuses</option>
            <option value="new">New</option>
            <option value="analyzing">Analyzing</option>
            <option value="classified">Classified</option>
            <option value="investigating">Investigating</option>
            <option value="resolved">Resolved</option>
            <option value="failed">Failed</option>
          </select>

          <select
            value={severityFilter}
            onChange={(e) => { setSeverityFilter(e.target.value); setPage(1); }}
            className="bg-slate-900 border border-slate-800 text-slate-300 text-xs rounded-xl px-3 py-2 focus:outline-none focus:border-cyan-500"
          >
            <option value="">All Severities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
        </div>
      </div>

      <div className="glass-panel rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-4">
        {loading ? (
          <div className="py-12 text-center text-slate-500 text-sm">Loading incident repository...</div>
        ) : incidents.length === 0 ? (
          <div className="py-12 text-center text-slate-500 text-sm">
            No matching incidents found for the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="bg-slate-950/60 text-xs font-semibold text-slate-400 uppercase border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3">Incident ID</th>
                  <th className="px-4 py-3">Target URL</th>
                  <th className="px-4 py-3">Error Type</th>
                  <th className="px-4 py-3">HTTP</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {incidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-slate-400">{inc.id}</td>
                    <td className="px-4 py-3 font-mono text-xs text-cyan-400 truncate max-w-[220px]">{inc.url}</td>
                    <td className="px-4 py-3 text-xs capitalize">{inc.error_type || 'none'}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-400">{inc.http_status || '-'}</td>
                    <td className="px-4 py-3"><StatusBadge severity={inc.severity} /></td>
                    <td className="px-4 py-3"><StatusBadge status={inc.status} /></td>
                    <td className="px-4 py-3 text-xs text-slate-500">{new Date(inc.created_at).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => onSelectIncident(inc.id)}
                        className="px-3 py-1 bg-slate-800 hover:bg-cyan-600/20 text-slate-300 hover:text-cyan-400 border border-slate-700 hover:border-cyan-500/50 rounded-lg text-xs font-medium transition-all inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-800 text-xs text-slate-400">
          <div>Page {page} of {totalPages}</div>
          <div className="flex items-center space-x-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              className="p-2 bg-slate-900 border border-slate-800 rounded-lg hover:border-slate-700 disabled:opacity-40 transition-all"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
              className="p-2 bg-slate-900 border border-slate-800 rounded-lg hover:border-slate-700 disabled:opacity-40 transition-all"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

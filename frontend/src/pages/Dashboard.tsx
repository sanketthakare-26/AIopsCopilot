import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { UrlSubmitForm } from '../components/UrlSubmitForm';
import { StatusBadge } from '../components/StatusBadge';
import { Incident } from '../types/incident';
import { AlertTriangle, ShieldCheck, Activity, Eye, RefreshCw } from 'lucide-react';

interface DashboardProps {
  onSelectIncident: (incidentId: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ onSelectIncident }) => {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchIncidents = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/incidents?limit=5');
      if (res.data.success) {
        setIncidents(res.data.incidents);
      }
    } catch (err) {
      console.error('Failed to fetch dashboard incidents:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIncidents();
  }, []);

  const totalIncidents = incidents.length;
  const criticalCount = incidents.filter(i => i.severity === 'high' || i.severity === 'critical').length;
  const activeCount = incidents.filter(i => i.status !== 'resolved').length;

  return (
    <div className="space-y-8">
      {/* Metric Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="glass-panel p-5 rounded-2xl border border-slate-800 bg-slate-900/60 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 font-medium uppercase tracking-wider">Total Detected</p>
            <h3 className="text-3xl font-bold text-slate-100 mt-1">{totalIncidents}</h3>
          </div>
          <div className="p-3 bg-cyan-500/10 border border-cyan-500/30 rounded-xl text-cyan-400">
            <Activity className="w-6 h-6" />
          </div>
        </div>

        <div className="glass-panel p-5 rounded-2xl border border-slate-800 bg-slate-900/60 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 font-medium uppercase tracking-wider">Active Analysis</p>
            <h3 className="text-3xl font-bold text-slate-100 mt-1">{activeCount}</h3>
          </div>
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400">
            <AlertTriangle className="w-6 h-6" />
          </div>
        </div>

        <div className="glass-panel p-5 rounded-2xl border border-slate-800 bg-slate-900/60 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 font-medium uppercase tracking-wider">High / Critical</p>
            <h3 className="text-3xl font-bold text-rose-400 mt-1">{criticalCount}</h3>
          </div>
          <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* URL Submission Component */}
      <UrlSubmitForm onIncidentCreated={() => fetchIncidents()} />

      {/* Recent Activity Table */}
      <div className="glass-panel rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-100">Recent Incident Alerts</h3>
          <button
            onClick={fetchIncidents}
            className="p-2 text-slate-400 hover:text-cyan-400 hover:bg-slate-800/50 rounded-lg transition-all"
            title="Refresh list"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-8 text-center text-slate-500 text-sm">Loading recent incidents...</div>
        ) : incidents.length === 0 ? (
          <div className="py-8 text-center text-slate-500 text-sm">
            No incidents detected yet. Submit a URL above to begin.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="bg-slate-950/60 text-xs font-semibold text-slate-400 uppercase border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3">Incident ID</th>
                  <th className="px-4 py-3">URL</th>
                  <th className="px-4 py-3">Error Type</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {incidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-slate-400">{inc.id.substring(0, 8)}...</td>
                    <td className="px-4 py-3 font-mono text-xs text-cyan-400 truncate max-w-[200px]">{inc.url}</td>
                    <td className="px-4 py-3 text-xs capitalize">{inc.error_type || 'none'}</td>
                    <td className="px-4 py-3"><StatusBadge severity={inc.severity} /></td>
                    <td className="px-4 py-3"><StatusBadge status={inc.status} /></td>
                    <td className="px-4 py-3 text-xs text-slate-500">{new Date(inc.created_at).toLocaleTimeString()}</td>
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
      </div>
    </div>
  );
};

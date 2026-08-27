import React, { useState } from 'react';
import axios from 'axios';
import { Search, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Incident } from '../types/incident';

interface UrlSubmitFormProps {
  onIncidentCreated?: (incident: Incident) => void;
}

export const UrlSubmitForm: React.FC<UrlSubmitFormProps> = ({ onIncidentCreated }) => {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSubmittedIncident, setLastSubmittedIncident] = useState<Incident | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setError('Please enter a website URL.');
      return;
    }

    setLoading(true);
    setError(null);
    setLastSubmittedIncident(null);

    try {
      const response = await axios.post('/api/alerts', { url: url.trim() });
      if (response.data.success) {
        const incident: Incident = response.data.data;
        setLastSubmittedIncident(incident);
        if (onIncidentCreated) {
          onIncidentCreated(incident);
        }
      } else {
        setError(response.data.error || 'Failed to analyze website.');
      }
    } catch (err: any) {
      setError(
        err.response?.data?.error || err.message || 'An unexpected error occurred during submission.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/60 shadow-xl">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
          <Search className="w-5 h-5 text-cyan-400" />
          Trigger Incident Web Analysis
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Submit any website URL. Playwright Web Analyzer will inspect response codes, DOM text, browser console, and network errors.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              disabled={loading}
              className="w-full px-4 py-3 bg-slate-950/80 border border-slate-800 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 font-mono text-sm transition-all"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-3 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:opacity-50 text-white font-medium rounded-xl flex items-center justify-center space-x-2 transition-all shadow-lg shadow-cyan-950/50 min-w-[160px]"
          >
            {loading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Analyzing...</span>
              </>
            ) : (
              <>
                <span>Analyze Website</span>
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl flex items-center space-x-2 text-rose-400 text-sm">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {lastSubmittedIncident && (
          <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl space-y-2">
            <div className="flex items-center space-x-2 text-emerald-400 font-medium text-sm">
              <CheckCircle2 className="w-4 h-4" />
              <span>Web Analysis Completed Successfully</span>
            </div>
            <div className="text-xs text-slate-300 font-mono space-y-1 pl-6">
              <div><span className="text-slate-500">Incident ID:</span> {lastSubmittedIncident.id}</div>
              <div><span className="text-slate-500">Target URL:</span> {lastSubmittedIncident.url}</div>
              <div><span className="text-slate-500">Status:</span> <span className="text-cyan-400 capitalize">{lastSubmittedIncident.status}</span></div>
              <div><span className="text-slate-500">HTTP Status:</span> {lastSubmittedIncident.http_status || 'N/A'}</div>
              <div><span className="text-slate-500">Error Signature:</span> {lastSubmittedIncident.error_signature || 'None'}</div>
            </div>
          </div>
        )}
      </form>
    </div>
  );
};

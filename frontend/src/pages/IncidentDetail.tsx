import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { StatusBadge } from '../components/StatusBadge';
import { Incident, AuditLog as AuditLogType } from '../types/incident';
import {
  ArrowLeft, Globe, Hash, Terminal, WifiOff, Camera, AlertCircle,
  Cpu, Database, Sparkles, Wrench, ShieldCheck, CheckCircle2,
  Clock, FileCode, Layers, Search, GitPullRequest, GitBranch,
  XCircle, CheckCircle, ListChecks, AlertTriangle
} from 'lucide-react';

interface IncidentDetailProps {
  incidentId: string;
  onBack: () => void;
}

export const IncidentDetail: React.FC<IncidentDetailProps> = ({ incidentId, onBack }) => {
  const [incident, setIncident] = useState<Incident | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogType[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'agent_timeline' | 'code_diff' | 'audit_logs' | 'overview' | 'console' | 'network' | 'screenshot'>('agent_timeline');

  const fetchDetail = async () => {
    try {
      const [res, auditRes] = await Promise.all([
        axios.get(`/api/incidents/${incidentId}`),
        axios.get(`/api/incidents/${incidentId}/audit-logs`).catch(() => ({ data: { success: false, audit_logs: [] } })),
      ]);

      if (res.data.success) {
        setIncident(res.data.data);
      } else {
        setError('Failed to load incident details.');
      }

      if (auditRes.data && auditRes.data.success) {
        setAuditLogs(auditRes.data.audit_logs || []);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Error retrieving incident detail.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail();
    // Poll incident state every 4 seconds if actively analyzing/executing
    const interval = setInterval(() => {
      fetchDetail();
    }, 4000);
    return () => clearInterval(interval);
  }, [incidentId]);

  const handleApprove = async () => {
    if (!incident) return;
    setActionLoading(true);
    try {
      const res = await axios.post(`/api/incidents/${incident.id}/approve`, { approved_by: 'devops_engineer' });
      if (res.data.success) {
        fetchDetail();
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to approve incident.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async () => {
    if (!incident) return;
    setActionLoading(true);
    try {
      const res = await axios.post(`/api/incidents/${incident.id}/reject`, { approved_by: 'devops_engineer' });
      if (res.data.success) {
        fetchDetail();
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to reject incident.');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 text-center text-slate-400 space-y-3">
        <div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
        <p className="text-sm font-mono">Fetching multi-agent telemetry and RAG memory state...</p>
      </div>
    );
  }

  if (error || !incident) {
    return (
      <div className="glass-panel p-8 rounded-2xl border border-rose-500/30 bg-rose-950/10 space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center space-x-3 text-rose-400">
          <AlertCircle className="w-6 h-6" />
          <h3 className="text-lg font-bold">Error Loading Incident</h3>
        </div>
        <p className="text-sm text-slate-300">{error || 'Incident record missing.'}</p>
        <button
          onClick={onBack}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm rounded-xl transition-all"
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  const isRagMatch = incident.rag_match_found;
  const confidenceScore = incident.confidence_score || 0;
  const fixSuggestion = incident.fix_suggestion || {};
  const patchDetails = incident.patch_details || {};
  const telemetry = incident.before_after_telemetry || {};

  return (
    <div className="space-y-6">
      {/* Top Bar Navigation */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="inline-flex items-center space-x-2 text-slate-400 hover:text-cyan-400 text-sm font-medium transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to List</span>
        </button>

        <div className="flex items-center space-x-3">
          <StatusBadge severity={incident.severity} />
          <StatusBadge status={incident.status} />
        </div>
      </div>

      {/* Incident Header Card */}
      <div className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/70 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-xs font-mono text-slate-500 mb-1">
              <span>INCIDENT ID:</span>
              <span className="text-slate-300 font-bold">{incident.id}</span>
            </div>
            <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2 truncate">
              <Globe className="w-5 h-5 text-cyan-400 flex-shrink-0" />
              <span className="truncate">{incident.url}</span>
            </h2>
            {incident.page_title && (
              <p className="text-xs text-slate-400 mt-1 font-medium">Page Title: &quot;{incident.page_title}&quot;</p>
            )}
          </div>

          <div className="flex items-center space-x-4 bg-slate-950/80 px-4 py-3 rounded-xl border border-slate-800/80 text-xs font-mono">
            <div>
              <span className="text-slate-500 block">HTTP STATUS</span>
              <span className={`font-bold text-sm ${incident.http_status && incident.http_status >= 400 ? 'text-rose-400' : 'text-emerald-400'}`}>
                {incident.http_status || 'N/A'}
              </span>
            </div>
            <div className="h-6 w-px bg-slate-800"></div>
            <div>
              <span className="text-slate-500 block">CONFIDENCE</span>
              <span className="font-bold text-sm text-cyan-400">
                {confidenceScore}%
              </span>
            </div>
          </div>
        </div>

        {/* Error Signature Strip */}
        {incident.error_signature && (
          <div className="p-3 bg-slate-950/90 border border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono">
            <div className="flex items-center space-x-2 text-slate-400">
              <Hash className="w-4 h-4 text-cyan-400" />
              <span>SHA-256 ERROR SIGNATURE:</span>
            </div>
            <div className="text-cyan-300 font-semibold truncate bg-cyan-950/40 px-3 py-1 rounded border border-cyan-800/40">
              {incident.error_signature}
            </div>
          </div>
        )}
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-800 space-x-4 text-sm font-medium overflow-x-auto">
        <button
          onClick={() => setActiveTab('agent_timeline')}
          className={`pb-3 px-1 border-b-2 flex items-center space-x-2 transition-colors whitespace-nowrap ${
            activeTab === 'agent_timeline'
              ? 'border-cyan-400 text-cyan-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Cpu className="w-4 h-4" />
          <span>Agent Execution Timeline</span>
        </button>
        <button
          onClick={() => setActiveTab('code_diff')}
          className={`pb-3 px-1 border-b-2 flex items-center space-x-2 transition-colors whitespace-nowrap ${
            activeTab === 'code_diff'
              ? 'border-cyan-400 text-cyan-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileCode className="w-4 h-4" />
          <span>Code Diff & Patch</span>
        </button>
        <button
          onClick={() => setActiveTab('audit_logs')}
          className={`pb-3 px-1 border-b-2 flex items-center space-x-2 transition-colors whitespace-nowrap ${
            activeTab === 'audit_logs'
              ? 'border-cyan-400 text-cyan-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <ListChecks className="w-4 h-4" />
          <span>Audit Log ({auditLogs.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('overview')}
          className={`pb-3 px-1 border-b-2 flex items-center space-x-2 transition-colors whitespace-nowrap ${
            activeTab === 'overview'
              ? 'border-cyan-400 text-cyan-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <AlertCircle className="w-4 h-4" />
          <span>Telemetry</span>
        </button>
        <button
          onClick={() => setActiveTab('console')}
          className={`pb-3 px-1 border-b-2 flex items-center space-x-2 transition-colors whitespace-nowrap ${
            activeTab === 'console'
              ? 'border-cyan-400 text-cyan-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Terminal className="w-4 h-4" />
          <span>Console ({incident.console_errors?.length || 0})</span>
        </button>
        <button
          onClick={() => setActiveTab('screenshot')}
          className={`pb-3 px-1 border-b-2 flex items-center space-x-2 transition-colors whitespace-nowrap ${
            activeTab === 'screenshot'
              ? 'border-cyan-400 text-cyan-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Camera className="w-4 h-4" />
          <span>Screenshot</span>
        </button>
      </div>

      {/* HUMAN APPROVAL ACTION BANNER */}
      {(incident.status === 'pending_approval' || incident.status === 'WAITING_APPROVAL') && (
        <div className="glass-panel p-6 rounded-2xl border border-amber-500/50 bg-amber-950/20 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2 text-amber-400 font-bold text-base">
              <Clock className="w-5 h-5 animate-pulse" />
              <span>HUMAN APPROVAL REQUIRED</span>
            </div>
            <p className="text-xs text-slate-300">
              The AI Fix-Suggester has generated a remediation proposal with <span className="text-cyan-400 font-mono font-bold">{confidenceScore}% confidence</span>.
              {fixSuggestion.patch_available
                ? <> A <span className="text-emerald-400 font-semibold">real code patch</span> has been generated from the actual source file. Review the diff below and approve.</>  
                : <> <span className="text-amber-400 font-semibold">Note:</span> No deterministic patch is available ({fixSuggestion.patch_error_code || 'unknown reason'}). Approving will mark this for manual SRE follow-up.</>}
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <button
              disabled={actionLoading}
              onClick={handleReject}
              className="px-5 py-2.5 bg-slate-800 hover:bg-rose-950/60 text-rose-300 hover:text-rose-200 border border-rose-500/30 font-semibold rounded-xl text-sm transition-all flex items-center space-x-2 disabled:opacity-50"
            >
              <XCircle className="w-4 h-4" />
              <span>DECLINE</span>
            </button>
            <button
              disabled={actionLoading}
              onClick={handleApprove}
              className="px-6 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold rounded-xl text-sm transition-all shadow-lg shadow-emerald-950/50 flex items-center space-x-2 disabled:opacity-50"
            >
              <CheckCircle className="w-4 h-4" />
              <span>APPROVE REMEDIATION</span>
            </button>
          </div>
        </div>
      )}

      {/* EXECUTOR FAILURE DIAGNOSTIC CARD */}
      {(incident.status === 'FAILED' || incident.status === 'failed' || incident.status === 'MANUAL_INTERVENTION_REQUIRED') && incident.executorErrorCode && (
        <div className="glass-panel p-6 rounded-2xl border border-rose-500/50 bg-rose-950/10 space-y-4">
          <div className="flex items-start space-x-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 mt-0.5 flex-shrink-0" />
            <div className="space-y-1 flex-1">
              <h3 className="font-bold text-rose-300 text-base">Executor Failure Diagnostic</h3>
              <p className="text-xs text-slate-400">
                The executor stopped at stage <span className="text-amber-400 font-mono font-semibold">{incident.executorStage}</span>.
                Review the details below to understand what prevented automated remediation.
              </p>
            </div>
            <span className="px-2.5 py-1 bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-mono rounded-full whitespace-nowrap">
              {incident.executorErrorCode}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
            <div className="p-4 bg-slate-950 rounded-xl border border-rose-500/20 space-y-2">
              <span className="text-slate-500 uppercase tracking-wider block">Stage Failed</span>
              <span className="text-amber-300 font-bold">{incident.executorStage || '—'}</span>
            </div>
            <div className="p-4 bg-slate-950 rounded-xl border border-rose-500/20 space-y-2">
              <span className="text-slate-500 uppercase tracking-wider block">Error Code</span>
              <span className="text-rose-300 font-bold">{incident.executorErrorCode || '—'}</span>
            </div>
          </div>

          <div className="p-4 bg-slate-950 rounded-xl border border-rose-500/20 space-y-1 font-mono text-xs">
            <span className="text-slate-500 uppercase tracking-wider block">Error Details</span>
            <p className="text-rose-200 leading-relaxed">{incident.executorErrorMessage || 'No additional details available.'}</p>
          </div>

          <div className="p-3 bg-amber-950/20 border border-amber-500/20 rounded-xl text-xs text-amber-300">
            <strong>Recommended Action:</strong> Review the audit log tab for the full execution trace. Fix the underlying configuration (GitHub credentials, repository structure, or patch) and re-submit the incident.
          </div>
        </div>
      )}

      {/* AGENT TIMELINE TAB */}
      {activeTab === 'agent_timeline' && (
        <div className="space-y-6">
          {/* Agent Workflow Stepper */}
          <div className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/60">
            <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-6">
              LangGraph Agent Pipeline Execution
            </h3>
            
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4 relative">
              <div className="bg-slate-950/80 p-4 rounded-xl border border-cyan-500/30 space-y-2">
                <div className="flex items-center justify-between text-xs text-cyan-400 font-mono">
                  <span className="flex items-center gap-1"><Cpu className="w-3.5 h-3.5" /> DETECTOR</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                </div>
                <p className="text-xs font-bold text-slate-200">{incident.error_type || 'Error Detected'}</p>
                <p className="text-[11px] text-slate-400 capitalize">Severity: {incident.severity || 'low'}</p>
              </div>

              <div className="bg-slate-950/80 p-4 rounded-xl border border-indigo-500/30 space-y-2">
                <div className="flex items-center justify-between text-xs text-indigo-400 font-mono">
                  <span className="flex items-center gap-1"><Search className="w-3.5 h-3.5" /> ROOT CAUSE</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                </div>
                <p className="text-xs font-bold text-slate-200 line-clamp-1">{incident.likely_root_cause || 'Diagnosed'}</p>
                <p className="text-[11px] text-slate-400">Similarity Evaluated</p>
              </div>

              <div className={`bg-slate-950/80 p-4 rounded-xl border space-y-2 ${isRagMatch ? 'border-emerald-500/40 bg-emerald-950/10' : 'border-purple-500/40 bg-purple-950/10'}`}>
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className={`flex items-center gap-1 ${isRagMatch ? 'text-emerald-400' : 'text-purple-400'}`}>
                    {isRagMatch ? <Database className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {isRagMatch ? 'CHROMA RAG' : 'EXTERNAL LLM'}
                  </span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                </div>
                <p className="text-xs font-bold text-slate-200">
                  {isRagMatch ? 'Known Error Match' : 'New Error Fallback'}
                </p>
                <p className="text-[11px] text-slate-400 font-mono">
                  Score: {incident.retrieved_incidents && incident.retrieved_incidents[0] ? `${(incident.retrieved_incidents[0].similarity * 100).toFixed(1)}%` : 'N/A'}
                </p>
              </div>

              <div className="bg-slate-950/80 p-4 rounded-xl border border-amber-500/30 space-y-2">
                <div className="flex items-center justify-between text-xs text-amber-400 font-mono">
                  <span className="flex items-center gap-1"><Wrench className="w-3.5 h-3.5" /> FIX SUGGESTER</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                </div>
                <p className="text-xs font-bold text-slate-200 line-clamp-1">Remediation Plan</p>
                <p className="text-[11px] text-slate-400">Risk: {incident.risk_level || 'low'}</p>
              </div>

              <div className={`bg-slate-950/80 p-4 rounded-xl border space-y-2 ${
                incident.status === 'RESOLVED' || incident.status === 'resolved'
                  ? 'border-emerald-500/40'
                  : incident.status === 'FAILED' || incident.status === 'failed' || incident.status === 'MANUAL_INTERVENTION_REQUIRED'
                  ? 'border-rose-500/40 bg-rose-950/10'
                  : ['executing','VALIDATING','FETCHING_SOURCE','CREATING_BRANCH','APPLYING_PATCH','COMMITTING','COMMIT_CREATED','CREATING_PR','PR_CREATED','TESTING','DEPLOYING','VERIFYING'].includes(incident.status)
                  ? 'border-blue-500/40 bg-blue-950/10'
                  : 'border-slate-700'
              }`}>
                <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
                  <span className="flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> EXECUTOR</span>
                  {incident.status === 'RESOLVED' || incident.status === 'resolved' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : incident.status === 'FAILED' || incident.status === 'failed' || incident.status === 'MANUAL_INTERVENTION_REQUIRED' ? (
                    <XCircle className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Clock className="w-4 h-4 text-blue-400 animate-pulse" />
                  )}
                </div>
                <p className="text-xs font-bold text-slate-300 uppercase">{incident.status.replace(/_/g, ' ')}</p>
                <p className="text-[11px] text-slate-500">
                  {incident.github_pr_url ? `PR #${incident.github_pr_number || 1}` : incident.executorStage || 'Awaiting Approval'}
                </p>
              </div>
            </div>
          </div>

          {/* GitHub PR & Execution Status Card (If Executed/Approved) */}
          {incident.github_pr_url && (
            <div className="glass-panel p-6 rounded-2xl border border-cyan-500/40 bg-cyan-950/20 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center space-x-3 text-cyan-400">
                  <GitPullRequest className="w-6 h-6" />
                  <div>
                    <h3 className="font-bold text-base text-slate-100">GitHub Pull Request Created</h3>
                    <p className="text-xs text-slate-300 font-mono">Branch: <span className="text-cyan-300 font-bold">{incident.github_branch}</span></p>
                  </div>
                </div>
                <a
                  href={incident.github_pr_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white font-medium rounded-xl text-xs transition-all inline-flex items-center gap-2 self-start sm:self-auto"
                >
                  <span>View PR on GitHub</span>
                  <GitBranch className="w-4 h-4" />
                </a>
              </div>
            </div>
          )}

          {/* Post-Fix Verification Comparison Card */}
          {telemetry.verification_result && (
            <div className="glass-panel p-6 rounded-2xl border border-emerald-500/40 bg-emerald-950/10 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  Post-Fix Website Re-Verification
                </h3>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-xs font-mono font-bold">
                  {telemetry.verification_result}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs font-mono text-center">
                <div className="p-4 bg-slate-950/80 rounded-xl border border-rose-500/30">
                  <span className="text-slate-500 block mb-1">BEFORE REMEDIATION</span>
                  <span className="text-xl font-bold text-rose-400">HTTP {telemetry.before_http || 500}</span>
                </div>
                <div className="p-4 bg-slate-950/80 rounded-xl border border-emerald-500/30">
                  <span className="text-slate-500 block mb-1">AFTER REMEDIATION</span>
                  <span className="text-xl font-bold text-emerald-400">HTTP {telemetry.after_http || 200}</span>
                </div>
              </div>
            </div>
          )}

          {/* Root Cause & Remediation Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                  <Search className="w-5 h-5 text-indigo-400" />
                  Root Cause Diagnosis
                </h3>

                {isRagMatch ? (
                  <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-mono">
                    RAG KNOWN MATCH (≥85%)
                  </span>
                ) : (
                  <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/30 font-mono">
                    NEW ERROR (EXTERNAL AI)
                  </span>
                )}
              </div>

              <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <span className="text-xs font-mono text-slate-500 block uppercase">Diagnosed Root Cause</span>
                <p className="text-sm font-medium text-slate-200 leading-relaxed">
                  {incident.likely_root_cause || 'No root cause diagnosis generated.'}
                </p>
              </div>

              {/* RAG Top 3 Matches */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                  <Database className="w-4 h-4 text-cyan-400" />
                  Top 3 Historical Chroma RAG Matches
                </h4>

                {!incident.retrieved_incidents || incident.retrieved_incidents.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">No historical matches returned from vector memory.</p>
                ) : (
                  <div className="space-y-2">
                    {incident.retrieved_incidents.map((match, idx) => (
                      <div key={idx} className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl text-xs space-y-1.5">
                        <div className="flex items-center justify-between font-mono">
                          <span className="text-cyan-400 font-medium">{match.incident_id} — {match.error_type}</span>
                          <span className="text-emerald-400 font-bold">{(match.similarity * 100).toFixed(1)}% match</span>
                        </div>
                        <p className="text-slate-300 text-[11px] line-clamp-2">{match.root_cause}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                  <Wrench className="w-5 h-5 text-amber-400" />
                  Proposed Remediation Plan
                </h3>

                <span className="text-xs font-mono text-slate-400 bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-800">
                  Risk Level: <span className="text-amber-400 uppercase font-bold">{incident.risk_level || 'low'}</span>
                </span>
              </div>

              <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <span className="text-xs font-mono text-slate-500 block uppercase">Suggested Solution</span>
                <p className="text-sm font-medium text-slate-200 leading-relaxed">
                  {incident.suggested_fix || 'No fix proposal generated.'}
                </p>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                  <FileCode className="w-4 h-4 text-cyan-400" />
                  Target Code Files Identified
                </h4>

                {fixSuggestion.files_affected && fixSuggestion.files_affected.length > 0 ? (
                  <div className="space-y-2 font-mono text-xs">
                    {fixSuggestion.files_affected.map((item, idx) => (
                      <div key={idx} className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-1">
                        <div className="text-cyan-400 font-semibold">{item.file}</div>
                        {item.intended_change && <p className="text-slate-300 text-[11px]">{item.intended_change}</p>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 py-2">No code changes identified.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CODE DIFF & PATCH TAB */}
      {activeTab === 'code_diff' && (
        <div className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <FileCode className="w-5 h-5 text-cyan-400" />
              Structured Code Patch &amp; Unified Diff
            </h3>
            {fixSuggestion.patch_available !== undefined && (
              <span className={`px-2.5 py-1 text-xs font-mono rounded-full border ${
                fixSuggestion.patch_available
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
              }`}>
                {fixSuggestion.patch_available ? '✓ REAL PATCH AVAILABLE' : '⚠ NO PATCH GENERATED'}
              </span>
            )}
          </div>

          {/* Patch error explanation */}
          {!fixSuggestion.patch_available && fixSuggestion.patch_error_code && (
            <div className="p-3 bg-amber-950/20 border border-amber-500/30 rounded-xl flex items-start gap-2 text-xs">
              <AlertTriangle className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
              <div>
                <span className="text-amber-300 font-semibold font-mono">{fixSuggestion.patch_error_code}</span>
                <p className="text-slate-400 mt-0.5">
                  {fixSuggestion.patch_error_code === 'NO_PROJECT_ID_FOR_GITHUB_FETCH'
                    ? 'No project is linked to this incident. Link a MonitoredProject with GitHub credentials to enable real patch generation.'
                    : fixSuggestion.patch_error_code === 'GITHUB_NOT_CONFIGURED'
                    ? 'The GitHub token is not configured for the linked project. Add a valid Personal Access Token in Project Settings.'
                    : fixSuggestion.patch_error_code === 'SOURCE_FILE_NOT_FOUND'
                    ? 'The target source file was not found in the repository. Verify the repository path and branch configuration.'
                    : fixSuggestion.patch_error_code === 'LLM_NO_PATCH_METHOD'
                    ? 'The configured LLM provider does not support patch generation yet.'
                    : fixSuggestion.patch_error_code === 'PATCH_OLD_CODE_NOT_FOUND_IN_SOURCE'
                    ? 'The AI-generated patch references code that no longer exists in the source file. The file may have been modified.'
                    : 'Patch generation was blocked. Review the error code above for details.'}
                </p>
              </div>
            </div>
          )}

          <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3 font-mono text-xs">
            <div className="flex items-center justify-between text-slate-400">
              <span>TARGET FILE: <strong className="text-cyan-400">{(fixSuggestion.patch_details?.file || patchDetails.file) || 'Not determined'}</strong></span>
              <span className="uppercase text-amber-400">{(fixSuggestion.patch_details?.operation || patchDetails.operation) || 'REPLACE'}</span>
            </div>

            {(fixSuggestion.patch_details?.diff || patchDetails.diff) ? (
              <pre className="p-4 bg-slate-900 rounded-lg text-slate-300 overflow-x-auto text-[11px] whitespace-pre">
                {fixSuggestion.patch_details?.diff || patchDetails.diff}
              </pre>
            ) : (fixSuggestion.patch_details?.old_code || patchDetails.old_code) ? (
              <div className="space-y-2">
                <div>
                  <span className="text-rose-400 block text-[10px]">OLD CODE (lines to replace):</span>
                  <pre className="p-3 bg-rose-950/30 text-rose-300 border border-rose-500/20 rounded-lg overflow-x-auto">
                    {fixSuggestion.patch_details?.old_code || patchDetails.old_code}
                  </pre>
                </div>
                <div>
                  <span className="text-emerald-400 block text-[10px]">NEW CODE (replacement):</span>
                  <pre className="p-3 bg-emerald-950/30 text-emerald-300 border border-emerald-500/20 rounded-lg overflow-x-auto">
                    {fixSuggestion.patch_details?.new_code || patchDetails.new_code}
                  </pre>
                </div>
              </div>
            ) : (
              <p className="text-slate-500 text-center py-4">
                {fixSuggestion.patch_available === false
                  ? 'No code patch was generated. See the error above for details.'
                  : 'No diff data available yet. The patch will appear here once the Fix-Suggester agent completes.'}
              </p>
            )}
          </div>
        </div>
      )}

      {/* AUDIT LOG TAB */}
      {activeTab === 'audit_logs' && (
        <div className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-4">
          <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
            <ListChecks className="w-5 h-5 text-cyan-400" />
            Audit Trail & Execution Records
          </h3>

          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No audit events recorded yet.</p>
          ) : (
            <div className="space-y-2 font-mono text-xs">
              {auditLogs.map((log, idx) => (
                <div key={idx} className={`p-3 bg-slate-950 border rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  log.status === 'failed' ? 'border-rose-500/30' : log.status === 'success' ? 'border-slate-800' : 'border-slate-800'
                }`}>
                  <div className="space-y-0.5">
                    <div className="flex items-center space-x-2">
                      <span className={`font-bold ${
                        log.status === 'failed' ? 'text-rose-400' : log.status === 'success' ? 'text-cyan-400' : 'text-slate-400'
                      }`}>{log.action}</span>
                      <span className="text-[10px] text-slate-500">by {log.actor}</span>
                    </div>
                    <p className="text-slate-300 text-[11px]">{log.details_summary}</p>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase border ${
                      log.status === 'failed'
                        ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                        : log.status === 'success'
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                        : 'bg-slate-500/10 text-slate-400 border-slate-500/30'
                    }`}>{log.status}</span>
                    <span className="text-[10px] text-slate-500">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Telemetry Tab */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-4">
            <h3 className="text-md font-semibold text-slate-200">Error Classification</h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between py-2 border-b border-slate-800/60">
                <span className="text-slate-400">Error Type:</span>
                <span className="font-mono text-cyan-400 font-medium">{incident.error_type || 'none'}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-800/60">
                <span className="text-slate-400">Severity:</span>
                <StatusBadge severity={incident.severity} />
              </div>
            </div>
          </div>

          <div className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-4">
            <h3 className="text-md font-semibold text-slate-200">Stage 3 Integration</h3>
            <p className="text-xs text-slate-400">
              Controlled executor safely enforces human approval before generating GitHub Pull Requests and re-analyzing live site health.
            </p>
          </div>
        </div>
      )}

      {/* Console Tab */}
      {activeTab === 'console' && (
        <div className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-4">
          <h3 className="text-md font-semibold text-slate-200">Browser Console</h3>
          {!incident.console_errors || incident.console_errors.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No console errors logged.</p>
          ) : (
            <div className="space-y-2 font-mono text-xs">
              {incident.console_errors.map((err, idx) => (
                <div key={idx} className="p-3 bg-slate-950 border border-rose-500/20 text-rose-400 rounded-lg">
                  {err.message}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Screenshot Tab */}
      {activeTab === 'screenshot' && (
        <div className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-4">
          <h3 className="text-md font-semibold text-slate-200">Screenshot</h3>
          {incident.screenshot_reference ? (
            <img src={`/${incident.screenshot_reference}`} alt="Web Screenshot" className="w-full max-h-[600px] object-contain rounded-xl border border-slate-800 bg-slate-950 p-2" />
          ) : (
            <p className="text-sm text-slate-500 py-4">No screenshot available.</p>
          )}
        </div>
      )}
    </div>
  );
};

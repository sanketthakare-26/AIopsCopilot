import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { FolderGit2, CheckCircle2, Shield, Key, RefreshCw, AlertCircle, GitBranch } from 'lucide-react';

export const RepoConfig: React.FC = () => {
  const [provider, setProvider] = useState('github');
  const [owner, setOwner] = useState('devops-team');
  const [repo, setRepo] = useState('ai-ops-copilot');
  const [branch, setBranch] = useState('main');
  const [githubToken, setGithubToken] = useState('');

  const [githubStatus, setGithubStatus] = useState<any>(null);
  const [testingGithub, setTestingGithub] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [saved, setSaved] = useState(false);

  const fetchStatus = async () => {
    try {
      const res = await axios.get('/api/integrations/status');
      if (res.data.success) {
        const gh = res.data.integrations?.github || {};
        setGithubStatus(gh);
        if (gh.details?.owner) setOwner(gh.details.owner);
        if (gh.details?.repo) setRepo(gh.details.repo);
        if (gh.details?.branch) setBranch(gh.details.branch);
      }
    } catch (_err) {
      console.warn('Failed to load GitHub status');
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleTestGithub = async () => {
    setTestingGithub(true);
    setTestResult(null);
    try {
      const res = await axios.post('/api/integrations/github/test', {
        githubToken: githubToken || undefined,
        githubOwner: owner,
        githubRepo: repo,
      });
      setTestResult({
        success: true,
        message: res.data.message,
        username: res.data.username,
        defaultBranch: res.data.defaultBranch,
      });
      fetchStatus();
    } catch (err: any) {
      const errRes = err.response?.data;
      setTestResult({ success: false, error: errRes?.error || err.message || 'GitHub Connection failed.' });
    } finally {
      setTestingGithub(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await axios.post('/api/integrations/credentials', {
        service: 'github',
        githubToken: githubToken || undefined,
        githubOwner: owner,
        githubRepo: repo,
        githubBranch: branch,
      });
      setSaved(true);
      fetchStatus();
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to save repository settings.');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <FolderGit2 className="w-5 h-5 text-cyan-400" />
          Authorized GitHub Repository Configuration
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Connect your GitHub Personal Access Token and target repository for automated branch creation, commits, and Pull Requests.
        </p>
      </div>

      <form onSubmit={handleSave} className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-6">
        {/* Token status banner */}
        <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3 text-xs">
            <Shield className="w-5 h-5 text-cyan-400" />
            <div>
              <span className="font-semibold text-slate-200 block">GitHub Access Authorization</span>
              <span className="text-slate-400">Token server-side encrypted with AES-256-GCM.</span>
            </div>
          </div>
          <span className={`text-xs font-mono px-3 py-1 rounded font-bold uppercase ${githubStatus?.configured ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-rose-950 text-rose-400 border border-rose-800'}`}>
            {githubStatus?.configured ? `CONFIGURED (${githubStatus.maskedKey})` : 'NOT CONFIGURED'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm">
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase mb-2">Provider</label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              <option value="github">GitHub REST API</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase mb-2">GitHub Personal Access Token</label>
            <div className="relative">
              <input
                type="password"
                value={githubToken}
                onChange={(e) => setGithubToken(e.target.value)}
                placeholder={githubStatus?.maskedKey || 'ghp_xxxxxxxxxxxx...'}
                className="w-full pl-9 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-500"
              />
              <Key className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase mb-2">Repository Owner / Org</label>
            <input
              type="text"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              placeholder="owner"
              className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase mb-2">Repository Name</label>
            <input
              type="text"
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
              placeholder="repository"
              className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase mb-2">Default Base Branch</label>
            <input
              type="text"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="main"
              className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {/* Connection Testing Action Bar */}
        <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            disabled={testingGithub}
            onClick={handleTestGithub}
            className="px-4 py-2 bg-cyan-950/80 hover:bg-cyan-900/80 text-cyan-300 border border-cyan-500/30 rounded-xl text-xs font-semibold transition-all flex items-center space-x-2 self-start sm:self-auto disabled:opacity-50"
          >
            {testingGithub ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FolderGit2 className="w-3.5 h-3.5" />}
            <span>Test GitHub Connection & Permissions</span>
          </button>

          {testResult && (
            <div className={`text-xs font-mono flex items-center gap-1.5 ${testResult.success ? 'text-emerald-400' : 'text-rose-400'}`}>
              {testResult.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              <span>{testResult.success ? `${testResult.message} (User: @${testResult.username})` : testResult.error}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="submit"
            className="px-6 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white font-medium rounded-xl text-sm transition-all flex items-center space-x-2"
          >
            <GitBranch className="w-4 h-4" />
            <span>Save Authorized Repository Settings</span>
          </button>

          {saved && (
            <span className="text-xs text-emerald-400 flex items-center gap-1 font-medium">
              <CheckCircle2 className="w-4 h-4" /> Repository settings saved!
            </span>
          )}
        </div>
      </form>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Layers, ArrowLeft, Shield, RefreshCw, KeyRound, PlusCircle } from 'lucide-react';

interface Credential {
  id: string;
  label: string;
  github_username: string;
}

interface ProjectNewProps {
  onBack: () => void;
  onSuccess: () => void;
}

export const ProjectNew: React.FC<ProjectNewProps> = ({ onBack, onSuccess }) => {
  // Project form state
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [repoOwner, setRepoOwner] = useState('');
  const [repoName, setRepoName] = useState('');
  const [defaultBranch, setDefaultBranch] = useState('main');
  const [deployCommand, setDeployCommand] = useState('');
  const [monitoringInterval, setMonitoringInterval] = useState('60');
  const [selectedCredId, setSelectedCredId] = useState('');

  // Credentials list & inline creation state
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [loadingCreds, setLoadingCreds] = useState(true);
  const [isAddingCred, setIsAddingCred] = useState(false);
  const [newCredLabel, setNewCredLabel] = useState('');
  const [newCredUsername, setNewCredUsername] = useState('');
  const [newCredToken, setNewCredToken] = useState('');

  // Submit states
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchCredentials = async () => {
    try {
      setLoadingCreds(true);
      const res = await fetch('/api/credentials/github');
      const data = await res.json();
      if (data.success) {
        setCredentials(data.credentials);
        if (data.credentials.length > 0) {
          setSelectedCredId(data.credentials[0].id);
        }
      }
    } catch (err: any) {
      console.error('Failed to load credentials:', err);
    } finally {
      setLoadingCreds(false);
    }
  };

  useEffect(() => {
    fetchCredentials();
  }, []);

  const handleCreateCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCredLabel.trim() || !newCredUsername.trim() || !newCredToken.trim()) {
      alert('Please fill out all credential fields.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch('/api/credentials/github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: newCredLabel,
          github_username: newCredUsername,
          token: newCredToken,
        }),
      });
      const data = await res.json();
      if (data.success) {
        alert('GitHub Token encrypted and saved successfully!');
        setNewCredLabel('');
        setNewCredUsername('');
        setNewCredToken('');
        setIsAddingCred(false);
        // Refresh credentials and select the new one
        const credRes = await fetch('/api/credentials/github');
        const credData = await credRes.json();
        if (credData.success) {
          setCredentials(credData.credentials);
          setSelectedCredId(data.credential.id);
        }
      } else {
        alert(`Failed to save credential: ${data.error}`);
      }
    } catch (err: any) {
      alert(`Error saving credential: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim() || !url.trim() || !repoOwner.trim() || !repoName.trim() || !selectedCredId) {
      setError('Please fill in all required fields, including selecting a GitHub credential.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          url: url.trim(),
          github_credential_id: selectedCredId,
          repo_owner: repoOwner.trim(),
          repo_name: repoName.trim(),
          default_branch: defaultBranch.trim(),
          deploy_command: deployCommand.trim(),
          monitoring_interval_min: Number(monitoringInterval) || 60,
        }),
      });
      const data = await res.json();
      if (data.success) {
        onSuccess();
      } else {
        setError(data.error || 'Failed to create monitored project.');
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred while creating project.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center space-x-3">
        <button
          onClick={onBack}
          className="p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 rounded-xl border border-slate-800 transition-all"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <Layers className="text-cyan-400 w-6 h-6" />
            Add Monitored Project
          </h2>
          <p className="text-sm text-slate-400">
            Configure URL analysis bounds and link individual repository coordinates.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-950/40 border border-red-800/80 rounded-xl text-red-300 text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6">
        {/* Project Details Form */}
        <div className="glass-panel border border-slate-800 rounded-2xl p-6 space-y-6">
          <form onSubmit={handleSubmitProject} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Project Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Acme Marketing Site"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[#0D131F] border border-slate-800 rounded-lg px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/80 transition-colors font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Target Website URL * (Requires HTTP or HTTPS)
              </label>
              <input
                type="url"
                required
                placeholder="https://example.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full bg-[#0D131F] border border-slate-800 rounded-lg px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/80 transition-colors font-mono"
              />
            </div>

            {/* Credential Select section */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  GitHub Personal Access Token Credential *
                </label>
                <button
                  type="button"
                  onClick={() => setIsAddingCred(!isAddingCred)}
                  className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1 font-medium transition-colors"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>{isAddingCred ? 'Select Existing' : 'Add New PAT'}</span>
                </button>
              </div>

              {isAddingCred ? (
                /* Inline Add Credential box */
                <div className="p-4 bg-slate-900/60 border border-slate-800 rounded-xl space-y-3">
                  <h4 className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-cyan-400" />
                    Register Secure Encrypted Token
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <input
                        type="text"
                        placeholder="Credential Label (e.g. Acme Admin PAT)"
                        value={newCredLabel}
                        onChange={(e) => setNewCredLabel(e.target.value)}
                        className="w-full bg-[#0D131F] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500/80 transition-colors font-mono"
                      />
                    </div>
                    <div>
                      <input
                        type="text"
                        placeholder="GitHub Username"
                        value={newCredUsername}
                        onChange={(e) => setNewCredUsername(e.target.value)}
                        className="w-full bg-[#0D131F] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500/80 transition-colors font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <input
                      type="password"
                      placeholder="GitHub Personal Access Token (PAT)"
                      value={newCredToken}
                      onChange={(e) => setNewCredToken(e.target.value)}
                      className="w-full bg-[#0D131F] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500/80 transition-colors font-mono"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setIsAddingCred(false)}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs transition-all"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleCreateCredential}
                      className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-xs font-semibold transition-all"
                    >
                      Save and Encrypt PAT
                    </button>
                  </div>
                </div>
              ) : (
                /* Select Dropdown */
                <div className="flex gap-2">
                  <select
                    value={selectedCredId}
                    onChange={(e) => setSelectedCredId(e.target.value)}
                    disabled={loadingCreds}
                    className="flex-1 bg-[#0D131F] border border-slate-800 rounded-lg px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/80 transition-colors font-mono"
                  >
                    {loadingCreds ? (
                      <option>Loading secure credential vault...</option>
                    ) : credentials.length === 0 ? (
                      <option value="">-- No credentials found. Add one above! --</option>
                    ) : (
                      credentials.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label} ({c.github_username})
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={fetchCredentials}
                    className="p-2.5 text-slate-400 hover:text-slate-200 bg-slate-800/40 border border-slate-850 hover:border-slate-800 rounded-lg"
                    title="Refresh Vault List"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* GitHub coordinates */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  GitHub Owner / Organization *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. devops-team"
                  value={repoOwner}
                  onChange={(e) => setRepoOwner(e.target.value)}
                  className="w-full bg-[#0D131F] border border-slate-800 rounded-lg px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/80 transition-colors font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  GitHub Repository Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. marketing-app"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  className="w-full bg-[#0D131F] border border-slate-800 rounded-lg px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/80 transition-colors font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Default Branch *
                </label>
                <input
                  type="text"
                  required
                  value={defaultBranch}
                  onChange={(e) => setDefaultBranch(e.target.value)}
                  className="w-full bg-[#0D131F] border border-slate-800 rounded-lg px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/80 transition-colors font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Monitoring Interval (minutes)
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={monitoringInterval}
                  onChange={(e) => setMonitoringInterval(e.target.value)}
                  className="w-full bg-[#0D131F] border border-slate-800 rounded-lg px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/80 transition-colors font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Deployment / Patch Trigger Command
              </label>
              <input
                type="text"
                placeholder="e.g. npm run build && pm2 restart all"
                value={deployCommand}
                onChange={(e) => setDeployCommand(e.target.value)}
                className="w-full bg-[#0D131F] border border-slate-800 rounded-lg px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/80 transition-colors font-mono"
              />
            </div>

            <div className="pt-4 flex justify-end gap-3">
              <button
                type="button"
                onClick={onBack}
                disabled={submitting}
                className="px-5 py-2.5 bg-slate-900 border border-slate-850 hover:bg-slate-850 text-slate-300 font-semibold rounded-lg text-sm transition-all"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedCredId}
                className="px-5 py-2.5 bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 text-white font-semibold rounded-lg shadow-lg shadow-cyan-950/30 transition-all disabled:opacity-50 text-sm"
              >
                {submitting ? 'Creating Project...' : 'Create Project'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

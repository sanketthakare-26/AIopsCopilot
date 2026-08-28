import React, { useEffect, useState } from 'react';
import { Plus, Play, Trash2, ExternalLink, GitBranch, Shield, RefreshCw, Layers } from 'lucide-react';

interface Project {
  id: string;
  name: string;
  url: string;
  repo_owner: string;
  repo_name: string;
  default_branch: string;
  is_active: boolean;
  github_credential_id?: {
    id: string;
    label: string;
    github_username: string;
  };
}

interface ProjectsProps {
  onAddProjectClick: () => void;
}

export const Projects: React.FC<ProjectsProps> = ({ onAddProjectClick }) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyzingIds, setAnalyzingIds] = useState<Set<string>>(new Set());

  const fetchProjects = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/projects');
      const data = await res.json();
      if (data.success) {
        setProjects(data.projects);
      } else {
        setError(data.error || 'Failed to fetch projects.');
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred while loading projects.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  const handleAnalyzeNow = async (projectId: string) => {
    try {
      setAnalyzingIds((prev) => {
        const next = new Set(prev);
        next.add(projectId);
        return next;
      });

      const res = await fetch(`/api/projects/${projectId}/analyze`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        alert(`Analysis initiated! Incident ID: ${data.incident_id}. You can track it in the Incidents tab.`);
      } else {
        alert(`Failed to start analysis: ${data.error}`);
      }
    } catch (err: any) {
      alert(`Error starting analysis: ${err.message}`);
    } finally {
      setAnalyzingIds((prev) => {
        const next = new Set(prev);
        next.delete(projectId);
        return next;
      });
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    if (!confirm('Are you sure you want to delete this project? This will not delete incidents associated with it.')) {
      return;
    }

    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        setProjects((prev) => prev.filter((p) => p.id !== projectId));
      } else {
        alert(`Failed to delete project: ${data.error}`);
      }
    } catch (err: any) {
      alert(`Error deleting project: ${err.message}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <Layers className="text-cyan-400 w-6 h-6" />
            Monitored Projects
          </h2>
          <p className="text-sm text-slate-400">
            Configure individual repository configs, custom branches, and credentials per website.
          </p>
        </div>
        <button
          onClick={onAddProjectClick}
          className="flex items-center space-x-2 px-4 py-2 bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 text-white font-medium rounded-lg shadow-lg shadow-cyan-950/30 transition-all transform hover:-translate-y-0.5 active:translate-y-0 text-sm"
        >
          <Plus className="w-4 h-4" />
          <span>New Project</span>
        </button>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 space-y-4">
          <RefreshCw className="w-8 h-8 text-cyan-400 animate-spin" />
          <p className="text-slate-400 text-sm font-mono">Loading projects database...</p>
        </div>
      ) : error ? (
        <div className="p-4 bg-red-950/40 border border-red-800/80 rounded-xl text-red-300 text-sm">
          {error}
        </div>
      ) : projects.length === 0 ? (
        <div className="text-center py-16 glass-panel rounded-2xl border border-slate-800/60 p-8 space-y-4">
          <Layers className="w-12 h-12 text-slate-600 mx-auto" />
          <h3 className="text-lg font-semibold text-slate-300">No Projects Configured</h3>
          <p className="text-slate-500 max-w-md mx-auto text-sm">
            Configure your first website URL, link it to a specific GitHub repo/branch, and provide per-project PAT credentials.
          </p>
          <button
            onClick={onAddProjectClick}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium rounded-lg text-sm border border-slate-700 transition-all"
          >
            Get Started
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {projects.map((project) => (
            <div
              key={project.id}
              className="glass-panel border border-slate-800 hover:border-slate-700 rounded-2xl p-6 transition-all duration-300 flex flex-col justify-between hover:shadow-xl hover:shadow-black/20 group"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-lg font-bold text-slate-200 group-hover:text-cyan-400 transition-colors">
                      {project.name}
                    </h3>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className={`w-2 h-2 rounded-full ${project.is_active ? 'bg-emerald-500 animate-pulse' : 'bg-slate-500'}`} />
                      <span className="text-[11px] font-medium text-slate-400 font-mono">
                        {project.is_active ? 'MONITORING ACTIVE' : 'DISABLED'}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDeleteProject(project.id)}
                    className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all"
                    title="Delete Project"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2.5 pt-2">
                  <div className="text-xs">
                    <span className="text-slate-500 block mb-0.5">Website Target</span>
                    <a
                      href={project.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-cyan-400 hover:underline flex items-center gap-1 font-mono break-all"
                    >
                      {project.url}
                      <ExternalLink className="w-3 h-3 flex-shrink-0" />
                    </a>
                  </div>

                  <div className="text-xs">
                    <span className="text-slate-500 block mb-0.5">GitHub Repository</span>
                    <div className="flex items-center gap-1.5 text-slate-300 font-mono">
                      <GitBranch className="w-3.5 h-3.5 text-slate-500" />
                      <span>
                        {project.repo_owner} / {project.repo_name}
                      </span>
                      <span className="text-[10px] bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded border border-slate-700">
                        {project.default_branch}
                      </span>
                    </div>
                  </div>

                  {project.github_credential_id && (
                    <div className="text-xs">
                      <span className="text-slate-500 block mb-0.5">Integration Credential</span>
                      <div className="flex items-center gap-1.5 text-slate-400 font-mono">
                        <Shield className="w-3.5 h-3.5 text-emerald-500/80" />
                        <span>{project.github_credential_id.label}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-800/80 flex gap-2">
                <button
                  onClick={() => handleAnalyzeNow(project.id)}
                  disabled={analyzingIds.has(project.id)}
                  className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-cyan-950/60 hover:bg-cyan-900/60 disabled:bg-slate-900/40 text-cyan-400 disabled:text-slate-600 font-medium rounded-xl border border-cyan-800/60 disabled:border-slate-800/60 transition-all text-xs"
                >
                  <Play className={`w-3.5 h-3.5 ${analyzingIds.has(project.id) ? 'animate-spin' : ''}`} />
                  <span>{analyzingIds.has(project.id) ? 'Analyzing...' : 'Analyze Now'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

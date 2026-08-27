import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Sliders, Cpu, Database, ShieldAlert, CheckCircle2, AlertCircle, Key, RefreshCw } from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const [executionMode, setExecutionMode] = useState('real');
  const [similarityThreshold, setSimilarityThreshold] = useState(0.85);
  const [llmProvider, setLlmProvider] = useState('openai');
  const [openAiKey, setOpenAiKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  
  const [aiStatus, setAiStatus] = useState<any>(null);
  const [testingAi, setTestingAi] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [saved, setSaved] = useState(false);

  const fetchStatus = async () => {
    try {
      const res = await axios.get('/api/integrations/status');
      if (res.data.success) {
        setExecutionMode(res.data.execution_mode || 'real');
        setAiStatus(res.data.integrations || {});
      }
    } catch (_err) {
      console.warn('Failed to load integration status');
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleTestAiConnection = async () => {
    setTestingAi(true);
    setTestResult(null);
    try {
      const keyToTest = llmProvider === 'openai' ? openAiKey : geminiKey;
      const res = await axios.post('/api/integrations/ai/test', {
        provider: llmProvider,
        apiKey: keyToTest || undefined,
      });
      setTestResult({ success: true, message: res.data.message, model: res.data.model });
      fetchStatus();
    } catch (err: any) {
      const errRes = err.response?.data;
      setTestResult({ success: false, error: errRes?.error || err.message || 'AI Connection failed.' });
    } finally {
      setTestingAi(false);
    }
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (openAiKey) {
        await axios.post('/api/integrations/credentials', { service: 'openai', apiKey: openAiKey });
      }
      if (geminiKey) {
        await axios.post('/api/integrations/credentials', { service: 'gemini', apiKey: geminiKey });
      }
      setSaved(true);
      fetchStatus();
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to save credentials.');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <Sliders className="w-5 h-5 text-cyan-400" />
          Platform Settings & AI Credentials
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Configure server-side encrypted AI provider credentials, vector thresholds, and real execution mode.
        </p>
      </div>

      <form onSubmit={handleSaveCredentials} className="glass-panel p-6 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-6">
        {/* Execution Mode Banner */}
        <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-cyan-400" />
              Active System Execution Mode
            </label>
            <span className={`px-3 py-1 rounded text-xs font-mono font-bold uppercase ${executionMode === 'real' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30' : 'bg-amber-500/10 text-amber-400 border border-amber-500/30'}`}>
              {executionMode === 'real' ? 'PRODUCTION REAL MODE' : 'MOCK TESTING MODE'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {executionMode === 'real'
              ? 'Real Execution Mode: No fake responses. All GitHub branches, PRs, and AI calls hit live APIs.'
              : 'Mock Mode: Simulates external services without making live API calls.'}
          </p>
        </div>

        {/* AI Provider Config */}
        <div className="p-5 bg-slate-950 rounded-xl border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-purple-400" />
              AI Provider & Key Management
            </label>

            <span className={`text-xs font-mono px-2.5 py-0.5 rounded ${aiStatus?.[llmProvider]?.configured ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-rose-950 text-rose-400 border border-rose-800'}`}>
              {aiStatus?.[llmProvider]?.configured ? `CONFIGURED (${aiStatus[llmProvider].maskedKey})` : 'NOT CONFIGURED'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-300 uppercase mb-2">Active LLM Provider</label>
              <select
                value={llmProvider}
                onChange={(e) => setLlmProvider(e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-slate-100 font-mono focus:outline-none focus:border-cyan-500"
              >
                <option value="openai">OpenAI (gpt-4o-mini)</option>
                <option value="gemini">Google Gemini (gemini-1.5-flash)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 uppercase mb-2">
                {llmProvider === 'openai' ? 'OpenAI API Key' : 'Gemini API Key'}
              </label>
              <div className="relative">
                <input
                  type="password"
                  value={llmProvider === 'openai' ? openAiKey : geminiKey}
                  onChange={(e) => llmProvider === 'openai' ? setOpenAiKey(e.target.value) : setGeminiKey(e.target.value)}
                  placeholder={aiStatus?.[llmProvider]?.maskedKey || 'Enter API Key...'}
                  className="w-full pl-9 pr-4 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-500"
                />
                <Key className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              disabled={testingAi}
              onClick={handleTestAiConnection}
              className="px-4 py-2 bg-purple-950/80 hover:bg-purple-900/80 text-purple-300 border border-purple-500/30 rounded-xl text-xs font-semibold transition-all flex items-center space-x-2 disabled:opacity-50"
            >
              {testingAi ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
              <span>Test AI Connection</span>
            </button>

            {testResult && (
              <div className={`text-xs font-mono flex items-center gap-1.5 ${testResult.success ? 'text-emerald-400' : 'text-rose-400'}`}>
                {testResult.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                <span>{testResult.success ? `${testResult.message} (${testResult.model})` : testResult.error}</span>
              </div>
            )}
          </div>
        </div>

        {/* RAG Similarity Threshold */}
        <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <Database className="w-4 h-4 text-cyan-400" />
              Chroma RAG Similarity Threshold (RAG_SIMILARITY_THRESHOLD)
            </label>
            <span className="font-mono text-cyan-400 font-bold text-sm">{similarityThreshold}</span>
          </div>
          <input
            type="range"
            min="0.50"
            max="0.95"
            step="0.01"
            value={similarityThreshold}
            onChange={(e) => setSimilarityThreshold(parseFloat(e.target.value))}
            className="w-full accent-cyan-500"
          />
          <p className="text-xs text-slate-400">
            Incidents with vector similarity <span className="text-cyan-300 font-mono">≥ {similarityThreshold}</span> route to trusted historical RAG solutions. Scores below route to External LLMs.
          </p>
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="submit"
            className="px-6 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white font-medium rounded-xl text-sm transition-all flex items-center space-x-2"
          >
            <Sliders className="w-4 h-4" />
            <span>Save Encrypted Credentials</span>
          </button>

          {saved && (
            <span className="text-xs text-emerald-400 flex items-center gap-1 font-medium">
              <CheckCircle2 className="w-4 h-4" /> Credentials encrypted & saved!
            </span>
          )}
        </div>
      </form>
    </div>
  );
};

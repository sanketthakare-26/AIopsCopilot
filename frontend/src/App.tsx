import { useState } from 'react';
import { Navbar } from './components/Navbar';
import { Dashboard } from './pages/Dashboard';
import { IncidentList } from './pages/IncidentList';
import { IncidentDetail } from './pages/IncidentDetail';
import { RepoConfig } from './pages/RepoConfig';
import { SettingsPage } from './pages/Settings';

export function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'incidents' | 'repoconfig' | 'settings'>('dashboard');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);

  const handleSelectIncident = (id: string) => {
    setSelectedIncidentId(id);
  };

  const handleBack = () => {
    setSelectedIncidentId(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0F17] text-slate-100 selection:bg-cyan-500 selection:text-white">
      <Navbar
        activeTab={activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab);
          setSelectedIncidentId(null);
        }}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {selectedIncidentId ? (
          <IncidentDetail incidentId={selectedIncidentId} onBack={handleBack} />
        ) : activeTab === 'dashboard' ? (
          <Dashboard onSelectIncident={handleSelectIncident} />
        ) : activeTab === 'incidents' ? (
          <IncidentList onSelectIncident={handleSelectIncident} />
        ) : activeTab === 'repoconfig' ? (
          <RepoConfig />
        ) : (
          <SettingsPage />
        )}
      </main>

      <footer className="border-t border-slate-800/80 py-6 text-center text-xs text-slate-500">
        <p>AI Ops Copilot — Stage 3 Controlled Remediation, GitHub Executor & Verified RAG Learning</p>
      </footer>
    </div>
  );
}

export default App;

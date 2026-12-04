import { useState } from 'react';
import {
  BarChart3,
  BrainCircuit,
  Clock,
  Cpu,
  Database,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { api, setAuthToken } from './api';
import { AssistantView } from './components/AssistantView';
import { AuthModal } from './components/AuthModal';
import { CleaningView } from './components/CleaningView';
import { DashboardHome, type WorkspaceTab } from './components/DashboardHome';
import { EdaView } from './components/EdaView';
import { LandingPage } from './components/LandingPage';
import { MlLabView } from './components/MlLabView';
import { PredictionView } from './components/PredictionView';
import { ReportsHistoryView } from './components/ReportsHistoryView';
import { UploadView } from './components/UploadView';
import { VisualizationView } from './components/VisualizationView';
import type { AuthUser, DatasetDetail, MLRunResult } from './types';

const NAV_ITEMS: Array<{ key: WorkspaceTab; label: string; icon: typeof LayoutDashboard }> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'upload', label: 'Dataset Upload', icon: Upload },
  { key: 'cleaning', label: 'Quality & Cleaning', icon: Sparkles },
  { key: 'eda', label: 'Exploratory EDA', icon: FileSpreadsheet },
  { key: 'viz', label: 'Visualization Studio', icon: BarChart3 },
  { key: 'ml', label: 'Automated ML Lab', icon: BrainCircuit },
  { key: 'predict', label: 'Prediction Studio', icon: Cpu },
  { key: 'assistant', label: 'AI Data Assistant', icon: MessageSquare },
  { key: 'history', label: 'Reports & History', icon: Clock },
];

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [activeDataset, setActiveDataset] = useState<DatasetDetail | null>(null);
  const [activeMlRun, setActiveMlRun] = useState<MLRunResult | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore logout error
    }
    setAuthToken(null);
    setUser(null);
    setActiveDataset(null);
    setActiveMlRun(null);
    setActiveTab('overview');
  };

  const loadDatasetById = async (datasetId: string, nextTab?: WorkspaceTab) => {
    const res = await api.getDataset(datasetId);
    setActiveDataset(res.dataset);
    const runsRes = await api.getMlRuns(datasetId);
    setActiveMlRun(runsRes.runs[0] ?? null);
    if (nextTab) setActiveTab(nextTab);
    setMobileMenuOpen(false);
  };

  const loadMlRunById = async (datasetId: string, runId: string, nextTab: WorkspaceTab) => {
    const [dsRes, runRes] = await Promise.all([api.getDataset(datasetId), api.getMlRun(runId)]);
    setActiveDataset(dsRes.dataset);
    setActiveMlRun(runRes.mlRun);
    setActiveTab(nextTab);
    setMobileMenuOpen(false);
  };

  if (!user) {
    return (
      <>
        <LandingPage onOpenAuth={(mode) => setAuthModalMode(mode)} />
        {authModalMode && (
          <AuthModal
            initialMode={authModalMode}
            onClose={() => setAuthModalMode(null)}
            onSuccess={(authedUser) => {
              setUser(authedUser);
              setAuthModalMode(null);
              setActiveTab('overview');
            }}
          />
        )}
      </>
    );
  }

  const activeNavLabel = NAV_ITEMS.find((i) => i.key === activeTab)?.label ?? 'Workspace';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-[#0B1221] text-slate-300 border-r border-slate-800 shrink-0">
        <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-2.5">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect x="2" y="2" width="20" height="20" rx="5" fill="#2563EB" />
            <path
              d="M7 15.5L10.5 11.5L13.5 13.8L17.5 8.5"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="17.5" cy="8.5" r="1.5" fill="#A78BFA" />
          </svg>
          <span className="text-base font-bold text-white tracking-tight font-display whitespace-nowrap">
            DataSage AI
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-white truncate">{user.name}</div>
            <div className="text-slate-400 truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800/80 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 bg-[#0B1221] text-slate-300 flex flex-col z-10">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <span className="text-base font-bold text-white font-display">DataSage AI</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              Workspace <span aria-hidden="true">/</span>{' '}
              <span className="font-semibold text-slate-900">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {activeDataset ? (
              <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600">
                <Database className="w-3.5 h-3.5 text-blue-600" />
                <span className="font-medium text-slate-900 max-w-[180px] truncate">
                  {activeDataset.name}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {activeDataset.rowCount.toLocaleString()}×{activeDataset.colCount}
                </span>
              </div>
            ) : (
              <span className="hidden sm:inline text-xs text-slate-400">No dataset selected</span>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Upload Data
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' && (
            <DashboardHome
              onNavigate={setActiveTab}
              onSelectDataset={(id, tab) => loadDatasetById(id, tab)}
              onSelectMlRun={(dsId, runId, tab) => loadMlRunById(dsId, runId, tab)}
              onDatasetLoaded={(id) => loadDatasetById(id, 'upload')}
            />
          )}

          {activeTab === 'upload' && (
            <UploadView
              activeDataset={activeDataset}
              onDatasetUploaded={(ds) => {
                setActiveDataset(ds);
                setActiveMlRun(null);
              }}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'cleaning' && (
            <CleaningView
              dataset={activeDataset}
              onDatasetUpdated={(ds) => setActiveDataset(ds)}
              onGoUpload={() => setActiveTab('upload')}
            />
          )}

          {activeTab === 'eda' && (
            <EdaView dataset={activeDataset} onGoUpload={() => setActiveTab('upload')} />
          )}

          {activeTab === 'viz' && (
            <VisualizationView dataset={activeDataset} onGoUpload={() => setActiveTab('upload')} />
          )}

          {activeTab === 'ml' && (
            <MlLabView
              dataset={activeDataset}
              activeMlRun={activeMlRun}
              onRunComplete={(run) => setActiveMlRun(run)}
              onOpenPredict={(run) => {
                setActiveMlRun(run);
                setActiveTab('predict');
              }}
              onGoUpload={() => setActiveTab('upload')}
            />
          )}

          {activeTab === 'predict' && (
            <PredictionView
              dataset={activeDataset}
              mlRun={activeMlRun}
              onGoMl={() => setActiveTab('ml')}
            />
          )}

          {activeTab === 'assistant' && (
            <AssistantView dataset={activeDataset} onGoUpload={() => setActiveTab('upload')} />
          )}

          {activeTab === 'history' && (
            <ReportsHistoryView
              activeDataset={activeDataset}
              activeMlRun={activeMlRun}
              onSelectDataset={(id, tab) => loadDatasetById(id, tab)}
              onSelectMlRun={(dsId, runId, tab) => loadMlRunById(dsId, runId, tab)}
              onDatasetDeleted={(deletedId) => {
                if (activeDataset?.id === deletedId) {
                  setActiveDataset(null);
                  setActiveMlRun(null);
                }
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
}

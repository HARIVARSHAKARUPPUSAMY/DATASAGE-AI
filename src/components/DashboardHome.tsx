import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  BrainCircuit,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Plus,
  Trash2,
} from 'lucide-react';
import { api, downloadAuthorizedFile } from '../api';
import type { DashboardOverview, ProblemType } from '../types';

export type WorkspaceTab =
  | 'overview'
  | 'upload'
  | 'cleaning'
  | 'eda'
  | 'viz'
  | 'ml'
  | 'predict'
  | 'assistant'
  | 'history';

interface DashboardHomeProps {
  onNavigate: (tab: WorkspaceTab) => void;
  onSelectDataset: (datasetId: string, nextTab?: WorkspaceTab) => void;
  onSelectMlRun: (datasetId: string, runId: string, nextTab: WorkspaceTab) => void;
  onDatasetLoaded: (datasetId: string) => void;
}

export function DashboardHome({
  onNavigate,
  onSelectDataset,
  onSelectMlRun,
  onDatasetLoaded,
}: DashboardHomeProps) {
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [samples, setSamples] = useState<
    Array<{
      slug: string;
      name: string;
      domain: string;
      rowCount: number;
      problemType: ProblemType;
      recommendedTarget: string;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadingSample, setLoadingSample] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [dash, samp] = await Promise.all([api.getDashboard(), api.getSamples()]);
      setOverview(dash);
      setSamples(samp.samples);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleLoadSample = async (slug: string) => {
    setLoadingSample(slug);
    setError(null);
    try {
      const res = await api.loadSample(slug);
      onDatasetLoaded(res.dataset.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sample dataset.');
    } finally {
      setLoadingSample(null);
    }
  };

  const handleDeleteDataset = async (id: string) => {
    try {
      await api.deleteDataset(id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete dataset.');
    }
  };

  const handleDownloadReport = async (id: string, format: 'pdf' | 'xlsx') => {
    try {
      await downloadAuthorizedFile(
        `/api/reports/${encodeURIComponent(id)}/download`,
        `datasage-report.${format}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report download failed.');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Analytics Overview</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Monitor processed datasets, data quality scores, trained ML models, and exported reports.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('upload')}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Quick Upload Dataset
        </button>
      </div>

      {error && (
        <div className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Total Datasets Analyzed</div>
          <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {overview?.totalDatasets ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">Isolated in your workspace</div>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Total Records Processed</div>
          <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {(overview?.totalRecordsProcessed ?? 0).toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1">Active cleaned &amp; profiled rows</div>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Average Data Quality</div>
          <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {overview && overview.totalDatasets > 0 ? `${overview.avgQualityScore}/100` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1">Completeness, uniqueness &amp; hygiene</div>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">ML Models Trained</div>
          <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {overview?.totalModelsTrained ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">Evaluated on held-out test sets</div>
        </div>
      </div>

      {/* Empty State or Populated Workspace */}
      {overview && overview.totalDatasets === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8">
          <div className="max-w-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-2">
              Upload your first dataset or load a curated benchmark
            </h2>
            <p className="text-sm text-slate-600 mb-6">
              Once you upload a CSV or Excel file, DataSage AI automatically profiles every column,
              scores data quality, runs EDA, unlocks 10 interactive chart types, and trains
              explainable predictive models.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B1221] hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Database className="w-4 h-4" />
              Upload CSV or Excel File
            </button>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-200">
            <div className="text-xs font-semibold text-slate-700 mb-3">
              Or test immediately with a sample dataset
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {samples.map((s) => (
                <div
                  key={s.slug}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between"
                >
                  <div>
                    <div className="text-xs text-slate-500 mb-1">
                      {s.domain} <span aria-hidden="true">·</span> {s.rowCount} rows
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mb-1">{s.name}</div>
                    <div className="text-xs text-slate-600 mb-4">
                      Target: <span className="font-mono">{s.recommendedTarget}</span> ({s.problemType})
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={loadingSample === s.slug}
                    onClick={() => handleLoadSample(s.slug)}
                    className="w-full py-2 px-3 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {loadingSample === s.slug ? 'Loading...' : 'Load into Workspace'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Recent Datasets */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Recent Datasets</h2>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap"
              >
                View all history
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Dataset</th>
                    <th className="py-3 px-4 text-right">Rows</th>
                    <th className="py-3 px-4 text-right">Cols</th>
                    <th className="py-3 px-4 text-right">Quality</th>
                    <th className="py-3 px-4 text-right">Models</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {overview?.recentDatasets.map((ds) => (
                    <tr key={ds.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{ds.name}</div>
                        <div className="text-xs text-slate-500">
                          {ds.originalFilename} <span aria-hidden="true">·</span>{' '}
                          {ds.cleanedVersionActive ? 'Cleaned copy active' : 'Original copy'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {ds.rowCount.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {ds.colCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {ds.qualityScore}/100
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {ds.modelsTrainedCount}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectDataset(ds.id, 'eda')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteDataset(ds.id)}
                            aria-label={`Delete ${ds.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Dataset Activity Timeline */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900 mb-4">Dataset Activity</h2>
            {overview && overview.activityTimeline.length > 0 ? (
              <div className="space-y-4">
                {overview.activityTimeline.map((act) => (
                  <div key={act.id} className="pb-3 border-b border-slate-100 last:border-0 last:pb-0">
                    <div className="text-xs font-semibold text-slate-900">{act.title}</div>
                    <div className="text-xs text-slate-600 mt-0.5">{act.detail}</div>
                    <div className="text-[11px] font-mono text-slate-400 mt-1">
                      {new Date(act.timestamp).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">No activity recorded yet.</p>
            )}
          </div>

          {/* Recent ML Runs */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-900">Recent Trained Models</h2>
              <BrainCircuit className="w-4 h-4 text-violet-600" />
            </div>
            {overview && overview.recentMlRuns.length > 0 ? (
              <div className="space-y-3">
                {overview.recentMlRuns.map((m) => (
                  <div
                    key={m.id}
                    className="p-3.5 rounded-lg border border-slate-200 flex items-center justify-between gap-4"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {m.datasetName} <span aria-hidden="true">·</span> {m.recommendedModel}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Target: <span className="font-mono">{m.targetColumn}</span>{' '}
                        <span aria-hidden="true">·</span> {m.problemType}{' '}
                        <span aria-hidden="true">·</span> {m.primaryMetricLabel}:{' '}
                        <span className="font-mono tabular-nums font-medium text-slate-800">
                          {m.problemType === 'classification'
                            ? `${m.primaryMetricValue}%`
                            : m.primaryMetricValue}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectMlRun(m.datasetId, m.id, 'predict')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Predict
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Train a classification or regression model in the ML Lab to see evaluations here.
              </p>
            )}
          </div>

          {/* Recent Reports */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-900">Recent Reports</h2>
              <FileText className="w-4 h-4 text-blue-600" />
            </div>
            {overview && overview.recentReports.length > 0 ? (
              <div className="space-y-3">
                {overview.recentReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-3.5 rounded-lg border border-slate-200 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {rep.format === 'pdf' ? (
                        <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                      ) : (
                        <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">{rep.title}</div>
                        <div className="text-xs text-slate-500">
                          {rep.format.toUpperCase()} <span aria-hidden="true">·</span>{' '}
                          {new Date(rep.createdAt).toLocaleDateString()}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadReport(rep.id, rep.format)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Generate PDF or Excel executive reports from any dataset or the Reports &amp; History tab.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

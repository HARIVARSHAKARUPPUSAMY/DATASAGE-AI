import { useEffect, useState } from 'react';
import {
  BrainCircuit,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Trash2,
} from 'lucide-react';
import { api, downloadAuthorizedFile } from '../api';
import type { DatasetDetail, DatasetSummary, MLRunResult, ReportRecord } from '../types';
import type { WorkspaceTab } from './DashboardHome';

interface ReportsHistoryViewProps {
  activeDataset: DatasetDetail | null;
  activeMlRun: MLRunResult | null;
  onSelectDataset: (datasetId: string, tab: WorkspaceTab) => void;
  onSelectMlRun: (datasetId: string, runId: string, tab: WorkspaceTab) => void;
  onDatasetDeleted: (deletedId: string) => void;
}

export function ReportsHistoryView({
  activeDataset,
  activeMlRun,
  onSelectDataset,
  onSelectMlRun,
  onDatasetDeleted,
}: ReportsHistoryViewProps) {
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [mlRuns, setMlRuns] = useState<MLRunResult[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState<'pdf' | 'xlsx' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getHistory();
      setDatasets(res.datasets);
      setMlRuns(res.mlRuns);
      setReports(res.reports);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analysis history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleGenerate = async (format: 'pdf' | 'xlsx') => {
    if (!activeDataset) return;
    setGenerating(format);
    setError(null);
    try {
      const res = await api.generateReport(
        activeDataset.id,
        format,
        activeMlRun?.datasetId === activeDataset.id ? activeMlRun.id : null
      );
      setReports((prev) => [res.report, ...prev]);
      await downloadAuthorizedFile(
        `/api/reports/${encodeURIComponent(res.report.id)}/download`,
        `${activeDataset.name}-report.${format}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate report.');
    } finally {
      setGenerating(null);
    }
  };

  const handleDownload = async (rep: ReportRecord) => {
    try {
      await downloadAuthorizedFile(
        `/api/reports/${encodeURIComponent(rep.id)}/download`,
        `${rep.datasetName}-report.${rep.format}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report download failed.');
    }
  };

  const handleDeleteDataset = async (id: string) => {
    try {
      await api.deleteDataset(id);
      onDatasetDeleted(id);
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleDeleteReport = async (id: string) => {
    try {
      await api.deleteReport(id);
      setReports((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete report.');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Automated Reports &amp; Analysis History
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Export comprehensive PDF and multi-sheet Excel reports or reopen any previous dataset
          and model session.
        </p>
      </div>

      {error && (
        <div className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      {/* Report Generator */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Generate Executive Intelligence Report
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            {activeDataset
              ? `Includes overview, quality audit, cleaning log, EDA statistics, insights, ML comparisons, and SHAP rankings for "${activeDataset.name}".`
              : 'Select or upload a dataset first to generate a new PDF or Excel report.'}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={!activeDataset || generating !== null}
            onClick={() => handleGenerate('pdf')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0B1221] hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-4 h-4" />
            {generating === 'pdf' ? 'Building PDF...' : 'Export PDF Report'}
          </button>
          <button
            type="button"
            disabled={!activeDataset || generating !== null}
            onClick={() => handleGenerate('xlsx')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {generating === 'xlsx' ? 'Building Excel...' : 'Export Excel Workbook'}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : (
        <div className="space-y-6">
          {/* Saved Reports */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Generated Reports ({reports.length})
              </h2>
            </div>
            {reports.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">No reports generated yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {rep.format === 'pdf' ? (
                        <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                      ) : (
                        <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {rep.title}
                        </div>
                        <div className="text-xs text-slate-500">
                          {rep.format.toUpperCase()} <span aria-hidden="true">·</span>{' '}
                          {new Date(rep.createdAt).toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDownload(rep)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteReport(rep.id)}
                        aria-label="Delete report"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Saved Datasets */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Saved Dataset Sessions ({datasets.length})
              </h2>
            </div>
            {datasets.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">No saved datasets yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                      <th className="py-3 px-4">Dataset</th>
                      <th className="py-3 px-4 text-right">Shape</th>
                      <th className="py-3 px-4 text-right">Quality</th>
                      <th className="py-3 px-4 text-right">Cleaning Steps</th>
                      <th className="py-3 px-4">Updated</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {datasets.map((ds) => (
                      <tr key={ds.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{ds.name}</div>
                          <div className="text-slate-500">{ds.originalFilename}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {ds.rowCount.toLocaleString()} × {ds.colCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                          {ds.qualityScore}/100
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {ds.cleaningLogsCount}
                        </td>
                        <td className="py-3 px-4 text-slate-500">
                          {new Date(ds.updatedAt).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectDataset(ds.id, 'eda')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer whitespace-nowrap"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              Reopen
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDataset(ds.id)}
                              aria-label={`Delete ${ds.name}`}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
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
            )}
          </div>

          {/* Saved ML Runs */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Trained Model Runs ({mlRuns.length})
              </h2>
            </div>
            {mlRuns.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">No trained ML runs yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {mlRuns.map((run) => (
                  <div
                    key={run.id}
                    className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div className="flex items-start gap-3">
                      <BrainCircuit className="w-4 h-4 text-violet-600 mt-0.5 shrink-0" />
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          {run.datasetName} <span aria-hidden="true">·</span> Target:{' '}
                          <span className="font-mono">{run.targetColumn}</span>
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {run.problemType} <span aria-hidden="true">·</span> {run.models.length}{' '}
                          models compared <span aria-hidden="true">·</span> Recommended:{' '}
                          {run.recommendedModel}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSelectMlRun(run.datasetId, run.id, 'ml')}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Inspect Metrics
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectMlRun(run.datasetId, run.id, 'predict')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Predict
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

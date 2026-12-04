import { useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, Sparkles, Wrench } from 'lucide-react';
import { api } from '../api';
import type { DatasetDetail } from '../types';

interface CleaningViewProps {
  dataset: DatasetDetail | null;
  onDatasetUpdated: (dataset: DatasetDetail) => void;
  onGoUpload: () => void;
}

export function CleaningView({ dataset, onDatasetUpdated, onGoUpload }: CleaningViewProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [manualAction, setManualAction] = useState('impute_median');
  const [manualColumn, setManualColumn] = useState('');
  const [previewMode, setPreviewMode] = useState<'cleaned' | 'original'>('cleaned');

  if (!dataset) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h2 className="text-lg font-bold text-slate-900 mb-2">No dataset selected</h2>
        <p className="text-sm text-slate-600 mb-5">
          Upload a CSV or Excel dataset to inspect missing values, duplicates, outliers, and data
          quality rules.
        </p>
        <button
          type="button"
          onClick={onGoUpload}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
        >
          Upload Dataset
        </button>
      </div>
    );
  }

  const orig = dataset.originalProfile;
  const curr = dataset.currentProfile;

  const runAction = async (actionType: string, column: string | null = null) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.cleanDataset(dataset.id, actionType, column);
      onDatasetUpdated(res.dataset);
      const log = res.operationLog as { details?: string };
      setNotice(log?.details ?? 'Cleaning operation applied to working dataset copy.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cleaning operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const previewRows = previewMode === 'cleaned' ? dataset.previewRows : dataset.originalPreviewRows;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Automated Data Quality &amp; Cleaning
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Dataset: <span className="font-medium text-slate-900">{dataset.name}</span>{' '}
            <span aria-hidden="true">·</span> Original upload is preserved separately from your
            working cleaned copy.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || !dataset.cleanedVersionActive}
            onClick={() => runAction('reset_original', null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to Original
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => runAction('auto_clean', null)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {busy ? 'Applying...' : 'Run Automated Cleaning'}
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Before vs After Comparison */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs text-slate-500">Quality Score</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {curr.quality.score}/100
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Original: <span className="font-mono tabular-nums">{orig.quality.score}/100</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs text-slate-500">Active Records</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {curr.rowCount.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Original: <span className="font-mono tabular-nums">{orig.rowCount.toLocaleString()}</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs text-slate-500">Missing Values</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {curr.missingPct}%
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {curr.totalMissingCells.toLocaleString()} cells (Orig: {orig.totalMissingCells.toLocaleString()})
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs text-slate-500">Duplicate Rows</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {curr.duplicateCount.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Original: <span className="font-mono tabular-nums">{orig.duplicateCount.toLocaleString()}</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-xs text-slate-500">IQR Outliers</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {curr.totalOutliers.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Original: <span className="font-mono tabular-nums">{orig.totalOutliers.toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* Transparent Quality Rules & Manual Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white p-6 rounded-xl border border-slate-200">
          <h2 className="text-base font-semibold text-slate-900 mb-4">
            Transparent Quality Scoring Breakdown
          </h2>
          <div className="space-y-4">
            {curr.quality.rules.map((r) => {
              const pct = Math.round((r.achieved / r.weight) * 100);
              return (
                <div key={r.label}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-800">{r.label}</span>
                    <span className="font-mono tabular-nums text-slate-700">
                      {r.achieved} / {r.weight} pts
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="text-xs text-slate-500 mt-1">{r.detail}</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white p-6 rounded-xl border border-slate-200">
          <div className="flex items-center gap-2 mb-4">
            <Wrench className="w-4 h-4 text-violet-700" />
            <h2 className="text-base font-semibold text-slate-900">
              User-Controlled Cleaning Operation
            </h2>
          </div>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Operation
              </label>
              <select
                value={manualAction}
                onChange={(e) => setManualAction(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="drop_duplicates">Remove Exact Duplicate Rows</option>
                <option value="impute_median">Impute Missing Numericals with Median</option>
                <option value="impute_mean">Impute Missing Numericals with Mean</option>
                <option value="impute_mode">Impute Missing Values with Mode</option>
                <option value="drop_missing_rows">Drop Rows with Missing Values</option>
                <option value="cap_outliers_iqr">Cap Outliers via IQR Winsorization</option>
                <option value="normalize_categories">Standardize Category Casing &amp; Whitespace</option>
                <option value="coerce_numeric">Coerce Formatted Strings to Numeric</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Target Column (Leave on All Applicable Columns if global)
              </label>
              <select
                value={manualColumn}
                onChange={(e) => setManualColumn(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="">All Applicable Columns</option>
                {curr.columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.kind} · {c.missingCount} missing)
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => runAction(manualAction, manualColumn || null)}
              className="px-4 py-2.5 text-sm font-semibold text-white bg-[#0B1221] hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Apply Operation to Working Copy
            </button>
          </div>
        </div>
      </div>

      {/* Detected Issues & Recommendations */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-4">
          Detected Quality Issues &amp; Recommendations ({curr.recommendations.length})
        </h2>
        {curr.recommendations.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-emerald-700">
            <CheckCircle2 className="w-4 h-4" />
            <span>No data hygiene issues detected in the active working dataset.</span>
          </div>
        ) : (
          <div className="space-y-3">
            {curr.recommendations.map((rec) => (
              <div
                key={rec.id}
                className="p-4 rounded-lg border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      rec.severity === 'high'
                        ? 'text-red-600'
                        : rec.severity === 'medium'
                        ? 'text-amber-600'
                        : 'text-slate-500'
                    }`}
                  />
                  <div>
                    <div className="text-xs text-slate-500 mb-0.5">
                      {rec.severity.toUpperCase()} PRIORITY <span aria-hidden="true">·</span>{' '}
                      {rec.column ?? 'Dataset-wide'}
                    </div>
                    <div className="text-sm font-medium text-slate-900">{rec.description}</div>
                    <div className="text-xs text-slate-600 mt-0.5">{rec.recommendedAction}</div>
                  </div>
                </div>
                {rec.issueType !== 'high_cardinality' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction(rec.actionType, rec.column)}
                    className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Apply Fix
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cleaning Log & Before/After Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 mb-3">
            Cleaning Audit Log ({dataset.cleaningLogs.length})
          </h2>
          {dataset.cleaningLogs.length === 0 ? (
            <p className="text-sm text-slate-500">
              No operations applied yet. Original and working copies are identical.
            </p>
          ) : (
            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {dataset.cleaningLogs.map((log, idx) => (
                <div key={idx} className="p-3 rounded-lg border border-slate-200 text-xs">
                  <div className="font-semibold text-slate-900">
                    {log.actionType} {log.column ? `(${log.column})` : ''}
                  </div>
                  <div className="text-slate-600 mt-0.5">{log.details}</div>
                  <div className="text-slate-500 font-mono tabular-nums mt-1">
                    Rows: {log.rowsBefore} → {log.rowsAfter} · Quality: {log.qualityBefore} →{' '}
                    {log.qualityAfter}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="text-base font-semibold text-slate-900">Before / After Data Preview</h2>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setPreviewMode('cleaned')}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  previewMode === 'cleaned'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cleaned Copy
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('original')}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  previewMode === 'original'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Original Copy
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-72">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  {curr.columns.map((c) => (
                    <th key={c.name} className="py-2 px-3 font-mono whitespace-nowrap">
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewRows.slice(0, 20).map((r, i) => (
                  <tr key={i}>
                    {curr.columns.map((c) => (
                      <td key={c.name} className="py-2 px-3 whitespace-nowrap font-mono">
                        {r[c.name] === null || r[c.name] === undefined || r[c.name] === '' ? (
                          <span className="text-amber-600 italic">null</span>
                        ) : (
                          String(r[c.name])
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

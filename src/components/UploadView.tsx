import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { api } from '../api';
import type { DatasetDetail, ProblemType } from '../types';
import type { WorkspaceTab } from './DashboardHome';

interface UploadViewProps {
  activeDataset: DatasetDetail | null;
  onDatasetUploaded: (dataset: DatasetDetail) => void;
  onNavigate: (tab: WorkspaceTab) => void;
}

export function UploadView({ activeDataset, onDatasetUploaded, onNavigate }: UploadViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [customName, setCustomName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loadingSlug, setLoadingSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [samples, setSamples] = useState<
    Array<{
      slug: string;
      name: string;
      filename: string;
      domain: string;
      description: string;
      recommendedTarget: string;
      problemType: ProblemType;
      rowCount: number;
    }>
  >([]);

  useEffect(() => {
    api
      .getSamples()
      .then((res) => setSamples(res.samples))
      .catch(() => {});
  }, []);

  const processFile = async (file: File) => {
    setError(null);
    setWarning(null);
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !['csv', 'xlsx', 'xls'].includes(ext)) {
      setError('Unsupported file type. Please upload a .csv or .xlsx file.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('File exceeds the 15 MB upload limit.');
      return;
    }

    setUploading(true);
    try {
      const res = await api.uploadDataset(file, customName.trim() || undefined);
      if (res.warning) setWarning(res.warning);
      setCustomName('');
      onDatasetUploaded(res.dataset);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload dataset.');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleLoadSample = async (slug: string) => {
    setError(null);
    setWarning(null);
    setLoadingSlug(slug);
    try {
      const res = await api.loadSample(slug);
      onDatasetUploaded(res.dataset);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample dataset.');
    } finally {
      setLoadingSlug(null);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Smart Dataset Upload</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Upload structured CSV or Excel (.xlsx) files up to 15 MB. Uploaded files are parsed safely
          in memory and never executed as code.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {warning && (
        <div className="flex items-start gap-2.5 px-4 py-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{warning}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white p-6 rounded-xl border border-slate-200 space-y-4">
          <div>
            <label htmlFor="ds-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Dataset Name (Optional)
            </label>
            <input
              id="ds-name"
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="e.g., Q4 Retail Sales Cohort"
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-10 text-center transition-colors cursor-pointer ${
              dragging
                ? 'border-blue-600 bg-blue-50/60'
                : 'border-slate-300 hover:border-blue-500 bg-slate-50/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) processFile(file);
                e.target.value = '';
              }}
            />
            <Upload className="w-9 h-9 text-blue-600 mx-auto mb-3" />
            <div className="text-sm font-semibold text-slate-900">
              {uploading ? 'Parsing and profiling dataset...' : 'Drop CSV or Excel file here, or click to browse'}
            </div>
            <p className="text-xs text-slate-500 mt-1.5">
              Supports .csv and .xlsx workbooks <span aria-hidden="true">·</span> Max size 15 MB{' '}
              <span aria-hidden="true">·</span> Minimum 5 rows &amp; 2 columns
            </p>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white p-6 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-slate-900">Sample Test Datasets</h2>
            <FileSpreadsheet className="w-4 h-4 text-violet-600" />
          </div>
          <p className="text-xs text-slate-600 mb-4">
            Load a multi-domain dataset into your workspace or download the CSV file.
          </p>
          <div className="space-y-3">
            {samples.map((s) => (
              <div
                key={s.slug}
                className="p-3.5 rounded-lg border border-slate-200 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">{s.name}</div>
                  <div className="text-xs text-slate-500">
                    {s.domain} <span aria-hidden="true">·</span> {s.rowCount} rows{' '}
                    <span aria-hidden="true">·</span> {s.problemType}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={`/api/samples/${encodeURIComponent(s.slug)}/download`}
                    aria-label={`Download ${s.filename}`}
                    className="p-2 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    disabled={loadingSlug === s.slug}
                    onClick={() => handleLoadSample(s.slug)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {loadingSlug === s.slug ? 'Loading...' : 'Load'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Active Dataset Metadata & Preview */}
      {activeDataset && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Active Dataset: {activeDataset.name}
                </h2>
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {activeDataset.originalFilename} <span aria-hidden="true">·</span>{' '}
                <span className="font-mono tabular-nums">
                  {activeDataset.rowCount.toLocaleString()}
                </span>{' '}
                rows ×{' '}
                <span className="font-mono tabular-nums">{activeDataset.colCount}</span> columns{' '}
                <span aria-hidden="true">·</span>{' '}
                <span className="font-mono tabular-nums">
                  {(activeDataset.fileSize / 1024).toFixed(1)} KB
                </span>{' '}
                <span aria-hidden="true">·</span> Quality{' '}
                <span className="font-mono tabular-nums font-medium text-slate-800">
                  {activeDataset.qualityScore}/100
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('cleaning')}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                Inspect Quality &amp; Clean
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ml')}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                Train ML Models
              </button>
            </div>
          </div>

          {/* Schema Summary */}
          <div className="p-6 border-b border-slate-200 bg-slate-50/50">
            <div className="text-xs font-semibold text-slate-700 mb-3">
              Automatic Column Type Detection ({activeDataset.currentProfile.numericalColumns.length}{' '}
              Numerical · {activeDataset.currentProfile.categoricalColumns.length} Categorical ·{' '}
              {activeDataset.currentProfile.booleanColumns.length} Boolean ·{' '}
              {activeDataset.currentProfile.datetimeColumns.length} Datetime)
            </div>
            <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                    <th className="py-2.5 px-3">Column</th>
                    <th className="py-2.5 px-3">Detected Kind</th>
                    <th className="py-2.5 px-3 text-right">Non-Null</th>
                    <th className="py-2.5 px-3 text-right">Missing</th>
                    <th className="py-2.5 px-3 text-right">Unique</th>
                    <th className="py-2.5 px-3">Sample Values</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeDataset.columns.map((col) => (
                    <tr key={col.name}>
                      <td className="py-2.5 px-3 font-medium text-slate-900 font-mono">
                        {col.name}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 capitalize">{col.kind}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {col.nonNullCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {col.missingCount} ({col.missingPct}%)
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {col.uniqueCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 truncate max-w-xs">
                        {col.sampleValues.join(', ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Preview Rows */}
          <div className="p-6">
            <div className="text-xs font-semibold text-slate-700 mb-3">
              Dataset Preview (First {activeDataset.previewRows.length} rows)
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-96">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <tr>
                    <th className="py-2 px-3 text-right font-mono">#</th>
                    {activeDataset.columns.map((c) => (
                      <th key={c.name} className="py-2 px-3 whitespace-nowrap font-mono">
                        {c.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeDataset.previewRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-400">
                        {idx + 1}
                      </td>
                      {activeDataset.columns.map((c) => {
                        const val = row[c.name];
                        const isNull = val === null || val === undefined || val === '';
                        return (
                          <td
                            key={c.name}
                            className={`py-2 px-3 whitespace-nowrap ${
                              isNull
                                ? 'text-amber-600 italic'
                                : c.kind === 'numerical'
                                ? 'font-mono tabular-nums text-slate-800'
                                : 'text-slate-700'
                            }`}
                          >
                            {isNull ? 'missing' : String(val)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

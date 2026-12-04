import { useEffect, useState } from 'react';
import { Download, Sparkles } from 'lucide-react';
import { api } from '../api';
import type { DatasetDetail, MLRunResult, PredictionResponse } from '../types';
import { PlotlyChart } from './PlotlyChart';

interface PredictionViewProps {
  dataset: DatasetDetail | null;
  mlRun: MLRunResult | null;
  onGoMl: () => void;
}

interface SavedPredictionRow {
  timestamp: string;
  modelName: string;
  inputs: Record<string, string>;
  prediction: string | number;
  confidenceNote: string;
}

export function PredictionView({ dataset, mlRun, onGoMl }: PredictionViewProps) {
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [selectedModelKey, setSelectedModelKey] = useState<string>('');
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [history, setHistory] = useState<SavedPredictionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dataset || !mlRun) return;
    setSelectedModelKey(mlRun.recommendedModel);
    const defaults: Record<string, string> = {};
    for (const feat of mlRun.featureColumns) {
      const col = dataset.columns.find((c) => c.name === feat);
      if (col?.kind === 'numerical') {
        defaults[feat] = col.median !== null && col.median !== undefined ? String(col.median) : '0';
      } else {
        defaults[feat] = col?.topCategories?.[0]?.value ?? col?.sampleValues?.[0] ?? '';
      }
    }
    setInputs(defaults);
    setResult(null);
  }, [dataset?.id, mlRun?.id]);

  if (!dataset || !mlRun) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h2 className="text-lg font-bold text-slate-900 mb-2">No trained model active</h2>
        <p className="text-sm text-slate-600 mb-5">
          Train a classification or regression model in the Automated ML Lab first to unlock
          real-time predictions and local SHAP explanations.
        </p>
        <button
          type="button"
          onClick={onGoMl}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
        >
          Open Automated ML Lab
        </button>
      </div>
    );
  }

  const handlePredict = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.predict(mlRun.id, inputs, selectedModelKey);
      setResult(res.prediction);
      setHistory((prev) => [
        {
          timestamp: new Date().toISOString(),
          modelName: res.prediction.modelName,
          inputs: { ...inputs },
          prediction: res.prediction.prediction,
          confidenceNote: res.prediction.confidenceNote,
        },
        ...prev,
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prediction failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadCsv = () => {
    if (history.length === 0) return;
    const feats = mlRun.featureColumns;
    const headers = ['timestamp', 'model', ...feats, `predicted_${mlRun.targetColumn}`, 'notes'];
    const escapeCsv = (val: unknown) => {
      const s = String(val ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.join(',')];
    for (const row of history) {
      lines.push(
        [
          row.timestamp,
          row.modelName,
          ...feats.map((f) => row.inputs[f] ?? ''),
          row.prediction,
          row.confidenceNote,
        ]
          .map(escapeCsv)
          .join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dataset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-predictions.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Real-Time Prediction Studio
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Target: <span className="font-mono font-medium text-slate-900">{mlRun.targetColumn}</span>{' '}
            <span aria-hidden="true">·</span> {mlRun.problemType} <span aria-hidden="true">·</span>{' '}
            Dataset: {dataset.name}
          </p>
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download Predictions CSV ({history.length})
          </button>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Dynamic Input Form */}
        <form
          onSubmit={handlePredict}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Trained Model
            </label>
            <select
              value={selectedModelKey}
              onChange={(e) => setSelectedModelKey(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {mlRun.models.map((m) => (
                <option key={m.modelKey} value={m.modelKey}>
                  {m.modelName}
                  {m.modelKey === mlRun.recommendedModel ? ' (Recommended)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="pt-2 border-t border-slate-200 space-y-3 max-h-[440px] overflow-y-auto pr-1">
            {mlRun.featureColumns.map((feat) => {
              const col = dataset.columns.find((c) => c.name === feat);
              const cats = col?.topCategories?.map((c) => c.value) ?? [];
              const isDropdown = col?.kind === 'categorical' && cats.length > 0 && cats.length <= 20;

              return (
                <div key={feat}>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-mono font-medium text-slate-800">{feat}</label>
                    {col?.kind === 'numerical' && col.min !== null && col.max !== null && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        Range: {col.min} – {col.max}
                      </span>
                    )}
                  </div>
                  {isDropdown ? (
                    <select
                      value={inputs[feat] ?? ''}
                      onChange={(e) => setInputs((p) => ({ ...p, [feat]: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      {cats.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={col?.kind === 'numerical' ? 'number' : 'text'}
                      step="any"
                      required
                      value={inputs[feat] ?? ''}
                      onChange={(e) => setInputs((p) => ({ ...p, [feat]: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                    />
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? 'Scoring & Explaining...' : 'Generate Prediction'}
          </button>
        </form>

        {/* Prediction Outcome + Local SHAP Breakdown */}
        <div className="lg:col-span-7 space-y-6">
          {result ? (
            <>
              <div className="bg-[#0B1221] text-white rounded-xl p-6">
                <div className="text-xs text-violet-300 font-medium">
                  {result.modelName} <span aria-hidden="true">·</span> Prediction for{' '}
                  {mlRun.targetColumn}
                </div>
                <div className="text-4xl font-bold font-mono tabular-nums mt-2">
                  {typeof result.prediction === 'number'
                    ? result.prediction.toLocaleString()
                    : result.prediction}
                </div>
                <p className="text-xs text-slate-300 mt-2">{result.confidenceNote}</p>
                <p className="text-sm text-slate-200 mt-4 pt-4 border-t border-slate-800 leading-relaxed">
                  {result.narrative}
                </p>

                {result.probabilities && result.probabilities.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-slate-800 space-y-2">
                    <div className="text-xs font-medium text-slate-400">Class Probabilities</div>
                    {result.probabilities.map((p) => (
                      <div key={p.label} className="flex items-center gap-3 text-xs">
                        <span className="w-28 truncate text-slate-200">{p.label}</span>
                        <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-500 rounded-full"
                            style={{ width: `${p.probability}%` }}
                          />
                        </div>
                        <span className="w-16 text-right font-mono tabular-nums text-white">
                          {p.probability}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h3 className="text-base font-semibold text-slate-900 mb-1">
                  Individual Prediction SHAP Explanation
                </h3>
                <p className="text-xs text-slate-600 mb-3">
                  Positive bars push the score toward this outcome; negative bars pull away from
                  the baseline ({result.baselineValue}).
                </p>
                <PlotlyChart
                  traces={[
                    {
                      type: 'bar',
                      orientation: 'h',
                      y: [...result.localExplanations]
                        .slice(0, 10)
                        .reverse()
                        .map((c) => `${c.feature} = ${c.inputValue}`),
                      x: [...result.localExplanations]
                        .slice(0, 10)
                        .reverse()
                        .map((c) => c.contribution),
                      marker: {
                        color: [...result.localExplanations]
                          .slice(0, 10)
                          .reverse()
                          .map((c) => (c.contribution >= 0 ? '#2563EB' : '#7C3AED')),
                      },
                    },
                  ]}
                  layout={{
                    title: { text: 'Local Feature Contributions (SHAP)' },
                    xaxis: { title: 'Contribution to Prediction', zeroline: true },
                    margin: { t: 40, r: 24, b: 50, l: 170 },
                  }}
                  filename="local-shap-explanation"
                  height={320}
                />
              </div>
            </>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <h3 className="text-base font-semibold text-slate-900 mb-2">
                Configure inputs and click Generate Prediction
              </h3>
              <p className="text-sm text-slate-600">
                Real-time predictions compute exact feature scaling/encoding from your saved
                training pipeline alongside local Shapley attributions.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

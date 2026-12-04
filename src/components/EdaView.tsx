import { useState } from 'react';
import type { DatasetDetail } from '../types';
import { PlotlyChart } from './PlotlyChart';

interface EdaViewProps {
  dataset: DatasetDetail | null;
  onGoUpload: () => void;
}

export function EdaView({ dataset, onGoUpload }: EdaViewProps) {
  const [selectedGroupIdx, setSelectedGroupIdx] = useState(0);

  if (!dataset) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h2 className="text-lg font-bold text-slate-900 mb-2">No dataset loaded</h2>
        <p className="text-sm text-slate-600 mb-5">
          Upload or select a dataset to view descriptive statistics, correlations, and automated
          insights.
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

  const eda = dataset.eda;
  const corrCols = eda.correlations.columns;
  const corrTraces =
    corrCols.length >= 2
      ? [
          {
            type: 'heatmap',
            x: corrCols,
            y: corrCols,
            z: eda.correlations.matrix,
            text: eda.correlations.matrix.map((row) => row.map((v) => v.toFixed(2))),
            texttemplate: '%{text}',
            colorscale: [
              [0, '#1E3A8A'],
              [0.5, '#F8FAFC'],
              [1, '#6D28D9'],
            ],
            zmin: -1,
            zmax: 1,
          },
        ]
      : [];

  const corrLayout = {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: '#FFFFFF',
    font: { family: 'DM Sans, sans-serif', color: '#0F172A', size: 11 },
    margin: { t: 24, r: 24, b: 64, l: 90 },
    xaxis: { tickangle: -25, automargin: true },
    yaxis: { autorange: 'reversed', automargin: true },
  };

  const activeGroup = eda.groupAggregations[selectedGroupIdx] ?? eda.groupAggregations[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Exploratory Data Analysis (EDA)
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Shape: <span className="font-mono tabular-nums">{eda.shape.rows.toLocaleString()}</span>{' '}
          rows × <span className="font-mono tabular-nums">{eda.shape.cols}</span> columns{' '}
          <span aria-hidden="true">·</span> Est. payload:{' '}
          <span className="font-mono tabular-nums">{eda.memoryEstimateKB} KB</span>
        </p>
      </div>

      {/* Written Analytical Insights */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-3">
          Calculated Statistical Insights
        </h2>
        <ul className="space-y-2.5 text-sm text-slate-700">
          {eda.insights.map((ins, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <span className="font-mono text-xs font-semibold text-blue-600 mt-0.5">
                0{i + 1}.
              </span>
              <span>{ins}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Descriptive Statistics */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Numerical Descriptive Statistics
          </h2>
        </div>
        {eda.descriptiveStats.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">No numerical columns found in dataset.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                  <th className="py-3 px-4">Column</th>
                  <th className="py-3 px-4 text-right">Count</th>
                  <th className="py-3 px-4 text-right">Mean</th>
                  <th className="py-3 px-4 text-right">Median</th>
                  <th className="py-3 px-4 text-right">Mode</th>
                  <th className="py-3 px-4 text-right">Std Dev</th>
                  <th className="py-3 px-4 text-right">Min</th>
                  <th className="py-3 px-4 text-right">Q1 (25%)</th>
                  <th className="py-3 px-4 text-right">Q3 (75%)</th>
                  <th className="py-3 px-4 text-right">Max</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {eda.descriptiveStats.map((st) => (
                  <tr key={st.column} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                      {st.column}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {st.count.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                      {st.mean ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                      {st.median ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {st.mode ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {st.std ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {st.min ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {st.q1 ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {st.q3 ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {st.max ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Correlation Heatmap + Strong Pairs */}
      {corrCols.length >= 2 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900 mb-2">
              Pearson Correlation Matrix
            </h2>
            <PlotlyChart
              traces={corrTraces}
              layout={corrLayout}
              filename={`${dataset.name}-correlation`}
              height={380}
            />
          </div>
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900 mb-3">
              Notable Linear Pairs (|r| ≥ 0.40)
            </h2>
            {eda.correlations.strongPairs.length === 0 ? (
              <p className="text-sm text-slate-500">
                No strong linear pairs exceeded |r| = 0.40 across numerical features.
              </p>
            ) : (
              <div className="space-y-3">
                {eda.correlations.strongPairs.map((p, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg border border-slate-200 flex items-center justify-between text-xs"
                  >
                    <div className="font-mono text-slate-800">
                      {p.colA} ↔ {p.colB}
                    </div>
                    <div
                      className={`font-mono tabular-nums font-semibold ${
                        p.r > 0 ? 'text-blue-700' : 'text-violet-700'
                      }`}
                    >
                      r = {p.r}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Group-By Aggregations & Categorical Distributions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h2 className="text-base font-semibold text-slate-900">Group-By Aggregations</h2>
            {eda.groupAggregations.length > 0 && (
              <select
                value={selectedGroupIdx}
                onChange={(e) => setSelectedGroupIdx(Number(e.target.value))}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {eda.groupAggregations.map((g, i) => (
                  <option key={`${g.groupBy}_${g.metric}`} value={i}>
                    {g.metric} grouped by {g.groupBy}
                  </option>
                ))}
              </select>
            )}
          </div>
          {activeGroup ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2 px-3">{activeGroup.groupBy}</th>
                    <th className="py-2 px-3 text-right">Count</th>
                    <th className="py-2 px-3 text-right">Mean</th>
                    <th className="py-2 px-3 text-right">Sum</th>
                    <th className="py-2 px-3 text-right">Min / Max</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeGroup.groups.map((grp) => (
                    <tr key={grp.category}>
                      <td className="py-2.5 px-3 font-medium text-slate-900">{grp.category}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {grp.count}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                        {grp.mean.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {grp.sum.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {grp.min} – {grp.max}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              No low-cardinality categorical + numeric column combinations available for grouping.
            </p>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 mb-4">
            Categorical Frequency Distributions
          </h2>
          {eda.categoricalBreakdowns.length === 0 ? (
            <p className="text-sm text-slate-500">No low-cardinality categorical columns found.</p>
          ) : (
            <div className="space-y-4 max-h-96 overflow-y-auto pr-1">
              {eda.categoricalBreakdowns.map((cat) => (
                <div key={cat.column} className="pb-3 border-b border-slate-100 last:border-0">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-mono font-semibold text-slate-900">{cat.column}</span>
                    <span className="text-slate-500">{cat.uniqueCount} unique</span>
                  </div>
                  <div className="space-y-1.5">
                    {cat.frequencies.slice(0, 5).map((f) => (
                      <div key={f.value} className="flex items-center gap-3 text-xs">
                        <span className="w-32 truncate text-slate-700">{f.value}</span>
                        <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-violet-600 rounded-full"
                            style={{ width: `${f.pct}%` }}
                          />
                        </div>
                        <span className="w-20 text-right font-mono tabular-nums text-slate-600">
                          {f.count} ({f.pct}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { api } from '../api';
import type { DatasetDetail } from '../types';
import { PlotlyChart } from './PlotlyChart';

interface VisualizationViewProps {
  dataset: DatasetDetail | null;
  onGoUpload: () => void;
}

const CHART_TYPES = [
  { key: 'histogram', label: 'Histogram' },
  { key: 'bar', label: 'Bar Chart (Mean)' },
  { key: 'line', label: 'Line Chart' },
  { key: 'pie', label: 'Pie / Donut Chart' },
  { key: 'box', label: 'Box Plot' },
  { key: 'scatter', label: 'Scatter Plot' },
  { key: 'heatmap', label: 'Density Heatmap' },
  { key: 'correlation', label: 'Correlation Matrix' },
  { key: 'countplot', label: 'Count Plot' },
  { key: 'pairplot', label: 'Pair Plot (SPLOM)' },
] as const;

export function VisualizationView({ dataset, onGoUpload }: VisualizationViewProps) {
  const [chartType, setChartType] = useState<string>('histogram');
  const [xColumn, setXColumn] = useState<string>('');
  const [yColumn, setYColumn] = useState<string>('');
  const [groupColumn, setGroupColumn] = useState<string>('__NONE__');
  const [filterColumn, setFilterColumn] = useState<string>('');
  const [filterValue, setFilterValue] = useState<string>('__ALL__');
  const [chartData, setChartData] = useState<{
    traces: Record<string, unknown>[];
    layout: Record<string, unknown>;
    filteredRowCount: number;
    totalRowCount: number;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dataset) return;
    const nums = dataset.currentProfile.numericalColumns;
    const cats = dataset.currentProfile.categoricalColumns;
    setXColumn(nums[0] ?? dataset.columns[0]?.name ?? '');
    setYColumn(nums[1] ?? nums[0] ?? dataset.columns[1]?.name ?? '');
    setGroupColumn('__NONE__');
    setFilterColumn(cats[0] ?? '');
    setFilterValue('__ALL__');
  }, [dataset?.id]);

  useEffect(() => {
    if (!dataset || !xColumn) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getChartData(dataset.id, {
        chartType,
        xColumn,
        yColumn,
        groupColumn,
        filterColumn: filterColumn || undefined,
        filterValue,
      })
      .then((res) => {
        if (!cancelled) setChartData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to build chart.');
          setChartData(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dataset?.id, chartType, xColumn, yColumn, groupColumn, filterColumn, filterValue]);

  if (!dataset) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h2 className="text-lg font-bold text-slate-900 mb-2">No dataset loaded</h2>
        <p className="text-sm text-slate-600 mb-5">
          Upload or select a dataset to build interactive Plotly histograms, box plots, heatmaps,
          and pair plots.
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

  const filterColInfo = dataset.columns.find((c) => c.name === filterColumn);
  const filterOptions = filterColInfo?.topCategories?.map((c) => c.value) ?? [];

  const needsY = ['bar', 'line', 'scatter', 'heatmap'].includes(chartType);
  const needsX = !['correlation', 'pairplot'].includes(chartType);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Interactive Visualization Studio
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Explore distributions, relationships, and filtered segments with downloadable Plotly
          visualizations.
        </p>
      </div>

      {/* Chart Type Selector Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-wrap gap-1.5">
          {CHART_TYPES.map((ct) => (
            <button
              key={ct.key}
              type="button"
              onClick={() => setChartType(ct.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                chartType === ct.key
                  ? 'bg-[#0B1221] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {ct.label}
            </button>
          ))}
        </div>

        {/* Axis, Group & Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-4 pt-4 border-t border-slate-200">
          {needsX && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">X / Primary Column</label>
              <select
                value={xColumn}
                onChange={(e) => setXColumn(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {dataset.columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.kind})
                  </option>
                ))}
              </select>
            </div>
          )}

          {needsY && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Y Column</label>
              <select
                value={yColumn}
                onChange={(e) => setYColumn(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {dataset.columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.kind})
                  </option>
                ))}
              </select>
            </div>
          )}

          {['histogram', 'line', 'box', 'scatter'].includes(chartType) && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Compare Category (Group)
              </label>
              <select
                value={groupColumn}
                onChange={(e) => setGroupColumn(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="__NONE__">None</option>
                {dataset.currentProfile.categoricalColumns
                  .filter((c) => !dataset.currentProfile.highCardinalityColumns.includes(c))
                  .map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Filter Column</label>
            <select
              value={filterColumn}
              onChange={(e) => {
                setFilterColumn(e.target.value);
                setFilterValue('__ALL__');
              }}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">No Filter</option>
              {dataset.currentProfile.categoricalColumns
                .filter((c) => !dataset.currentProfile.highCardinalityColumns.includes(c))
                .map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
            </select>
          </div>

          {filterColumn && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Filter Value</label>
              <select
                value={filterValue}
                onChange={(e) => setFilterValue(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="__ALL__">All Values</option>
                {filterOptions.map((val) => (
                  <option key={val} value={val}>
                    {val}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        {error && (
          <div className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg mb-4">
            {error}
          </div>
        )}
        {loading ? (
          <div className="h-[460px] flex items-center justify-center text-sm text-slate-500">
            Computing interactive visualization...
          </div>
        ) : chartData ? (
          <div>
            <div className="text-xs text-slate-500 mb-1">
              Showing{' '}
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {chartData.filteredRowCount.toLocaleString()}
              </span>{' '}
              of{' '}
              <span className="font-mono tabular-nums">
                {chartData.totalRowCount.toLocaleString()}
              </span>{' '}
              records
            </div>
            <PlotlyChart
              traces={chartData.traces}
              layout={chartData.layout}
              filename={`${dataset.name}-${chartType}`}
              height={460}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

import type { DatasetProfile, EDAResult } from '../src/types.ts';
import type { RawRow } from './upload.ts';

export interface ChartSpecRequest {
  chartType:
    | 'histogram'
    | 'bar'
    | 'line'
    | 'pie'
    | 'box'
    | 'scatter'
    | 'heatmap'
    | 'correlation'
    | 'countplot'
    | 'pairplot';
  xColumn?: string;
  yColumn?: string;
  groupColumn?: string;
  filterColumn?: string;
  filterValue?: string;
}

export function buildPlotlyChartPayload(
  rows: RawRow[],
  profile: DatasetProfile,
  eda: EDAResult,
  spec: ChartSpecRequest
) {
  // Optional filter
  let filteredRows = rows;
  if (spec.filterColumn && spec.filterValue && spec.filterValue !== '__ALL__') {
    filteredRows = rows.filter((r) => String(r[spec.filterColumn!] ?? '') === spec.filterValue);
  }

  const xCol = spec.xColumn || profile.numericalColumns[0] || profile.columns[0]?.name;
  const yCol =
    spec.yColumn ||
    profile.numericalColumns[1] ||
    profile.numericalColumns[0] ||
    profile.columns[1]?.name;
  const groupCol = spec.groupColumn && spec.groupColumn !== '__NONE__' ? spec.groupColumn : undefined;

  const palette = ['#2563EB', '#7C3AED', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#6366F1', '#14B8A6'];

  // Sample rows to max 2000 for smooth browser rendering on scatter/pairplot
  const sampleRows =
    filteredRows.length > 2000
      ? filteredRows.filter((_, idx) => idx % Math.ceil(filteredRows.length / 2000) === 0)
      : filteredRows;

  const traces: Record<string, unknown>[] = [];
  const layout: Record<string, unknown> = {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: '#FFFFFF',
    font: { family: 'DM Sans, sans-serif', color: '#0F172A', size: 12 },
    margin: { t: 48, r: 24, b: 56, l: 64 },
    colorway: palette,
    hovermode: 'closest',
  };

  if (spec.chartType === 'correlation') {
    const cols = eda.correlations.columns;
    if (cols.length < 2) {
      return { error: 'At least 2 numerical columns are required for a correlation matrix.' };
    }
    const z = eda.correlations.matrix;
    const text = z.map((row) => row.map((v) => v.toFixed(2)));
    traces.push({
      type: 'heatmap',
      x: cols,
      y: cols,
      z,
      text,
      texttemplate: '%{text}',
      colorscale: [
        [0, '#1E3A8A'],
        [0.5, '#F8FAFC'],
        [1, '#6D28D9'],
      ],
      zmin: -1,
      zmax: 1,
      hoverongaps: false,
    });
    layout.title = { text: 'Pearson Correlation Matrix', font: { family: 'Plus Jakarta Sans', size: 15 } };
    layout.xaxis = { tickangle: -30, automargin: true };
    layout.yaxis = { autorange: 'reversed', automargin: true };
  } else if (spec.chartType === 'heatmap') {
    const catX = xCol;
    const catY = yCol;
    const xCats = Array.from(new Set(filteredRows.map((r) => String(r[catX] ?? 'Missing')))).slice(0, 15);
    const yCats = Array.from(new Set(filteredRows.map((r) => String(r[catY] ?? 'Missing')))).slice(0, 15);
    const z = yCats.map((yc) =>
      xCats.map((xc) => {
        let count = 0;
        for (const r of filteredRows) {
          if (String(r[catX] ?? 'Missing') === xc && String(r[catY] ?? 'Missing') === yc) count++;
        }
        return count;
      })
    );
    traces.push({
      type: 'heatmap',
      x: xCats,
      y: yCats,
      z,
      colorscale: 'Blues',
    });
    layout.title = { text: `Density Heatmap: ${catX} vs ${catY}` };
    layout.xaxis = { title: catX, automargin: true };
    layout.yaxis = { title: catY, automargin: true };
  } else if (spec.chartType === 'histogram') {
    if (groupCol) {
      const groups = Array.from(new Set(filteredRows.map((r) => String(r[groupCol] ?? 'Missing')))).slice(0, 6);
      groups.forEach((g, idx) => {
        traces.push({
          type: 'histogram',
          name: g,
          x: filteredRows
            .filter((r) => String(r[groupCol] ?? 'Missing') === g)
            .map((r) => r[xCol])
            .filter((v) => v !== null && v !== undefined),
          opacity: 0.72,
          marker: { color: palette[idx % palette.length] },
        });
      });
      layout.barmode = 'overlay';
    } else {
      traces.push({
        type: 'histogram',
        x: filteredRows.map((r) => r[xCol]).filter((v) => v !== null && v !== undefined),
        marker: { color: '#2563EB', line: { color: '#1E40AF', width: 1 } },
      });
    }
    layout.title = { text: `Distribution of ${xCol}` };
    layout.xaxis = { title: xCol, gridcolor: '#F1F5F9' };
    layout.yaxis = { title: 'Count', gridcolor: '#F1F5F9' };
  } else if (spec.chartType === 'countplot') {
    const counts = new Map<string, number>();
    for (const r of filteredRows) {
      const k = String(r[xCol] ?? 'Missing');
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 20);
    traces.push({
      type: 'bar',
      x: sorted.map(([k]) => k),
      y: sorted.map(([, v]) => v),
      marker: { color: '#7C3AED' },
    });
    layout.title = { text: `Category Frequency: ${xCol}` };
    layout.xaxis = { title: xCol, tickangle: -25, automargin: true };
    layout.yaxis = { title: 'Record Count', gridcolor: '#F1F5F9' };
  } else if (spec.chartType === 'bar') {
    const buckets = new Map<string, number[]>();
    for (const r of filteredRows) {
      const k = String(r[xCol] ?? 'Missing');
      const v = Number(r[yCol]);
      if (!Number.isFinite(v)) continue;
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k)!.push(v);
    }
    const entries = Array.from(buckets.entries())
      .map(([k, arr]) => ({ k, mean: arr.reduce((a, b) => a + b, 0) / arr.length }))
      .sort((a, b) => b.mean - a.mean)
      .slice(0, 20);

    traces.push({
      type: 'bar',
      x: entries.map((e) => e.k),
      y: entries.map((e) => Number(e.mean.toFixed(3))),
      marker: { color: '#2563EB' },
    });
    layout.title = { text: `Average ${yCol} by ${xCol}` };
    layout.xaxis = { title: xCol, tickangle: -25, automargin: true };
    layout.yaxis = { title: `Mean ${yCol}`, gridcolor: '#F1F5F9' };
  } else if (spec.chartType === 'line') {
    if (groupCol) {
      const groups = Array.from(new Set(sampleRows.map((r) => String(r[groupCol] ?? 'Missing')))).slice(0, 6);
      groups.forEach((g, idx) => {
        const sub = sampleRows.filter((r) => String(r[groupCol] ?? 'Missing') === g);
        traces.push({
          type: 'scatter',
          mode: 'lines+markers',
          name: g,
          x: sub.map((r, i) => r[xCol] ?? i),
          y: sub.map((r) => r[yCol]),
          line: { color: palette[idx % palette.length], width: 2 },
          marker: { size: 5 },
        });
      });
    } else {
      traces.push({
        type: 'scatter',
        mode: 'lines+markers',
        x: sampleRows.map((r, i) => r[xCol] ?? i),
        y: sampleRows.map((r) => r[yCol]),
        line: { color: '#2563EB', width: 2 },
        marker: { size: 5 },
      });
    }
    layout.title = { text: `${yCol} across ${xCol}` };
    layout.xaxis = { title: xCol, gridcolor: '#F1F5F9' };
    layout.yaxis = { title: yCol, gridcolor: '#F1F5F9' };
  } else if (spec.chartType === 'pie') {
    const counts = new Map<string, number>();
    for (const r of filteredRows) {
      const k = String(r[xCol] ?? 'Missing');
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10);
    traces.push({
      type: 'pie',
      labels: top.map(([k]) => k),
      values: top.map(([, v]) => v),
      hole: 0.42,
      marker: { colors: palette },
      textinfo: 'label+percent',
    });
    layout.title = { text: `Composition of ${xCol}` };
  } else if (spec.chartType === 'box') {
    if (groupCol) {
      const groups = Array.from(new Set(filteredRows.map((r) => String(r[groupCol] ?? 'Missing')))).slice(0, 10);
      groups.forEach((g, idx) => {
        traces.push({
          type: 'box',
          name: g,
          y: filteredRows
            .filter((r) => String(r[groupCol] ?? 'Missing') === g)
            .map((r) => Number(r[xCol]))
            .filter((n) => Number.isFinite(n)),
          marker: { color: palette[idx % palette.length] },
        });
      });
    } else {
      traces.push({
        type: 'box',
        name: xCol,
        y: filteredRows.map((r) => Number(r[xCol])).filter((n) => Number.isFinite(n)),
        marker: { color: '#2563EB' },
        boxpoints: 'outliers',
      });
    }
    layout.title = { text: `Box Plot & Outlier Spread: ${xCol}` };
    layout.yaxis = { title: xCol, gridcolor: '#F1F5F9' };
  } else if (spec.chartType === 'scatter') {
    if (groupCol) {
      const groups = Array.from(new Set(sampleRows.map((r) => String(r[groupCol] ?? 'Missing')))).slice(0, 8);
      groups.forEach((g, idx) => {
        const sub = sampleRows.filter((r) => String(r[groupCol] ?? 'Missing') === g);
        traces.push({
          type: 'scatter',
          mode: 'markers',
          name: g,
          x: sub.map((r) => r[xCol]),
          y: sub.map((r) => r[yCol]),
          marker: { color: palette[idx % palette.length], size: 7, opacity: 0.78 },
        });
      });
    } else {
      traces.push({
        type: 'scatter',
        mode: 'markers',
        x: sampleRows.map((r) => r[xCol]),
        y: sampleRows.map((r) => r[yCol]),
        marker: { color: '#2563EB', size: 7, opacity: 0.72 },
      });
    }
    layout.title = { text: `${yCol} vs ${xCol}` };
    layout.xaxis = { title: xCol, gridcolor: '#F1F5F9' };
    layout.yaxis = { title: yCol, gridcolor: '#F1F5F9' };
  } else if (spec.chartType === 'pairplot') {
    const numCols = profile.numericalColumns.slice(0, 4);
    if (numCols.length < 2) {
      return { error: 'At least 2 numerical columns are required for a pair plot.' };
    }
    const dimensions = numCols.map((col) => ({
      label: col,
      values: sampleRows.map((r) => (typeof r[col] === 'number' ? r[col] : Number(r[col]))),
    }));
    traces.push({
      type: 'splom',
      dimensions,
      marker: {
        color: '#2563EB',
        size: 5,
        opacity: 0.65,
      },
    });
    layout.title = { text: `Pair Plot Matrix (${numCols.join(', ')})` };
    layout.dragmode = 'select';
    layout.hovermode = 'closest';
  }

  return {
    traces,
    layout,
    filteredRowCount: filteredRows.length,
    totalRowCount: rows.length,
  };
}

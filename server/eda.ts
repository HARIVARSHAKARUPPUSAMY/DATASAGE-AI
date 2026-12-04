import type { DatasetProfile, EDAResult } from '../src/types.ts';
import type { RawRow } from './upload.ts';

function pearsonCorrelation(x: number[], y: number[]): number {
  const n = x.length;
  if (n < 3) return 0;
  const meanX = x.reduce((a, b) => a + b, 0) / n;
  const meanY = y.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  if (denom < 1e-12) return 0;
  return Number((num / denom).toFixed(4));
}

export function runEDA(rows: RawRow[], profile: DatasetProfile): EDAResult {
  const numCols = profile.numericalColumns;
  const catCols = profile.categoricalColumns.filter((c) => !profile.highCardinalityColumns.includes(c));

  const descriptiveStats = numCols.map((col) => {
    const info = profile.columns.find((c) => c.name === col)!;
    return {
      column: col,
      count: info.nonNullCount,
      mean: info.mean ?? null,
      median: info.median ?? null,
      mode: info.mode ?? null,
      std: info.std ?? null,
      min: info.min ?? null,
      q1: info.q1 ?? null,
      q3: info.q3 ?? null,
      max: info.max ?? null,
    };
  });

  // Correlation matrix across up to 12 numerical columns
  const corrCols = numCols.slice(0, 12);
  const matrix: number[][] = corrCols.map(() => corrCols.map(() => 0));
  const strongPairs: Array<{ colA: string; colB: string; r: number }> = [];

  for (let i = 0; i < corrCols.length; i++) {
    matrix[i][i] = 1;
    for (let j = i + 1; j < corrCols.length; j++) {
      const colA = corrCols[i];
      const colB = corrCols[j];
      const xs: number[] = [];
      const ys: number[] = [];
      for (const row of rows) {
        const a = typeof row[colA] === 'number' ? (row[colA] as number) : Number(row[colA]);
        const b = typeof row[colB] === 'number' ? (row[colB] as number) : Number(row[colB]);
        if (row[colA] !== null && row[colB] !== null && Number.isFinite(a) && Number.isFinite(b)) {
          xs.push(a);
          ys.push(b);
        }
      }
      const r = pearsonCorrelation(xs, ys);
      matrix[i][j] = r;
      matrix[j][i] = r;
      if (Math.abs(r) >= 0.4) {
        strongPairs.push({ colA, colB, r });
      }
    }
  }
  strongPairs.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));

  const categoricalBreakdowns = catCols.slice(0, 8).map((col) => {
    const info = profile.columns.find((c) => c.name === col)!;
    return {
      column: col,
      uniqueCount: info.uniqueCount,
      frequencies: info.topCategories ?? [],
    };
  });

  // Group-by aggregations: pick up to 3 categorical columns with 2-12 unique values and up to 2 key numerical columns
  const groupableCats = profile.columns
    .filter((c) => c.kind === 'categorical' && c.uniqueCount >= 2 && c.uniqueCount <= 12)
    .slice(0, 3);
  const primaryNums = numCols.slice(0, 2);

  const groupAggregations: EDAResult['groupAggregations'] = [];
  for (const catCol of groupableCats) {
    for (const metric of primaryNums) {
      const buckets = new Map<string, number[]>();
      for (const row of rows) {
        const catVal = row[catCol.name];
        const numVal = row[metric];
        if (catVal === null || catVal === undefined || numVal === null || numVal === undefined) continue;
        const num = typeof numVal === 'number' ? numVal : Number(numVal);
        if (!Number.isFinite(num)) continue;
        const k = String(catVal);
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k)!.push(num);
      }
      const groups = Array.from(buckets.entries())
        .map(([category, vals]) => {
          const sum = vals.reduce((a, b) => a + b, 0);
          return {
            category,
            count: vals.length,
            mean: Number((sum / vals.length).toFixed(3)),
            sum: Number(sum.toFixed(2)),
            min: Number(Math.min(...vals).toFixed(3)),
            max: Number(Math.max(...vals).toFixed(3)),
          };
        })
        .sort((a, b) => b.mean - a.mean);
      if (groups.length >= 2) {
        groupAggregations.push({ groupBy: catCol.name, metric, groups });
      }
    }
  }

  // Generate factual written insights strictly from calculated numbers
  const insights: string[] = [];
  insights.push(
    `Dataset contains ${profile.rowCount.toLocaleString()} records across ${profile.colCount} columns (${profile.numericalColumns.length} numerical, ${profile.categoricalColumns.length} categorical, ${profile.booleanColumns.length} boolean, ${profile.datetimeColumns.length} datetime).`
  );

  if (profile.totalMissingCells > 0) {
    const worstMissing = [...profile.columns]
      .filter((c) => c.missingCount > 0)
      .sort((a, b) => b.missingPct - a.missingPct)[0];
    insights.push(
      `Overall missing rate is ${profile.missingPct}% (${profile.totalMissingCells.toLocaleString()} cells). Highest missingness occurs in "${worstMissing.name}" at ${worstMissing.missingPct}%.`
    );
  } else {
    insights.push('Zero missing values detected across all columns (100% cell completeness).');
  }

  if (profile.duplicateCount > 0) {
    insights.push(
      `Found ${profile.duplicateCount.toLocaleString()} duplicate records that may inflate model training metrics if not removed.`
    );
  }

  if (strongPairs.length > 0) {
    const top = strongPairs[0];
    const dir = top.r > 0 ? 'positive' : 'negative';
    insights.push(
      `Strongest linear correlation is between "${top.colA}" and "${top.colB}" (Pearson r = ${top.r}, ${dir} association).`
    );
  } else if (corrCols.length >= 2) {
    insights.push(
      'No strong linear correlations (|r| >= 0.40) observed among numeric features; non-linear tree or boosting models may capture complex interactions better than linear models.'
    );
  }

  const skewedCols = profile.columns.filter(
    (c) => c.kind === 'numerical' && c.skewness !== null && c.skewness !== undefined && Math.abs(c.skewness) > 1
  );
  if (skewedCols.length > 0) {
    insights.push(
      `Skewed numeric distributions (|skew| > 1.0) detected in ${skewedCols.map((c) => `"${c.name}" (${c.skewness})`).slice(0, 3).join(', ')}. Median statistics are more representative than means for these fields.`
    );
  }

  if (groupAggregations.length > 0) {
    const g = groupAggregations[0];
    const topGrp = g.groups[0];
    const botGrp = g.groups[g.groups.length - 1];
    insights.push(
      `Grouped by "${g.groupBy}", "${topGrp.category}" leads in average "${g.metric}" (${topGrp.mean.toLocaleString()}) compared to "${botGrp.category}" (${botGrp.mean.toLocaleString()}).`
    );
  }

  const jsonBytes = Buffer.byteLength(JSON.stringify(rows), 'utf8');

  return {
    shape: { rows: profile.rowCount, cols: profile.colCount },
    memoryEstimateKB: Number((jsonBytes / 1024).toFixed(1)),
    descriptiveStats,
    correlations: { columns: corrCols, matrix, strongPairs },
    categoricalBreakdowns,
    groupAggregations,
    insights,
  };
}

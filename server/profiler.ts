import type {
  CleaningRecommendation,
  ColumnKind,
  ColumnProfile,
  DatasetProfile,
  QualityBreakdown,
} from '../src/types.ts';
import type { RawRow } from './upload.ts';

function isDateLike(val: string): boolean {
  if (val.length < 6 || val.length > 32) return false;
  if (/^\d+$/.test(val)) return false;
  if (!/[-/:]/.test(val)) return false;
  const parsed = Date.parse(val);
  return !Number.isNaN(parsed);
}

function tryNumericCoerce(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'boolean') return null;
  if (typeof val !== 'string') return null;
  const cleaned = val.trim().replace(/[$,%]/g, '').replace(/,/g, '');
  if (cleaned === '' || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

export function computeStats(nums: number[]) {
  if (nums.length === 0) {
    return {
      mean: null,
      median: null,
      mode: null,
      std: null,
      min: null,
      max: null,
      q1: null,
      q3: null,
      iqr: null,
      skewness: null,
      outlierCount: 0,
    };
  }
  const sorted = [...nums].sort((a, b) => a - b);
  const n = sorted.length;
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / n;
  const median = quantile(sorted, 0.5);
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;
  const min = sorted[0];
  const max = sorted[n - 1];

  const variance =
    n > 1 ? sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1) : 0;
  const std = Math.sqrt(variance);

  // Mode
  const freq = new Map<number, number>();
  let modeVal = sorted[0];
  let modeCount = 0;
  for (const v of sorted) {
    const rounded = Number(v.toFixed(4));
    const c = (freq.get(rounded) ?? 0) + 1;
    freq.set(rounded, c);
    if (c > modeCount) {
      modeCount = c;
      modeVal = rounded;
    }
  }

  // Skewness
  let skewness = 0;
  if (std > 1e-12 && n > 2) {
    const m3 = sorted.reduce((acc, v) => acc + ((v - mean) / std) ** 3, 0) / n;
    skewness = Number(m3.toFixed(3));
  }

  // IQR Outliers
  let outlierCount = 0;
  if (iqr > 0) {
    const low = q1 - 1.5 * iqr;
    const high = q3 + 1.5 * iqr;
    for (const v of sorted) {
      if (v < low || v > high) outlierCount++;
    }
  }

  return {
    mean: Number(mean.toFixed(4)),
    median: Number(median.toFixed(4)),
    mode: modeVal,
    std: Number(std.toFixed(4)),
    min: Number(min.toFixed(4)),
    max: Number(max.toFixed(4)),
    q1: Number(q1.toFixed(4)),
    q3: Number(q3.toFixed(4)),
    iqr: Number(iqr.toFixed(4)),
    skewness,
    outlierCount,
  };
}

export function profileDataset(rows: RawRow[], columns?: string[]): DatasetProfile {
  const colNames = columns && columns.length > 0 ? columns : Object.keys(rows[0] ?? {});
  const rowCount = rows.length;
  const colCount = colNames.length;

  // Duplicate detection
  const rowHashes = new Set<string>();
  let duplicateCount = 0;
  for (const row of rows) {
    const key = colNames.map((c) => JSON.stringify(row[c] ?? null)).join('|');
    if (rowHashes.has(key)) {
      duplicateCount++;
    } else {
      rowHashes.add(key);
    }
  }

  let totalMissingCells = 0;
  let totalOutliers = 0;
  let inconsistencyIssues = 0;
  let invalidTypeIssues = 0;

  const columnProfiles: ColumnProfile[] = [];
  const numericalColumns: string[] = [];
  const categoricalColumns: string[] = [];
  const booleanColumns: string[] = [];
  const datetimeColumns: string[] = [];
  const highCardinalityColumns: string[] = [];
  const recommendations: CleaningRecommendation[] = [];

  if (duplicateCount > 0) {
    recommendations.push({
      id: 'rec_duplicates',
      column: null,
      issueType: 'duplicates',
      severity: duplicateCount / Math.max(1, rowCount) > 0.05 ? 'high' : 'medium',
      description: `Detected ${duplicateCount.toLocaleString()} exact duplicate rows (${((duplicateCount / Math.max(1, rowCount)) * 100).toFixed(1)}%).`,
      recommendedAction: 'Remove duplicate records to avoid biased aggregations and inflated validation scores.',
      actionType: 'drop_duplicates',
    });
  }

  for (const col of colNames) {
    const nonNullValues: Array<string | number | boolean> = [];
    let missingCount = 0;
    let pureNumCount = 0;
    let coercibleNumCount = 0;
    let boolCount = 0;
    let dateCount = 0;

    for (const row of rows) {
      const val = row[col];
      if (val === null || val === undefined || val === '') {
        missingCount++;
        continue;
      }
      nonNullValues.push(val);
      if (typeof val === 'number') {
        pureNumCount++;
        coercibleNumCount++;
      } else if (typeof val === 'boolean') {
        boolCount++;
      } else if (typeof val === 'string') {
        const lower = val.trim().toLowerCase();
        if (lower === 'true' || lower === 'false') {
          boolCount++;
        } else if (tryNumericCoerce(val) !== null) {
          coercibleNumCount++;
        } else if (isDateLike(val.trim())) {
          dateCount++;
        }
      }
    }

    totalMissingCells += missingCount;
    const nonNullCount = nonNullValues.length;
    const missingPct = rowCount > 0 ? Number(((missingCount / rowCount) * 100).toFixed(2)) : 0;

    // Determine column kind
    let kind: ColumnKind = 'categorical';
    if (nonNullCount > 0) {
      if (boolCount / nonNullCount >= 0.9) {
        kind = 'boolean';
      } else if (coercibleNumCount / nonNullCount >= 0.8) {
        kind = 'numerical';
      } else if (dateCount / nonNullCount >= 0.8) {
        kind = 'datetime';
      }
    }

    // Track invalid entries if numerical column has stray non-numeric strings
    let invalidCount = 0;
    const nums: number[] = [];
    if (kind === 'numerical') {
      for (const v of nonNullValues) {
        const coerced = tryNumericCoerce(v);
        if (coerced !== null) {
          nums.push(coerced);
        } else {
          invalidCount++;
        }
      }
      if (pureNumCount < coercibleNumCount || invalidCount > 0) {
        invalidTypeIssues++;
        recommendations.push({
          id: `rec_type_${col}`,
          column: col,
          issueType: 'type_mismatch',
          severity: invalidCount > 0 ? 'high' : 'medium',
          description:
            invalidCount > 0
              ? `Column "${col}" is primarily numeric but contains ${invalidCount} non-numeric entries or formatted strings.`
              : `Column "${col}" contains formatted numeric strings (e.g. currency/commas) stored as text.`,
          recommendedAction: `Coerce "${col}" to pure numeric values and mark unparseable entries as missing.`,
          actionType: 'coerce_numeric',
        });
      }
    }

    // Frequency & cardinality & inconsistency check
    const rawFreq = new Map<string, number>();
    const canonicalGroups = new Map<string, Set<string>>();
    for (const v of nonNullValues) {
      const str = String(v);
      rawFreq.set(str, (rawFreq.get(str) ?? 0) + 1);
      const canonical = str.trim().toLowerCase().replace(/\s+/g, ' ');
      if (!canonicalGroups.has(canonical)) canonicalGroups.set(canonical, new Set());
      canonicalGroups.get(canonical)!.add(str);
    }

    const uniqueCount = rawFreq.size;
    const highCardinality =
      kind === 'categorical' &&
      uniqueCount > 25 &&
      nonNullCount > 0 &&
      uniqueCount / nonNullCount > 0.5;

    const inconsistentSamples: string[] = [];
    if (kind === 'categorical') {
      for (const variants of canonicalGroups.values()) {
        if (variants.size > 1) {
          inconsistentSamples.push(...Array.from(variants).slice(0, 3));
        }
      }
    }
    const inconsistentCategories = inconsistentSamples.length > 0;
    if (inconsistentCategories) {
      inconsistencyIssues++;
      recommendations.push({
        id: `rec_cat_${col}`,
        column: col,
        issueType: 'inconsistent_categories',
        severity: 'medium',
        description: `Column "${col}" has inconsistent casing or whitespace variants (e.g., ${inconsistentSamples.slice(0, 4).map((s) => `"${s}"`).join(', ')}).`,
        recommendedAction: `Normalize whitespace and unify category casing in "${col}".`,
        actionType: 'normalize_categories',
      });
    }

    if (highCardinality) {
      highCardinalityColumns.push(col);
      recommendations.push({
        id: `rec_card_${col}`,
        column: col,
        issueType: 'high_cardinality',
        severity: 'low',
        description: `Column "${col}" has high cardinality (${uniqueCount} unique values across ${nonNullCount} rows). Likely an identifier or free-text field.`,
        recommendedAction: `Exclude "${col}" from ML feature encoding or apply selective grouping.`,
        actionType: 'normalize_categories',
      });
    }

    const topCategories = Array.from(rawFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([value, count]) => ({
        value,
        count,
        pct: nonNullCount > 0 ? Number(((count / nonNullCount) * 100).toFixed(1)) : 0,
      }));

    const sampleValues = Array.from(rawFreq.keys()).slice(0, 5);
    const numStats = kind === 'numerical' ? computeStats(nums) : null;
    const outlierCount = numStats?.outlierCount ?? 0;
    totalOutliers += outlierCount;

    if (missingCount > 0) {
      recommendations.push({
        id: `rec_missing_${col}`,
        column: col,
        issueType: 'missing',
        severity: missingPct > 15 ? 'high' : 'medium',
        description: `Column "${col}" has ${missingCount.toLocaleString()} missing values (${missingPct}%).`,
        recommendedAction:
          kind === 'numerical'
            ? `Impute missing values in "${col}" using median (${numStats?.median ?? 'N/A'}) or mean.`
            : `Impute missing values in "${col}" using mode ("${topCategories[0]?.value ?? 'Unknown'}").`,
        actionType: kind === 'numerical' ? 'impute_median' : 'impute_mode',
      });
    }

    if (kind === 'numerical' && outlierCount > 0) {
      const outlierPct = (outlierCount / Math.max(1, nums.length)) * 100;
      if (outlierPct >= 1) {
        recommendations.push({
          id: `rec_outlier_${col}`,
          column: col,
          issueType: 'outliers',
          severity: outlierPct > 5 ? 'high' : 'low',
          description: `Column "${col}" has ${outlierCount} IQR outliers (${outlierPct.toFixed(1)}% outside 1.5x IQR).`,
          recommendedAction: `Cap extreme outliers in "${col}" using IQR Winsorization bounds.`,
          actionType: 'cap_outliers_iqr',
        });
      }
    }

    if (kind === 'numerical') numericalColumns.push(col);
    else if (kind === 'boolean') booleanColumns.push(col);
    else if (kind === 'datetime') datetimeColumns.push(col);
    else categoricalColumns.push(col);

    columnProfiles.push({
      name: col,
      kind,
      rawType: kind === 'numerical' ? 'float64' : kind === 'boolean' ? 'bool' : kind === 'datetime' ? 'datetime64' : 'object',
      nonNullCount,
      missingCount,
      missingPct,
      uniqueCount,
      highCardinality,
      inconsistentCategories,
      inconsistentSamples: inconsistentSamples.slice(0, 6),
      outlierCount,
      invalidCount,
      sampleValues,
      mean: numStats?.mean ?? null,
      median: numStats?.median ?? null,
      mode: kind === 'numerical' ? (numStats?.mode ?? null) : (topCategories[0]?.value ?? null),
      std: numStats?.std ?? null,
      min: numStats?.min ?? null,
      max: numStats?.max ?? null,
      q1: numStats?.q1 ?? null,
      q3: numStats?.q3 ?? null,
      iqr: numStats?.iqr ?? null,
      skewness: numStats?.skewness ?? null,
      topCategories,
    });
  }

  const totalCells = Math.max(1, rowCount * colCount);
  const missingPct = Number(((totalMissingCells / totalCells) * 100).toFixed(2));
  const duplicateRatio = rowCount > 0 ? duplicateCount / rowCount : 0;
  const outlierRatio = totalCells > 0 ? totalOutliers / totalCells : 0;

  const completenessScore = Number((40 * Math.max(0, 1 - missingPct / 100)).toFixed(1));
  const uniquenessScore = Number((25 * Math.max(0, 1 - duplicateRatio * 2)).toFixed(1));
  const consistencyScore = Number(
    Math.max(0, 20 - inconsistencyIssues * 3.5 - invalidTypeIssues * 3.5).toFixed(1)
  );
  const validityScore = Number((15 * Math.max(0, 1 - outlierRatio * 8)).toFixed(1));

  const score = Number(
    Math.min(100, Math.max(0, completenessScore + uniquenessScore + consistencyScore + validityScore)).toFixed(1)
  );

  const quality: QualityBreakdown = {
    score,
    completenessScore,
    uniquenessScore,
    consistencyScore,
    validityScore,
    rules: [
      {
        label: 'Completeness (Non-missing cells)',
        weight: 40,
        achieved: completenessScore,
        detail: `${(100 - missingPct).toFixed(2)}% cells populated (${totalMissingCells.toLocaleString()} missing).`,
      },
      {
        label: 'Uniqueness (Duplicate hygiene)',
        weight: 25,
        achieved: uniquenessScore,
        detail: `${duplicateCount.toLocaleString()} duplicate rows across ${rowCount.toLocaleString()} records.`,
      },
      {
        label: 'Consistency (Schema & casing)',
        weight: 20,
        achieved: consistencyScore,
        detail: `${inconsistencyIssues} categorical casing conflicts, ${invalidTypeIssues} type mismatches.`,
      },
      {
        label: 'Validity (Outlier bounds)',
        weight: 15,
        achieved: validityScore,
        detail: `${totalOutliers.toLocaleString()} IQR outliers detected across numeric columns.`,
      },
    ],
  };

  return {
    rowCount,
    colCount,
    duplicateCount,
    totalMissingCells,
    missingPct,
    totalOutliers,
    numericalColumns,
    categoricalColumns,
    booleanColumns,
    datetimeColumns,
    highCardinalityColumns,
    quality,
    columns: columnProfiles,
    recommendations,
  };
}

import type { CleaningOperationLog, DatasetProfile } from '../src/types.ts';
import { profileDataset, quantile } from './profiler.ts';
import type { RawRow } from './upload.ts';

export type CleaningActionType =
  | 'drop_duplicates'
  | 'impute_mean'
  | 'impute_median'
  | 'impute_mode'
  | 'drop_missing_rows'
  | 'cap_outliers_iqr'
  | 'normalize_categories'
  | 'coerce_numeric'
  | 'auto_clean'
  | 'reset_original';

function cloneRows(rows: RawRow[]): RawRow[] {
  return rows.map((r) => ({ ...r }));
}

function coerceNum(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val !== 'string') return null;
  const cleaned = val.trim().replace(/[$,%]/g, '').replace(/,/g, '');
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function applyCleaningOperation(
  originalRows: RawRow[],
  currentCleanedRows: RawRow[],
  actionType: CleaningActionType,
  targetColumn: string | null
): {
  cleanedRows: RawRow[];
  profile: DatasetProfile;
  log: CleaningOperationLog;
} {
  const beforeProfile = profileDataset(currentCleanedRows);
  const rowsBefore = currentCleanedRows.length;
  const qualityBefore = beforeProfile.quality.score;

  if (actionType === 'reset_original') {
    const resetRows = cloneRows(originalRows);
    const afterProfile = profileDataset(resetRows);
    return {
      cleanedRows: resetRows,
      profile: afterProfile,
      log: {
        timestamp: new Date().toISOString(),
        actionType: 'reset_original',
        column: null,
        details: 'Restored working dataset to pristine original upload copy.',
        rowsBefore,
        rowsAfter: resetRows.length,
        qualityBefore,
        qualityAfter: afterProfile.quality.score,
      },
    };
  }

  let working = cloneRows(currentCleanedRows);
  const colNames = Object.keys(working[0] ?? {});
  let details = '';

  const applyDropDuplicates = () => {
    const seen = new Set<string>();
    const deduped: RawRow[] = [];
    for (const row of working) {
      const key = colNames.map((c) => JSON.stringify(row[c] ?? null)).join('|');
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(row);
      }
    }
    const removed = working.length - deduped.length;
    working = deduped;
    return removed;
  };

  const applyCoerceNumeric = (col: string) => {
    let coercedCount = 0;
    let nulledCount = 0;
    for (const row of working) {
      const val = row[col];
      if (val === null || val === undefined || typeof val === 'number') continue;
      const num = coerceNum(val);
      if (num !== null) {
        row[col] = num;
        coercedCount++;
      } else {
        row[col] = null;
        nulledCount++;
      }
    }
    return { coercedCount, nulledCount };
  };

  const applyNormalizeCategories = (col: string) => {
    const variantCounts = new Map<string, Map<string, number>>();
    for (const row of working) {
      const v = row[col];
      if (v === null || v === undefined) continue;
      const raw = String(v);
      const canon = raw.trim().toLowerCase().replace(/\s+/g, ' ');
      if (!variantCounts.has(canon)) variantCounts.set(canon, new Map());
      const trimmed = raw.trim().replace(/\s+/g, ' ');
      const map = variantCounts.get(canon)!;
      map.set(trimmed, (map.get(trimmed) ?? 0) + 1);
    }

    const canonicalWinner = new Map<string, string>();
    for (const [canon, counts] of variantCounts.entries()) {
      const best = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (best) {
        // Title case if all lowercase/uppercase mixed
        canonicalWinner.set(canon, best);
      }
    }

    let changed = 0;
    for (const row of working) {
      const v = row[col];
      if (v === null || v === undefined) continue;
      const raw = String(v);
      const canon = raw.trim().toLowerCase().replace(/\s+/g, ' ');
      const target = canonicalWinner.get(canon);
      if (target && target !== raw) {
        row[col] = target;
        changed++;
      }
    }
    return changed;
  };

  const applyImpute = (col: string, strategy: 'mean' | 'median' | 'mode') => {
    let fillVal: string | number | boolean | null = null;
    if (strategy === 'mean' || strategy === 'median') {
      const nums = working
        .map((r) => coerceNum(r[col]))
        .filter((v): v is number => v !== null)
        .sort((a, b) => a - b);
      if (nums.length > 0) {
        fillVal =
          strategy === 'mean'
            ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(4))
            : Number(quantile(nums, 0.5).toFixed(4));
      }
    }
    if (fillVal === null) {
      const counts = new Map<string, { val: string | number | boolean; count: number }>();
      for (const r of working) {
        const v = r[col];
        if (v === null || v === undefined || v === '') continue;
        const k = String(v);
        const entry = counts.get(k);
        if (entry) entry.count++;
        else counts.set(k, { val: v, count: 1 });
      }
      const best = Array.from(counts.values()).sort((a, b) => b.count - a.count)[0];
      fillVal = best ? best.val : 'Unknown';
    }

    let filled = 0;
    for (const row of working) {
      if (row[col] === null || row[col] === undefined || row[col] === '') {
        row[col] = fillVal;
        filled++;
      }
    }
    return { filled, fillVal };
  };

  const applyCapOutliers = (col: string) => {
    const nums = working
      .map((r) => coerceNum(r[col]))
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    if (nums.length < 4) return 0;
    const q1 = quantile(nums, 0.25);
    const q3 = quantile(nums, 0.75);
    const iqr = q3 - q1;
    if (iqr <= 0) return 0;
    const low = Number((q1 - 1.5 * iqr).toFixed(4));
    const high = Number((q3 + 1.5 * iqr).toFixed(4));
    let capped = 0;
    for (const row of working) {
      const n = coerceNum(row[col]);
      if (n === null) continue;
      if (n < low) {
        row[col] = low;
        capped++;
      } else if (n > high) {
        row[col] = high;
        capped++;
      }
    }
    return capped;
  };

  if (actionType === 'drop_duplicates') {
    const removed = applyDropDuplicates();
    details = `Removed ${removed.toLocaleString()} duplicate records.`;
  } else if (actionType === 'drop_missing_rows') {
    const targetCols = targetColumn ? [targetColumn] : colNames;
    const filtered = working.filter((row) =>
      targetCols.every((c) => row[c] !== null && row[c] !== undefined && row[c] !== '')
    );
    const dropped = working.length - filtered.length;
    working = filtered;
    details = targetColumn
      ? `Dropped ${dropped.toLocaleString()} rows with missing "${targetColumn}".`
      : `Dropped ${dropped.toLocaleString()} rows containing any missing value.`;
  } else if (actionType === 'coerce_numeric') {
    const cols = targetColumn ? [targetColumn] : beforeProfile.numericalColumns;
    let totalCoerced = 0;
    let totalNulled = 0;
    for (const c of cols) {
      const res = applyCoerceNumeric(c);
      totalCoerced += res.coercedCount;
      totalNulled += res.nulledCount;
    }
    details = `Coerced ${totalCoerced} formatted values to numeric (${totalNulled} unparseable entries marked missing).`;
  } else if (actionType === 'normalize_categories') {
    const cols = targetColumn ? [targetColumn] : beforeProfile.categoricalColumns;
    let totalChanged = 0;
    for (const c of cols) {
      totalChanged += applyNormalizeCategories(c);
    }
    details = `Normalized ${totalChanged.toLocaleString()} inconsistent category strings across ${cols.length} column(s).`;
  } else if (actionType === 'impute_mean' || actionType === 'impute_median' || actionType === 'impute_mode') {
    const strategy = actionType === 'impute_mean' ? 'mean' : actionType === 'impute_median' ? 'median' : 'mode';
    const cols = targetColumn
      ? [targetColumn]
      : beforeProfile.columns.filter((c) => c.missingCount > 0).map((c) => c.name);
    let totalFilled = 0;
    for (const c of cols) {
      const colInfo = beforeProfile.columns.find((x) => x.name === c);
      const effectiveStrategy =
        colInfo?.kind === 'numerical' ? strategy : 'mode';
      totalFilled += applyImpute(c, effectiveStrategy).filled;
    }
    details = `Imputed ${totalFilled.toLocaleString()} missing values using ${strategy} strategy.`;
  } else if (actionType === 'cap_outliers_iqr') {
    const cols = targetColumn ? [targetColumn] : beforeProfile.numericalColumns;
    let totalCapped = 0;
    for (const c of cols) {
      totalCapped += applyCapOutliers(c);
    }
    details = `Winsorized ${totalCapped.toLocaleString()} IQR outliers across ${cols.length} numeric column(s).`;
  } else if (actionType === 'auto_clean') {
    const steps: string[] = [];
    const removed = applyDropDuplicates();
    if (removed > 0) steps.push(`removed ${removed} duplicates`);
    for (const colInfo of beforeProfile.columns) {
      if (colInfo.kind === 'numerical') {
        const { coercedCount } = applyCoerceNumeric(colInfo.name);
        if (coercedCount > 0) steps.push(`coerced ${colInfo.name}`);
      } else if (colInfo.kind === 'categorical' && colInfo.inconsistentCategories) {
        const changed = applyNormalizeCategories(colInfo.name);
        if (changed > 0) steps.push(`standardized ${colInfo.name}`);
      }
    }
    let imputed = 0;
    for (const colInfo of beforeProfile.columns) {
      if (colInfo.missingCount > 0) {
        imputed += applyImpute(colInfo.name, colInfo.kind === 'numerical' ? 'median' : 'mode').filled;
      }
    }
    if (imputed > 0) steps.push(`imputed ${imputed} missing cells`);
    let capped = 0;
    for (const c of beforeProfile.numericalColumns) {
      capped += applyCapOutliers(c);
    }
    if (capped > 0) steps.push(`capped ${capped} IQR outliers`);
    details =
      steps.length > 0
        ? `Automated pipeline: ${steps.join(', ')}.`
        : 'Dataset already satisfied automated quality thresholds.';
  }

  const afterProfile = profileDataset(working, colNames);
  const log: CleaningOperationLog = {
    timestamp: new Date().toISOString(),
    actionType,
    column: targetColumn,
    details,
    rowsBefore,
    rowsAfter: working.length,
    qualityBefore,
    qualityAfter: afterProfile.quality.score,
  };

  return {
    cleanedRows: working,
    profile: afterProfile,
    log,
  };
}

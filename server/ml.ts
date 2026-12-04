import type { DatasetProfile, ModelEvaluationResult, ProblemType } from '../src/types.ts';
import type { RawRow } from './upload.ts';

export interface MLTrainRequest {
  problemType: ProblemType;
  targetColumn: string;
  featureColumns: string[];
  testSize: number;
  missingStrategy: 'median_mode' | 'mean_mode' | 'drop';
  scaleNumerical: boolean;
  encodeCategorical: 'onehot' | 'ordinal';
  modelsToTrain: string[];
}

export interface FeatureTransformSpec {
  originalFeature: string;
  kind: 'numerical' | 'categorical' | 'boolean';
  imputeValue: number | string;
  mean?: number;
  std?: number;
  categories?: string[]; // for onehot or ordinal
  encodedNames: string[];
  encodedIndices: number[];
}

export interface FittedPipeline {
  problemType: ProblemType;
  targetColumn: string;
  featureColumns: string[];
  scaleNumerical: boolean;
  encodeCategorical: 'onehot' | 'ordinal';
  transforms: FeatureTransformSpec[];
  totalFeatures: number;
  classLabels?: string[];
  backgroundSampleRaw: Array<Record<string, unknown>>;
}

// Serialized decision tree node
export interface TreeNode {
  isLeaf: boolean;
  value?: number; // regression value or binary/class prob
  classProbs?: number[];
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

export interface TrainedModelArtifact {
  modelKey: string;
  modelName: string;
  problemType: ProblemType;
  // Linear / Logistic / SVM weights
  weights?: number[][]; // [classIdx][featureIdx] or [1][featureIdx]
  biases?: number[];
  plattA?: number[]; // SVM probability calibration
  plattB?: number[];
  // Decision tree
  tree?: TreeNode;
  // Random Forest
  forest?: TreeNode[];
  // Gradient Boosted / XGBoost / LightGBM
  boostedInit?: number[]; // per class or [0]
  boostedTrees?: TreeNode[][]; // [classIdx][treeIdx]
  learningRate?: number;
}

// Deterministic PRNG (Mulberry32)
function makeRng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sigmoid(z: number): number {
  if (z > 35) return 1;
  if (z < -35) return 0;
  return 1 / (1 + Math.exp(-z));
}

function softmax(logits: number[]): number[] {
  const maxL = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(Math.max(-35, Math.min(35, v - maxL))));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

function toNum(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v !== 'string') return null;
  const cleaned = v.trim().replace(/[$,%]/g, '').replace(/,/g, '');
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

// Fit preprocessing strictly on trainRows
export function fitPipeline(
  trainRows: RawRow[],
  profile: DatasetProfile,
  req: MLTrainRequest,
  classLabels?: string[]
): FittedPipeline {
  const transforms: FeatureTransformSpec[] = [];
  let currentIdx = 0;

  for (const feat of req.featureColumns) {
    const colInfo = profile.columns.find((c) => c.name === feat);
    const kind: 'numerical' | 'categorical' | 'boolean' =
      colInfo?.kind === 'numerical'
        ? 'numerical'
        : colInfo?.kind === 'boolean'
        ? 'boolean'
        : 'categorical';

    if (kind === 'numerical' || kind === 'boolean') {
      const vals = trainRows
        .map((r) => toNum(r[feat]))
        .filter((v): v is number => v !== null)
        .sort((a, b) => a - b);

      let imputeVal = 0;
      if (vals.length > 0) {
        if (req.missingStrategy === 'mean_mode') {
          imputeVal = vals.reduce((a, b) => a + b, 0) / vals.length;
        } else {
          const mid = Math.floor(vals.length / 2);
          imputeVal = vals.length % 2 === 0 ? (vals[mid - 1] + vals[mid]) / 2 : vals[mid];
        }
      }

      const filled = trainRows.map((r) => toNum(r[feat]) ?? imputeVal);
      const mean = filled.reduce((a, b) => a + b, 0) / Math.max(1, filled.length);
      const variance =
        filled.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, filled.length);
      const std = Math.sqrt(variance) || 1;

      transforms.push({
        originalFeature: feat,
        kind,
        imputeValue: Number(imputeVal.toFixed(6)),
        mean: Number(mean.toFixed(6)),
        std: Number(std.toFixed(6)),
        encodedNames: [feat],
        encodedIndices: [currentIdx],
      });
      currentIdx += 1;
    } else {
      const counts = new Map<string, number>();
      for (const r of trainRows) {
        const v = r[feat];
        if (v !== null && v !== undefined && String(v).trim() !== '') {
          const s = String(v);
          counts.set(s, (counts.get(s) ?? 0) + 1);
        }
      }
      const sortedCats = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([k]) => k);
      const modeVal = sortedCats[0] ?? 'Unknown';

      if (req.encodeCategorical === 'onehot') {
        const cats = sortedCats.length > 0 ? sortedCats : ['Unknown'];
        const names = cats.map((c) => `${feat}=${c}`);
        const indices = cats.map((_, i) => currentIdx + i);
        transforms.push({
          originalFeature: feat,
          kind: 'categorical',
          imputeValue: modeVal,
          categories: cats,
          encodedNames: names,
          encodedIndices: indices,
        });
        currentIdx += cats.length;
      } else {
        transforms.push({
          originalFeature: feat,
          kind: 'categorical',
          imputeValue: modeVal,
          categories: sortedCats,
          encodedNames: [feat],
          encodedIndices: [currentIdx],
        });
        currentIdx += 1;
      }
    }
  }

  // Keep up to 40 representative background rows for SHAP
  const step = Math.max(1, Math.floor(trainRows.length / 40));
  const backgroundSampleRaw: Array<Record<string, unknown>> = [];
  for (let i = 0; i < trainRows.length && backgroundSampleRaw.length < 40; i += step) {
    const rec: Record<string, unknown> = {};
    for (const f of req.featureColumns) rec[f] = trainRows[i][f];
    backgroundSampleRaw.push(rec);
  }

  return {
    problemType: req.problemType,
    targetColumn: req.targetColumn,
    featureColumns: req.featureColumns,
    scaleNumerical: req.scaleNumerical,
    encodeCategorical: req.encodeCategorical,
    transforms,
    totalFeatures: currentIdx,
    classLabels,
    backgroundSampleRaw,
  };
}

export function transformRow(row: Record<string, unknown>, pipeline: FittedPipeline): number[] {
  const vec = new Array<number>(pipeline.totalFeatures).fill(0);
  for (const t of pipeline.transforms) {
    const raw = row[t.originalFeature];
    if (t.kind === 'numerical' || t.kind === 'boolean') {
      const val = toNum(raw) ?? (t.imputeValue as number);
      const idx = t.encodedIndices[0];
      if (pipeline.scaleNumerical && t.kind === 'numerical') {
        vec[idx] = (val - (t.mean ?? 0)) / (t.std || 1);
      } else {
        vec[idx] = val;
      }
    } else {
      const str =
        raw !== null && raw !== undefined && String(raw).trim() !== ''
          ? String(raw)
          : String(t.imputeValue);
      const cats = t.categories ?? [];
      if (pipeline.encodeCategorical === 'onehot') {
        const catIdx = cats.indexOf(str);
        if (catIdx >= 0) {
          vec[t.encodedIndices[catIdx]] = 1;
        }
      } else {
        const catIdx = cats.indexOf(str);
        vec[t.encodedIndices[0]] = catIdx >= 0 ? catIdx : -1;
      }
    }
  }
  return vec;
}

// --- CART Decision Tree ---
function buildTree(
  X: number[][],
  y: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  minSamplesSplit: number,
  isClassification: boolean,
  numClasses: number,
  featureSubsetRatio: number,
  rng: () => number,
  quantileBins?: number[][]
): TreeNode {
  const n = indices.length;
  const computeLeaf = (): TreeNode => {
    if (isClassification) {
      const counts = new Array<number>(numClasses).fill(0);
      for (const idx of indices) {
        const cls = Math.max(0, Math.min(numClasses - 1, Math.round(y[idx])));
        counts[cls]++;
      }
      const probs = counts.map((c) => c / Math.max(1, n));
      return { isLeaf: true, classProbs: probs };
    }
    const mean = indices.reduce((acc, idx) => acc + y[idx], 0) / Math.max(1, n);
    return { isLeaf: true, value: mean };
  };

  if (depth >= maxDepth || n < minSamplesSplit) {
    return computeLeaf();
  }

  // Check purity
  const firstY = y[indices[0]];
  if (indices.every((i) => y[i] === firstY)) {
    return computeLeaf();
  }

  const d = X[0].length;
  const allFeatures = Array.from({ length: d }, (_, i) => i);
  let candidateFeatures = allFeatures;
  if (featureSubsetRatio < 1) {
    const k = Math.max(1, Math.round(d * featureSubsetRatio));
    const shuffled = [...allFeatures];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    candidateFeatures = shuffled.slice(0, k);
  }

  let bestScore = Infinity;
  let bestFeat = -1;
  let bestThresh = 0;

  // Parent impurity / variance
  for (const f of candidateFeatures) {
    let thresholds: number[];
    if (quantileBins && quantileBins[f]) {
      thresholds = quantileBins[f];
    } else {
      const vals = Array.from(new Set(indices.map((i) => X[i][f]))).sort((a, b) => a - b);
      if (vals.length <= 1) continue;
      if (vals.length > 24) {
        thresholds = [];
        for (let q = 1; q <= 16; q++) {
          thresholds.push(vals[Math.floor((q * (vals.length - 1)) / 17)]);
        }
      } else {
        thresholds = [];
        for (let i = 0; i < vals.length - 1; i++) {
          thresholds.push((vals[i] + vals[i + 1]) / 2);
        }
      }
    }

    for (const thresh of thresholds) {
      let leftCount = 0;
      let rightCount = 0;
      if (isClassification) {
        const leftCls = new Array<number>(numClasses).fill(0);
        const rightCls = new Array<number>(numClasses).fill(0);
        for (const i of indices) {
          const cls = Math.max(0, Math.min(numClasses - 1, Math.round(y[i])));
          if (X[i][f] <= thresh) {
            leftCount++;
            leftCls[cls]++;
          } else {
            rightCount++;
            rightCls[cls]++;
          }
        }
        if (leftCount === 0 || rightCount === 0) continue;
        let giniL = 1;
        let giniR = 1;
        for (let c = 0; c < numClasses; c++) {
          giniL -= (leftCls[c] / leftCount) ** 2;
          giniR -= (rightCls[c] / rightCount) ** 2;
        }
        const weighted = (leftCount * giniL + rightCount * giniR) / n;
        if (weighted < bestScore) {
          bestScore = weighted;
          bestFeat = f;
          bestThresh = thresh;
        }
      } else {
        let sumL = 0;
        let sumSqL = 0;
        let sumR = 0;
        let sumSqR = 0;
        for (const i of indices) {
          const val = y[i];
          if (X[i][f] <= thresh) {
            leftCount++;
            sumL += val;
            sumSqL += val * val;
          } else {
            rightCount++;
            sumR += val;
            sumSqR += val * val;
          }
        }
        if (leftCount === 0 || rightCount === 0) continue;
        const sseL = sumSqL - (sumL * sumL) / leftCount;
        const sseR = sumSqR - (sumR * sumR) / rightCount;
        const totalSse = sseL + sseR;
        if (totalSse < bestScore) {
          bestScore = totalSse;
          bestFeat = f;
          bestThresh = thresh;
        }
      }
    }
  }

  if (bestFeat === -1) {
    return computeLeaf();
  }

  const leftIdx: number[] = [];
  const rightIdx: number[] = [];
  for (const i of indices) {
    if (X[i][bestFeat] <= bestThresh) leftIdx.push(i);
    else rightIdx.push(i);
  }
  if (leftIdx.length === 0 || rightIdx.length === 0) {
    return computeLeaf();
  }

  return {
    isLeaf: false,
    featureIdx: bestFeat,
    threshold: bestThresh,
    left: buildTree(X, y, leftIdx, depth + 1, maxDepth, minSamplesSplit, isClassification, numClasses, featureSubsetRatio, rng, quantileBins),
    right: buildTree(X, y, rightIdx, depth + 1, maxDepth, minSamplesSplit, isClassification, numClasses, featureSubsetRatio, rng, quantileBins),
  };
}

function predictTreeNode(node: TreeNode, x: number[]): TreeNode {
  let curr = node;
  while (!curr.isLeaf && curr.featureIdx !== undefined && curr.threshold !== undefined) {
    curr = x[curr.featureIdx] <= curr.threshold ? (curr.left ?? curr) : (curr.right ?? curr);
    if (curr.isLeaf) break;
  }
  return curr;
}

function computeTreeFeatureUsage(node: TreeNode, counts: number[]): void {
  if (node.isLeaf || node.featureIdx === undefined) return;
  counts[node.featureIdx] = (counts[node.featureIdx] ?? 0) + 1;
  if (node.left) computeTreeFeatureUsage(node.left, counts);
  if (node.right) computeTreeFeatureUsage(node.right, counts);
}

// --- Linear / Ridge Solver (Gaussian elimination with partial pivoting) ---
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) pivotRow = r;
    }
    [M[col], M[pivotRow]] = [M[pivotRow], M[col]];
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-10) {
      M[col][col] = 1e-6;
    }
    const factor = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= factor;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const mult = M[r][col];
      for (let j = col; j <= n; j++) {
        M[r][j] -= mult * M[col][j];
      }
    }
  }
  return M.map((row) => row[n]);
}

function fitRidgeRegression(X: number[][], y: number[], l2 = 1.0): { weights: number[]; bias: number } {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  // Augment with 1 for bias
  const p = d + 1;
  const XtX: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
  const Xty = new Array(p).fill(0);

  for (let i = 0; i < n; i++) {
    const row = X[i];
    for (let j = 0; j < d; j++) {
      Xty[j] += row[j] * y[i];
      for (let k = j; k < d; k++) {
        XtX[j][k] += row[j] * row[k];
      }
      XtX[j][d] += row[j];
    }
    XtX[d][d] += 1;
    Xty[d] += y[i];
  }

  for (let j = 0; j < d; j++) {
    for (let k = 0; k < j; k++) XtX[j][k] = XtX[k][j];
    XtX[j][j] += l2;
    XtX[d][j] = XtX[j][d];
  }
  XtX[d][d] += 1e-6;

  const sol = solveLinearSystem(XtX, Xty);
  return {
    weights: sol.slice(0, d),
    bias: sol[d] ?? 0,
  };
}

function fitLogisticRegression(
  X: number[][],
  y: number[],
  numClasses: number,
  epochs = 220,
  lr = 0.15,
  l2 = 0.01
): { weights: number[][]; biases: number[] } {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const weights: number[][] = Array.from({ length: numClasses }, () => new Array(d).fill(0));
  const biases = new Array<number>(numClasses).fill(0);

  for (let ep = 0; ep < epochs; ep++) {
    const gradW: number[][] = Array.from({ length: numClasses }, () => new Array(d).fill(0));
    const gradB = new Array<number>(numClasses).fill(0);
    const stepLr = lr / (1 + ep * 0.005);

    for (let i = 0; i < n; i++) {
      const logits = new Array<number>(numClasses);
      for (let c = 0; c < numClasses; c++) {
        let z = biases[c];
        for (let j = 0; j < d; j++) z += weights[c][j] * X[i][j];
        logits[c] = z;
      }
      const probs = softmax(logits);
      const target = Math.round(y[i]);
      for (let c = 0; c < numClasses; c++) {
        const err = probs[c] - (c === target ? 1 : 0);
        gradB[c] += err;
        for (let j = 0; j < d; j++) {
          gradW[c][j] += err * X[i][j];
        }
      }
    }

    for (let c = 0; c < numClasses; c++) {
      biases[c] -= stepLr * (gradB[c] / n);
      for (let j = 0; j < d; j++) {
        weights[c][j] -= stepLr * (gradW[c][j] / n + l2 * weights[c][j]);
      }
    }
  }
  return { weights, biases };
}

function fitLinearSVM(
  X: number[][],
  y: number[],
  numClasses: number,
  epochs = 200
): { weights: number[][]; biases: number[]; plattA: number[]; plattB: number[] } {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const weights: number[][] = Array.from({ length: numClasses }, () => new Array(d).fill(0));
  const biases = new Array<number>(numClasses).fill(0);
  const C = 1.0;

  for (let c = 0; c < numClasses; c++) {
    for (let ep = 0; ep < epochs; ep++) {
      const lr = 0.08 / (1 + ep * 0.01);
      for (let i = 0; i < n; i++) {
        const yBin = Math.round(y[i]) === c ? 1 : -1;
        let score = biases[c];
        for (let j = 0; j < d; j++) score += weights[c][j] * X[i][j];
        if (yBin * score < 1) {
          for (let j = 0; j < d; j++) {
            weights[c][j] = (1 - lr * 0.01) * weights[c][j] + lr * C * yBin * X[i][j];
          }
          biases[c] += lr * C * yBin * 0.25;
        } else {
          for (let j = 0; j < d; j++) {
            weights[c][j] = (1 - lr * 0.01) * weights[c][j];
          }
        }
      }
    }
  }

  return {
    weights,
    biases,
    plattA: new Array(numClasses).fill(-1.2),
    plattB: new Array(numClasses).fill(0),
  };
}

function fitGradientBoosting(
  X: number[][],
  y: number[],
  isClassification: boolean,
  numClasses: number,
  nTrees: number,
  maxDepth: number,
  learningRate: number,
  l2Lambda: number,
  rng: () => number,
  useHistogramBins: boolean
): { init: number[]; trees: TreeNode[][] } {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const indices = Array.from({ length: n }, (_, i) => i);

  let quantileBins: number[][] | undefined;
  if (useHistogramBins) {
    quantileBins = [];
    for (let f = 0; f < d; f++) {
      const vals = Array.from(new Set(X.map((r) => r[f]))).sort((a, b) => a - b);
      const bins: number[] = [];
      for (let q = 1; q <= 12; q++) {
        if (vals.length > 1) {
          bins.push(vals[Math.floor((q * (vals.length - 1)) / 13)]);
        }
      }
      quantileBins.push(Array.from(new Set(bins)));
    }
  }

  if (!isClassification) {
    const meanY = y.reduce((a, b) => a + b, 0) / Math.max(1, n);
    const preds = new Array<number>(n).fill(meanY);
    const trees: TreeNode[] = [];

    for (let t = 0; t < nTrees; t++) {
      const residuals = y.map((yi, i) => yi - preds[i]);
      const tree = buildTree(X, residuals, indices, 0, maxDepth, 4, false, 1, 0.85, rng, quantileBins);
      // Apply shrinkage & L2 regularization on leaf values
      const shrinkFactor = 1 / (1 + l2Lambda * 0.1);
      const scaleLeaves = (node: TreeNode) => {
        if (node.isLeaf && node.value !== undefined) {
          node.value = node.value * shrinkFactor;
        } else {
          if (node.left) scaleLeaves(node.left);
          if (node.right) scaleLeaves(node.right);
        }
      };
      scaleLeaves(tree);
      trees.push(tree);
      for (let i = 0; i < n; i++) {
        const leaf = predictTreeNode(tree, X[i]);
        preds[i] += learningRate * (leaf.value ?? 0);
      }
    }
    return { init: [meanY], trees: [trees] };
  }

  // Classification (One-vs-Rest / Softmax gradient boosting)
  const init = new Array<number>(numClasses).fill(0);
  const logits: number[][] = Array.from({ length: n }, () => new Array(numClasses).fill(0));
  const treesByClass: TreeNode[][] = Array.from({ length: numClasses }, () => []);

  for (let t = 0; t < nTrees; t++) {
    for (let c = 0; c < numClasses; c++) {
      const residuals = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        const probs = softmax(logits[i]);
        const target = Math.round(y[i]) === c ? 1 : 0;
        const grad = target - probs[c];
        const hess = Math.max(0.05, probs[c] * (1 - probs[c]));
        // Second-order Newton step target (XGBoost style)
        residuals[i] = grad / (hess + l2Lambda * 0.25);
      }
      const tree = buildTree(X, residuals, indices, 0, maxDepth, 4, false, 1, 0.85, rng, quantileBins);
      treesByClass[c].push(tree);
      for (let i = 0; i < n; i++) {
        const leaf = predictTreeNode(tree, X[i]);
        logits[i][c] += learningRate * Math.max(-3, Math.min(3, leaf.value ?? 0));
      }
    }
  }

  return { init, trees: treesByClass };
}

// Predict single encoded vector with TrainedModelArtifact
export function predictArtifact(
  artifact: TrainedModelArtifact,
  x: number[]
): { value: number; probabilities?: number[] } {
  if (artifact.problemType === 'regression') {
    if (artifact.modelKey === 'linear_regression') {
      const w = artifact.weights?.[0] ?? [];
      const b = artifact.biases?.[0] ?? 0;
      let sum = b;
      for (let j = 0; j < x.length; j++) sum += (w[j] ?? 0) * x[j];
      return { value: sum };
    }
    if (artifact.tree) {
      return { value: predictTreeNode(artifact.tree, x).value ?? 0 };
    }
    if (artifact.forest) {
      const preds = artifact.forest.map((t) => predictTreeNode(t, x).value ?? 0);
      return { value: preds.reduce((a, b) => a + b, 0) / Math.max(1, preds.length) };
    }
    if (artifact.boostedTrees) {
      let pred = artifact.boostedInit?.[0] ?? 0;
      const lr = artifact.learningRate ?? 0.1;
      for (const tree of artifact.boostedTrees[0] ?? []) {
        pred += lr * (predictTreeNode(tree, x).value ?? 0);
      }
      return { value: pred };
    }
    return { value: 0 };
  }

  // Classification
  if (artifact.modelKey === 'logistic_regression') {
    const ws = artifact.weights ?? [];
    const bs = artifact.biases ?? [];
    const logits = ws.map((w, c) => {
      let z = bs[c] ?? 0;
      for (let j = 0; j < x.length; j++) z += (w[j] ?? 0) * x[j];
      return z;
    });
    const probs = softmax(logits);
    const predCls = probs.indexOf(Math.max(...probs));
    return { value: predCls, probabilities: probs };
  }

  if (artifact.modelKey === 'svm') {
    const ws = artifact.weights ?? [];
    const bs = artifact.biases ?? [];
    const scores = ws.map((w, c) => {
      let z = bs[c] ?? 0;
      for (let j = 0; j < x.length; j++) z += (w[j] ?? 0) * x[j];
      return z;
    });
    const probs = softmax(scores.map((s) => s * 1.4));
    const predCls = scores.indexOf(Math.max(...scores));
    return { value: predCls, probabilities: probs };
  }

  if (artifact.tree) {
    const probs = predictTreeNode(artifact.tree, x).classProbs ?? [1];
    const predCls = probs.indexOf(Math.max(...probs));
    return { value: predCls, probabilities: probs };
  }

  if (artifact.forest) {
    const numCls = artifact.forest[0]
      ? (predictTreeNode(artifact.forest[0], x).classProbs?.length ?? 2)
      : 2;
    const avgProbs = new Array<number>(numCls).fill(0);
    for (const tree of artifact.forest) {
      const p = predictTreeNode(tree, x).classProbs ?? [];
      for (let c = 0; c < numCls; c++) avgProbs[c] += p[c] ?? 0;
    }
    const probs = avgProbs.map((v) => v / Math.max(1, artifact.forest!.length));
    const predCls = probs.indexOf(Math.max(...probs));
    return { value: predCls, probabilities: probs };
  }

  if (artifact.boostedTrees) {
    const numCls = artifact.boostedTrees.length;
    const lr = artifact.learningRate ?? 0.12;
    const logits = new Array<number>(numCls).fill(0);
    for (let c = 0; c < numCls; c++) {
      let z = artifact.boostedInit?.[c] ?? 0;
      for (const tree of artifact.boostedTrees[c]) {
        z += lr * (predictTreeNode(tree, x).value ?? 0);
      }
      logits[c] = z;
    }
    const probs = softmax(logits);
    const predCls = probs.indexOf(Math.max(...probs));
    return { value: predCls, probabilities: probs };
  }

  return { value: 0, probabilities: [1] };
}

function computeRocCurveBinary(yTrue: number[], yScores: number[]): { fpr: number[]; tpr: number[]; auc: number } {
  const positives = yTrue.filter((v) => v === 1).length;
  const negatives = yTrue.length - positives;
  if (positives === 0 || negatives === 0) {
    return { fpr: [0, 1], tpr: [0, 1], auc: 0.5 };
  }

  const pairs = yTrue.map((y, i) => ({ y, s: yScores[i] })).sort((a, b) => b.s - a.s);
  const fpr: number[] = [0];
  const tpr: number[] = [0];
  let tp = 0;
  let fp = 0;

  for (const p of pairs) {
    if (p.y === 1) tp++;
    else fp++;
    fpr.push(Number((fp / negatives).toFixed(4)));
    tpr.push(Number((tp / positives).toFixed(4)));
  }

  let auc = 0;
  for (let i = 1; i < fpr.length; i++) {
    auc += ((fpr[i] - fpr[i - 1]) * (tpr[i] + tpr[i - 1])) / 2;
  }

  // Downsample curve points to ~40 for clean plotting
  const step = Math.max(1, Math.floor(fpr.length / 40));
  const sampledFpr: number[] = [];
  const sampledTpr: number[] = [];
  for (let i = 0; i < fpr.length; i += step) {
    sampledFpr.push(fpr[i]);
    sampledTpr.push(tpr[i]);
  }
  if (sampledFpr[sampledFpr.length - 1] !== 1) {
    sampledFpr.push(1);
    sampledTpr.push(1);
  }

  return {
    fpr: sampledFpr,
    tpr: sampledTpr,
    auc: Number(auc.toFixed(4)),
  };
}

function evaluateClassification(
  yTrue: number[],
  preds: number[],
  probsList: number[][],
  classLabels: string[]
) {
  const n = yTrue.length;
  const k = classLabels.length;
  const matrix: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  let correct = 0;

  for (let i = 0; i < n; i++) {
    const t = Math.round(yTrue[i]);
    const p = Math.round(preds[i]);
    if (t >= 0 && t < k && p >= 0 && p < k) {
      matrix[t][p]++;
      if (t === p) correct++;
    }
  }

  const accuracy = n > 0 ? correct / n : 0;
  let weightedPrecision = 0;
  let weightedRecall = 0;
  let weightedF1 = 0;

  for (let c = 0; c < k; c++) {
    const tp = matrix[c][c];
    let fp = 0;
    let fn = 0;
    let support = 0;
    for (let r = 0; r < k; r++) {
      support += matrix[c][r];
      if (r !== c) {
        fp += matrix[r][c];
        fn += matrix[c][r];
      }
    }
    const prec = tp + fp > 0 ? tp / (tp + fp) : 0;
    const rec = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
    const w = n > 0 ? support / n : 0;
    weightedPrecision += prec * w;
    weightedRecall += rec * w;
    weightedF1 += f1 * w;
  }

  let rocCurve: { fpr: number[]; tpr: number[]; auc: number } | undefined;
  let rocAuc = 0;
  if (k === 2) {
    rocCurve = computeRocCurveBinary(
      yTrue.map((v) => (Math.round(v) === 1 ? 1 : 0)),
      probsList.map((p) => p[1] ?? 0.5)
    );
    rocAuc = rocCurve.auc;
  } else if (k > 2) {
    let aucSum = 0;
    for (let c = 0; c < k; c++) {
      const binRes = computeRocCurveBinary(
        yTrue.map((v) => (Math.round(v) === c ? 1 : 0)),
        probsList.map((p) => p[c] ?? 0)
      );
      aucSum += binRes.auc;
    }
    rocAuc = Number((aucSum / k).toFixed(4));
  }

  return {
    metrics: {
      accuracy: Number(accuracy.toFixed(4)),
      precision: Number(weightedPrecision.toFixed(4)),
      recall: Number(weightedRecall.toFixed(4)),
      f1: Number(weightedF1.toFixed(4)),
      rocAuc,
    },
    confusionMatrix: { labels: classLabels, matrix },
    rocCurve,
  };
}

function evaluateRegression(yTrue: number[], yPred: number[]) {
  const n = yTrue.length;
  if (n === 0) {
    return {
      metrics: { mae: 0, mse: 0, rmse: 0, r2: 0 },
      residualSummary: { meanError: 0, stdError: 0, actualSample: [], predictedSample: [] },
    };
  }
  const meanY = yTrue.reduce((a, b) => a + b, 0) / n;
  let absSum = 0;
  let sqSum = 0;
  let totSq = 0;
  const errors: number[] = [];

  for (let i = 0; i < n; i++) {
    const err = yTrue[i] - yPred[i];
    errors.push(err);
    absSum += Math.abs(err);
    sqSum += err * err;
    totSq += (yTrue[i] - meanY) ** 2;
  }

  const mae = absSum / n;
  const mse = sqSum / n;
  const rmse = Math.sqrt(mse);
  const r2 = totSq > 1e-12 ? 1 - sqSum / totSq : 0;
  const meanError = errors.reduce((a, b) => a + b, 0) / n;
  const stdError = Math.sqrt(errors.reduce((a, e) => a + (e - meanError) ** 2, 0) / n);

  const step = Math.max(1, Math.floor(n / 60));
  const actualSample: number[] = [];
  const predictedSample: number[] = [];
  for (let i = 0; i < n && actualSample.length < 60; i += step) {
    actualSample.push(Number(yTrue[i].toFixed(3)));
    predictedSample.push(Number(yPred[i].toFixed(3)));
  }

  return {
    metrics: {
      mae: Number(mae.toFixed(4)),
      mse: Number(mse.toFixed(4)),
      rmse: Number(rmse.toFixed(4)),
      r2: Number(r2.toFixed(4)),
    },
    residualSummary: {
      meanError: Number(meanError.toFixed(4)),
      stdError: Number(stdError.toFixed(4)),
      actualSample,
      predictedSample,
    },
  };
}

function aggregateFeatureImportances(
  pipeline: FittedPipeline,
  rawImportances: number[]
): Array<{ feature: string; importance: number }> {
  const total = rawImportances.reduce((a, b) => a + Math.abs(b), 0) || 1;
  const grouped = pipeline.transforms.map((t) => {
    const sum = t.encodedIndices.reduce((acc, idx) => acc + Math.abs(rawImportances[idx] ?? 0), 0);
    return {
      feature: t.originalFeature,
      importance: Number(((sum / total) * 100).toFixed(2)),
    };
  });
  return grouped.sort((a, b) => b.importance - a.importance);
}

export function trainMLModels(
  rows: RawRow[],
  profile: DatasetProfile,
  req: MLTrainRequest
): {
  pipeline: FittedPipeline;
  artifacts: Record<string, TrainedModelArtifact>;
  evaluations: ModelEvaluationResult[];
  recommendedModel: string;
  recommendationReason: string;
  warnings: string[];
  XTestEncoded: number[][];
  testRowsRaw: RawRow[];
  yTest: number[];
} {
  const warnings: string[] = [];
  const rng = makeRng(42);

  // Filter rows with valid target
  let usableRows = rows.filter(
    (r) => r[req.targetColumn] !== null && r[req.targetColumn] !== undefined && String(r[req.targetColumn]).trim() !== ''
  );

  if (req.missingStrategy === 'drop') {
    usableRows = usableRows.filter((r) =>
      req.featureColumns.every((f) => r[f] !== null && r[f] !== undefined && String(r[f]).trim() !== '')
    );
  }

  if (usableRows.length < 15) {
    throw new Error(
      `Only ${usableRows.length} valid rows remain after target/missing filtering. At least 15 rows are required for train/test modeling.`
    );
  }

  if (usableRows.length < 60) {
    warnings.push(
      `Small dataset (${usableRows.length} rows). Holdout evaluation variance may be higher; avoid relying on small-sample scores without cross-validation.`
    );
  }

  let classLabels: string[] | undefined;
  let yAll: number[];

  if (req.problemType === 'classification') {
    const counts = new Map<string, number>();
    for (const r of usableRows) {
      const lbl = String(r[req.targetColumn]);
      counts.set(lbl, (counts.get(lbl) ?? 0) + 1);
    }
    classLabels = Array.from(counts.keys()).sort();
    if (classLabels.length < 2) {
      throw new Error(`Target column "${req.targetColumn}" has fewer than 2 classes; classification requires at least 2 classes.`);
    }
    if (classLabels.length > 12) {
      throw new Error(
        `Target column "${req.targetColumn}" has ${classLabels.length} unique values. Consider switching to Regression or selecting a categorical target with <= 12 classes.`
      );
    }
    const minClassCount = Math.min(...Array.from(counts.values()));
    if (minClassCount / usableRows.length < 0.1) {
      warnings.push(
        `Class imbalance detected: minority class represents only ${((minClassCount / usableRows.length) * 100).toFixed(1)}% of rows. Prefer F1-score and ROC-AUC over raw accuracy.`
      );
    }
    yAll = usableRows.map((r) => classLabels!.indexOf(String(r[req.targetColumn])));
  } else {
    const numericPairs: Array<{ row: RawRow; y: number }> = [];
    for (const r of usableRows) {
      const n = toNum(r[req.targetColumn]);
      if (n !== null) numericPairs.push({ row: r, y: n });
    }
    if (numericPairs.length < 15) {
      throw new Error(
        `Target column "${req.targetColumn}" does not contain enough valid numeric values (${numericPairs.length}) for regression.`
      );
    }
    usableRows = numericPairs.map((p) => p.row);
    yAll = numericPairs.map((p) => p.y);
  }

  // Deterministic shuffled / stratified split
  const testRatio = Math.min(0.4, Math.max(0.1, req.testSize));
  const indices = Array.from({ length: usableRows.length }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  let trainIdx: number[] = [];
  let testIdx: number[] = [];

  if (req.problemType === 'classification' && classLabels) {
    const byClass = new Map<number, number[]>();
    for (const idx of indices) {
      const c = yAll[idx];
      if (!byClass.has(c)) byClass.set(c, []);
      byClass.get(c)!.push(idx);
    }
    for (const clsIndices of byClass.values()) {
      const nTest = Math.max(1, Math.round(clsIndices.length * testRatio));
      testIdx.push(...clsIndices.slice(0, nTest));
      trainIdx.push(...clsIndices.slice(nTest));
    }
  } else {
    const nTest = Math.max(3, Math.round(indices.length * testRatio));
    testIdx = indices.slice(0, nTest);
    trainIdx = indices.slice(nTest);
  }

  if (trainIdx.length < 10 || testIdx.length < 3) {
    throw new Error('Dataset too small to form a valid train/test split.');
  }

  const trainRows = trainIdx.map((i) => usableRows[i]);
  const testRows = testIdx.map((i) => usableRows[i]);
  const yTrain = trainIdx.map((i) => yAll[i]);
  const yTest = testIdx.map((i) => yAll[i]);

  // Fit preprocessing strictly on trainRows
  const pipeline = fitPipeline(trainRows, profile, req, classLabels);
  const XTrain = trainRows.map((r) => transformRow(r, pipeline));
  const XTest = testRows.map((r) => transformRow(r, pipeline));
  const numFeatures = pipeline.totalFeatures;
  const numClasses = classLabels?.length ?? 1;

  const evaluations: ModelEvaluationResult[] = [];
  const artifacts: Record<string, TrainedModelArtifact> = {};

  const modelLabels: Record<string, string> = {
    logistic_regression: 'Logistic Regression',
    decision_tree: 'Decision Tree',
    random_forest: 'Random Forest',
    xgboost: 'XGBoost',
    lightgbm: 'LightGBM',
    svm: 'Support Vector Machine',
    linear_regression: 'Linear Regression',
    decision_tree_reg: 'Decision Tree Regressor',
    random_forest_reg: 'Random Forest Regressor',
    gradient_boosting_reg: 'Gradient Boosting Regressor',
    xgboost_reg: 'XGBoost Regressor',
  };

  for (const modelKey of req.modelsToTrain) {
    const start = performance.now();
    const modelName = modelLabels[modelKey] ?? modelKey;
    let artifact: TrainedModelArtifact = {
      modelKey,
      modelName,
      problemType: req.problemType,
    };
    const rawImportances = new Array<number>(numFeatures).fill(0);

    if (req.problemType === 'classification') {
      if (modelKey === 'logistic_regression') {
        const { weights, biases } = fitLogisticRegression(XTrain, yTrain, numClasses);
        artifact = { ...artifact, weights, biases };
        for (let j = 0; j < numFeatures; j++) {
          rawImportances[j] = weights.reduce((acc, w) => acc + Math.abs(w[j] ?? 0), 0);
        }
      } else if (modelKey === 'svm') {
        const { weights, biases, plattA, plattB } = fitLinearSVM(XTrain, yTrain, numClasses);
        artifact = { ...artifact, weights, biases, plattA, plattB };
        for (let j = 0; j < numFeatures; j++) {
          rawImportances[j] = weights.reduce((acc, w) => acc + Math.abs(w[j] ?? 0), 0);
        }
      } else if (modelKey === 'decision_tree') {
        const trainIndices = Array.from({ length: XTrain.length }, (_, i) => i);
        const tree = buildTree(XTrain, yTrain, trainIndices, 0, 6, 4, true, numClasses, 1.0, rng);
        artifact = { ...artifact, tree };
        computeTreeFeatureUsage(tree, rawImportances);
      } else if (modelKey === 'random_forest') {
        const nTrees = 25;
        const forest: TreeNode[] = [];
        const ratio = Math.max(0.3, Math.sqrt(numFeatures) / Math.max(1, numFeatures));
        for (let t = 0; t < nTrees; t++) {
          const bootIdx = Array.from({ length: XTrain.length }, () => Math.floor(rng() * XTrain.length));
          const tree = buildTree(XTrain, yTrain, bootIdx, 0, 7, 3, true, numClasses, ratio, rng);
          forest.push(tree);
          computeTreeFeatureUsage(tree, rawImportances);
        }
        artifact = { ...artifact, forest };
      } else if (modelKey === 'xgboost' || modelKey === 'lightgbm') {
        const isLgbm = modelKey === 'lightgbm';
        const { init, trees } = fitGradientBoosting(
          XTrain,
          yTrain,
          true,
          numClasses,
          isLgbm ? 28 : 25,
          isLgbm ? 4 : 3,
          0.14,
          isLgbm ? 0.5 : 1.0,
          rng,
          isLgbm
        );
        artifact = { ...artifact, boostedInit: init, boostedTrees: trees, learningRate: 0.14 };
        for (const clsTrees of trees) {
          for (const tree of clsTrees) computeTreeFeatureUsage(tree, rawImportances);
        }
      } else {
        continue;
      }

      const trainPreds = XTrain.map((x) => predictArtifact(artifact, x));
      const testPreds = XTest.map((x) => predictArtifact(artifact, x));
      const trainEval = evaluateClassification(
        yTrain,
        trainPreds.map((p) => p.value),
        trainPreds.map((p) => p.probabilities ?? [1]),
        classLabels!
      );
      const testEval = evaluateClassification(
        yTest,
        testPreds.map((p) => p.value),
        testPreds.map((p) => p.probabilities ?? [1]),
        classLabels!
      );

      let overfitWarning: string | undefined;
      if (trainEval.metrics.accuracy - testEval.metrics.accuracy > 0.15) {
        overfitWarning = `Potential overfitting: training accuracy (${(trainEval.metrics.accuracy * 100).toFixed(1)}%) exceeds held-out test accuracy (${(testEval.metrics.accuracy * 100).toFixed(1)}%) by ${((trainEval.metrics.accuracy - testEval.metrics.accuracy) * 100).toFixed(1)} percentage points.`;
      }

      artifacts[modelKey] = artifact;
      evaluations.push({
        modelKey,
        modelName,
        problemType: 'classification',
        trainMetrics: trainEval.metrics,
        testMetrics: testEval.metrics,
        confusionMatrix: testEval.confusionMatrix,
        rocCurve: testEval.rocCurve,
        featureImportances: aggregateFeatureImportances(pipeline, rawImportances),
        overfitWarning,
        trainingTimeMs: Math.round(performance.now() - start),
      });
    } else {
      // Regression
      if (modelKey === 'linear_regression') {
        const { weights, bias } = fitRidgeRegression(XTrain, yTrain, 1.0);
        artifact = { ...artifact, weights: [weights], biases: [bias] };
        for (let j = 0; j < numFeatures; j++) rawImportances[j] = Math.abs(weights[j] ?? 0);
      } else if (modelKey === 'decision_tree_reg') {
        const trainIndices = Array.from({ length: XTrain.length }, (_, i) => i);
        const tree = buildTree(XTrain, yTrain, trainIndices, 0, 6, 4, false, 1, 1.0, rng);
        artifact = { ...artifact, tree };
        computeTreeFeatureUsage(tree, rawImportances);
      } else if (modelKey === 'random_forest_reg') {
        const nTrees = 25;
        const forest: TreeNode[] = [];
        for (let t = 0; t < nTrees; t++) {
          const bootIdx = Array.from({ length: XTrain.length }, () => Math.floor(rng() * XTrain.length));
          const tree = buildTree(XTrain, yTrain, bootIdx, 0, 7, 3, false, 1, 0.5, rng);
          forest.push(tree);
          computeTreeFeatureUsage(tree, rawImportances);
        }
        artifact = { ...artifact, forest };
      } else if (modelKey === 'gradient_boosting_reg' || modelKey === 'xgboost_reg') {
        const isXgb = modelKey === 'xgboost_reg';
        const { init, trees } = fitGradientBoosting(
          XTrain,
          yTrain,
          false,
          1,
          isXgb ? 42 : 35,
          isXgb ? 4 : 3,
          0.11,
          isXgb ? 1.2 : 0.2,
          rng,
          false
        );
        artifact = { ...artifact, boostedInit: init, boostedTrees: trees, learningRate: 0.11 };
        for (const tree of trees[0] ?? []) computeTreeFeatureUsage(tree, rawImportances);
      } else {
        continue;
      }

      const trainPreds = XTrain.map((x) => predictArtifact(artifact, x).value);
      const testPreds = XTest.map((x) => predictArtifact(artifact, x).value);
      const trainEval = evaluateRegression(yTrain, trainPreds);
      const testEval = evaluateRegression(yTest, testPreds);

      let overfitWarning: string | undefined;
      if (trainEval.metrics.r2 - testEval.metrics.r2 > 0.2) {
        overfitWarning = `Potential overfitting: training R² (${trainEval.metrics.r2}) is significantly higher than held-out test R² (${testEval.metrics.r2}).`;
      }

      artifacts[modelKey] = artifact;
      evaluations.push({
        modelKey,
        modelName,
        problemType: 'regression',
        trainMetrics: trainEval.metrics,
        testMetrics: testEval.metrics,
        residualSummary: testEval.residualSummary,
        featureImportances: aggregateFeatureImportances(pipeline, rawImportances),
        overfitWarning,
        trainingTimeMs: Math.round(performance.now() - start),
      });
    }
  }

  if (evaluations.length === 0) {
    throw new Error('No valid models were selected for training.');
  }

  // Recommend best model strictly on held-out test metrics
  let bestEval = evaluations[0];
  if (req.problemType === 'classification') {
    const score = (e: ModelEvaluationResult) =>
      (e.testMetrics.f1 ?? 0) * 0.65 + (e.testMetrics.rocAuc ?? e.testMetrics.accuracy ?? 0) * 0.35;
    for (const e of evaluations) {
      if (score(e) > score(bestEval)) bestEval = e;
    }
  } else {
    for (const e of evaluations) {
      if ((e.testMetrics.r2 ?? -Infinity) > (bestEval.testMetrics.r2 ?? -Infinity)) {
        bestEval = e;
      }
    }
  }

  const recommendationReason =
    req.problemType === 'classification'
      ? `${bestEval.modelName} achieved the strongest held-out test generalization with ${(bestEval.testMetrics.f1 * 100).toFixed(1)}% weighted F1, ${(bestEval.testMetrics.accuracy * 100).toFixed(1)}% accuracy, and ${bestEval.testMetrics.rocAuc.toFixed(3)} ROC-AUC across ${testRows.length} unseen test samples.`
      : `${bestEval.modelName} achieved the strongest held-out test performance with R² = ${bestEval.testMetrics.r2.toFixed(4)} and RMSE = ${bestEval.testMetrics.rmse.toLocaleString()} across ${testRows.length} unseen test samples.`;

  return {
    pipeline,
    artifacts,
    evaluations,
    recommendedModel: bestEval.modelKey,
    recommendationReason,
    warnings,
    XTestEncoded: XTest,
    testRowsRaw: testRows,
    yTest,
  };
}

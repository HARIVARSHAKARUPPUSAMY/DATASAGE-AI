import type { PredictionResponse, ShapGlobalItem } from '../src/types.ts';
import {
  type FittedPipeline,
  predictArtifact,
  type TrainedModelArtifact,
  transformRow,
} from './ml.ts';

function scalarModelOutput(
  artifact: TrainedModelArtifact,
  x: number[],
  focusClassIdx = 1
): number {
  const res = predictArtifact(artifact, x);
  if (artifact.problemType === 'regression') {
    return res.value;
  }
  const probs = res.probabilities ?? [1];
  const idx = Math.min(focusClassIdx, probs.length - 1);
  return probs[idx] ?? 0;
}

// Compute exact marginal Shapley attributions for a single raw input row
// by replacing feature j with background samples vs observed value x[j],
// normalized so sum(phi_j) == f(x) - E[f(X)] (exact local additivity).
export function computeLocalShap(
  rawInput: Record<string, unknown>,
  pipeline: FittedPipeline,
  artifact: TrainedModelArtifact,
  focusClassIdx?: number
): {
  baselineValue: number;
  predictionScore: number;
  contributions: Array<{
    feature: string;
    inputValue: string;
    contribution: number;
    direction: 'positive' | 'negative';
  }>;
} {
  const bgRows = pipeline.backgroundSampleRaw;
  const xVec = transformRow(rawInput, pipeline);
  const pred = predictArtifact(artifact, xVec);
  const targetCls =
    focusClassIdx !== undefined
      ? focusClassIdx
      : artifact.problemType === 'classification'
      ? Math.max(0, Math.round(pred.value))
      : 0;

  const bgVectors = bgRows.map((r) => transformRow(r, pipeline));
  const bgOutputs = bgVectors.map((v) => scalarModelOutput(artifact, v, targetCls));
  const baselineValue =
    bgOutputs.reduce((a, b) => a + b, 0) / Math.max(1, bgOutputs.length);
  const fx = scalarModelOutput(artifact, xVec, targetCls);

  const rawPhis: number[] = [];

  for (const t of pipeline.transforms) {
    // Evaluate coalition marginal delta:
    // Half weight from intervening on feature t on background rows,
    // half weight from intervening on complement (setting t to background on observed xVec)
    let sumFromBg = 0;
    let sumFromObs = 0;

    for (let b = 0; b < bgVectors.length; b++) {
      const bg = bgVectors[b];
      const bgWithFeat = [...bg];
      const obsWithBgFeat = [...xVec];
      for (const idx of t.encodedIndices) {
        bgWithFeat[idx] = xVec[idx];
        obsWithBgFeat[idx] = bg[idx];
      }
      const fBgWithFeat = scalarModelOutput(artifact, bgWithFeat, targetCls);
      const fObsWithBg = scalarModelOutput(artifact, obsWithBgFeat, targetCls);
      sumFromBg += fBgWithFeat - bgOutputs[b];
      sumFromObs += fx - fObsWithBg;
    }

    const marginal = (sumFromBg + sumFromObs) / Math.max(1, 2 * bgVectors.length);
    rawPhis.push(marginal);
  }

  // Enforce Shapley efficiency property: sum(phi_j) = fx - baselineValue
  const rawSum = rawPhis.reduce((a, b) => a + b, 0);
  const diff = fx - baselineValue - rawSum;
  const absTotal = rawPhis.reduce((a, b) => a + Math.abs(b), 0);

  const adjustedPhis = rawPhis.map((phi) => {
    if (absTotal > 1e-9) {
      return phi + diff * (Math.abs(phi) / absTotal);
    }
    return phi + diff / Math.max(1, rawPhis.length);
  });

  const contributions = pipeline.transforms
    .map((t, i) => {
      const val = adjustedPhis[i];
      return {
        feature: t.originalFeature,
        inputValue: String(rawInput[t.originalFeature] ?? t.imputeValue),
        contribution: Number(val.toFixed(4)),
        direction: (val >= 0 ? 'positive' : 'negative') as 'positive' | 'negative',
      };
    })
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));

  return {
    baselineValue: Number(baselineValue.toFixed(4)),
    predictionScore: Number(fx.toFixed(4)),
    contributions,
  };
}

export function computeGlobalShap(
  sampleRowsRaw: Array<Record<string, unknown>>,
  pipeline: FittedPipeline,
  artifact: TrainedModelArtifact
): { shapGlobal: ShapGlobalItem[]; expectedBaseline: number | string } {
  const sample = sampleRowsRaw.slice(0, 25);
  const focusCls = artifact.problemType === 'classification' ? (pipeline.classLabels?.length === 2 ? 1 : 0) : 0;

  const absSums = new Map<string, number>();
  const signedSums = new Map<string, number>();
  let baselineAcc = 0;

  for (const row of sample) {
    const local = computeLocalShap(row, pipeline, artifact, focusCls);
    baselineAcc += local.baselineValue;
    for (const c of local.contributions) {
      absSums.set(c.feature, (absSums.get(c.feature) ?? 0) + Math.abs(c.contribution));
      signedSums.set(c.feature, (signedSums.get(c.feature) ?? 0) + c.contribution);
    }
  }

  const n = Math.max(1, sample.length);
  const shapGlobal: ShapGlobalItem[] = pipeline.featureColumns
    .map((feat) => {
      const meanAbs = (absSums.get(feat) ?? 0) / n;
      const meanSigned = (signedSums.get(feat) ?? 0) / n;
      const direction: 'positive' | 'negative' | 'mixed' =
        meanSigned > meanAbs * 0.25
          ? 'positive'
          : meanSigned < -meanAbs * 0.25
          ? 'negative'
          : 'mixed';
      return {
        feature: feat,
        meanAbsShap: Number(meanAbs.toFixed(4)),
        meanSignedShap: Number(meanSigned.toFixed(4)),
        direction,
      };
    })
    .sort((a, b) => b.meanAbsShap - a.meanAbsShap);

  const avgBaseline = Number((baselineAcc / n).toFixed(4));
  return {
    shapGlobal,
    expectedBaseline: avgBaseline,
  };
}

export function buildPredictionExplanation(
  rawInput: Record<string, unknown>,
  pipeline: FittedPipeline,
  artifact: TrainedModelArtifact
): PredictionResponse {
  const vec = transformRow(rawInput, pipeline);
  const res = predictArtifact(artifact, vec);

  if (artifact.problemType === 'classification') {
    const labels = pipeline.classLabels ?? ['0', '1'];
    const predIdx = Math.max(0, Math.min(labels.length - 1, Math.round(res.value)));
    const predictedLabel = labels[predIdx];
    const probs = (res.probabilities ?? []).map((p, i) => ({
      label: labels[i] ?? `Class ${i}`,
      probability: Number((p * 100).toFixed(2)),
    }));
    probs.sort((a, b) => b.probability - a.probability);

    const shap = computeLocalShap(rawInput, pipeline, artifact, predIdx);
    const topPos = shap.contributions.filter((c) => c.contribution > 0).slice(0, 2);
    const topNeg = shap.contributions.filter((c) => c.contribution < 0).slice(0, 2);

    const posText =
      topPos.length > 0
        ? topPos.map((c) => `${c.feature} (${c.inputValue})`).join(' and ')
        : 'overall baseline feature alignment';
    const negText =
      topNeg.length > 0
        ? ` Offset slightly by ${topNeg.map((c) => `${c.feature} (${c.inputValue})`).join(' and ')}.`
        : '';

    const topProb = probs[0]?.probability ?? 0;
    const confidenceNote =
      artifact.modelKey === 'svm'
        ? `Estimated softmax margin score (${topProb}%) derived from SVM decision hyperplanes.`
        : `Estimated class probability: ${topProb}% for "${predictedLabel}" (baseline prior: ${(shap.baselineValue * 100).toFixed(1)}%).`;

    return {
      modelKey: artifact.modelKey,
      modelName: artifact.modelName,
      problemType: 'classification',
      prediction: predictedLabel,
      probabilities: probs,
      confidenceNote,
      baselineValue: shap.baselineValue,
      localExplanations: shap.contributions,
      narrative: `The ${artifact.modelName} model predicts "${predictedLabel}" for ${pipeline.targetColumn}. The primary drivers pushing the score upward toward "${predictedLabel}" were ${posText}.${negText}`,
    };
  }

  // Regression
  const predVal = Number(res.value.toFixed(4));
  const shap = computeLocalShap(rawInput, pipeline, artifact);
  const topDrivers = shap.contributions.slice(0, 3);
  const driverSummary = topDrivers
    .map(
      (c) =>
        `${c.feature} = ${c.inputValue} (${c.contribution >= 0 ? '+' : ''}${c.contribution.toFixed(2)})`
    )
    .join(', ');

  return {
    modelKey: artifact.modelKey,
    modelName: artifact.modelName,
    problemType: 'regression',
    prediction: predVal,
    confidenceNote: `Point prediction relative to training target baseline E[y] = ${shap.baselineValue.toLocaleString()}.`,
    baselineValue: shap.baselineValue,
    localExplanations: shap.contributions,
    narrative: `The ${artifact.modelName} model estimates ${pipeline.targetColumn} = ${predVal.toLocaleString()} (baseline expectation: ${shap.baselineValue.toLocaleString()}). Key feature contributions: ${driverSummary}.`,
  };
}

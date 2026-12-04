import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Award, Play } from 'lucide-react';
import { api } from '../api';
import type { DatasetDetail, MLRunResult, ProblemType } from '../types';
import { PlotlyChart } from './PlotlyChart';

interface MlLabViewProps {
  dataset: DatasetDetail | null;
  activeMlRun: MLRunResult | null;
  onRunComplete: (run: MLRunResult) => void;
  onOpenPredict: (run: MLRunResult) => void;
  onGoUpload: () => void;
}

const CLASSIFICATION_MODELS = [
  { key: 'logistic_regression', label: 'Logistic Regression' },
  { key: 'decision_tree', label: 'Decision Tree' },
  { key: 'random_forest', label: 'Random Forest' },
  { key: 'xgboost', label: 'XGBoost' },
  { key: 'lightgbm', label: 'LightGBM' },
  { key: 'svm', label: 'Support Vector Machine' },
];

const REGRESSION_MODELS = [
  { key: 'linear_regression', label: 'Linear Regression' },
  { key: 'decision_tree_reg', label: 'Decision Tree Regressor' },
  { key: 'random_forest_reg', label: 'Random Forest Regressor' },
  { key: 'gradient_boosting_reg', label: 'Gradient Boosting Regressor' },
  { key: 'xgboost_reg', label: 'XGBoost Regressor' },
];

export function MlLabView({
  dataset,
  activeMlRun,
  onRunComplete,
  onOpenPredict,
  onGoUpload,
}: MlLabViewProps) {
  const [targetColumn, setTargetColumn] = useState('');
  const [problemType, setProblemType] = useState<ProblemType>('classification');
  const [featureColumns, setFeatureColumns] = useState<string[]>([]);
  const [testSize, setTestSize] = useState(0.2);
  const [missingStrategy, setMissingStrategy] = useState<'median_mode' | 'mean_mode' | 'drop'>(
    'median_mode'
  );
  const [scaleNumerical, setScaleNumerical] = useState(true);
  const [encodeCategorical, setEncodeCategorical] = useState<'onehot' | 'ordinal'>('onehot');
  const [selectedModels, setSelectedModels] = useState<string[]>(
    CLASSIFICATION_MODELS.map((m) => m.key)
  );
  const [inspectedModelKey, setInspectedModelKey] = useState<string>('');
  const [training, setTraining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pastRuns, setPastRuns] = useState<MLRunResult[]>([]);

  useEffect(() => {
    if (!dataset) return;
    const cols = dataset.columns;
    const lastCol = cols[cols.length - 1];
    const defaultTarget = lastCol?.name ?? '';
    setTargetColumn(defaultTarget);

    const inferredType: ProblemType =
      lastCol && lastCol.kind === 'numerical' && lastCol.uniqueCount > 10
        ? 'regression'
        : 'classification';
    setProblemType(inferredType);
    setSelectedModels(
      inferredType === 'classification'
        ? CLASSIFICATION_MODELS.map((m) => m.key)
        : REGRESSION_MODELS.map((m) => m.key)
    );

    const usableFeatures = cols
      .filter((c) => c.name !== defaultTarget && !c.highCardinality && c.kind !== 'datetime')
      .map((c) => c.name);
    setFeatureColumns(usableFeatures);

    api
      .getMlRuns(dataset.id)
      .then((res) => setPastRuns(res.runs))
      .catch(() => {});
  }, [dataset?.id]);

  useEffect(() => {
    if (activeMlRun) {
      setInspectedModelKey(activeMlRun.recommendedModel);
    }
  }, [activeMlRun?.id]);

  if (!dataset) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h2 className="text-lg font-bold text-slate-900 mb-2">No dataset selected</h2>
        <p className="text-sm text-slate-600 mb-5">
          Upload or select a dataset to configure targets, train ML pipelines, and examine SHAP
          explanations.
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

  const handleTargetChange = (colName: string) => {
    setTargetColumn(colName);
    const info = dataset.columns.find((c) => c.name === colName);
    const nextType: ProblemType =
      info && info.kind === 'numerical' && info.uniqueCount > 10
        ? 'regression'
        : 'classification';
    setProblemType(nextType);
    setSelectedModels(
      nextType === 'classification'
        ? CLASSIFICATION_MODELS.map((m) => m.key)
        : REGRESSION_MODELS.map((m) => m.key)
    );
    setFeatureColumns((prev) => prev.filter((f) => f !== colName));
  };

  const handleProblemTypeChange = (nextType: ProblemType) => {
    setProblemType(nextType);
    setSelectedModels(
      nextType === 'classification'
        ? CLASSIFICATION_MODELS.map((m) => m.key)
        : REGRESSION_MODELS.map((m) => m.key)
    );
  };

  const toggleFeature = (col: string) => {
    setFeatureColumns((prev) =>
      prev.includes(col) ? prev.filter((x) => x !== col) : [...prev, col]
    );
  };

  const toggleModel = (key: string) => {
    setSelectedModels((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const handleTrain = async () => {
    setError(null);
    if (!targetColumn) {
      setError('Select a target variable first.');
      return;
    }
    if (featureColumns.length === 0) {
      setError('Select at least one input feature.');
      return;
    }
    if (selectedModels.length === 0) {
      setError('Select at least one algorithm to train.');
      return;
    }

    setTraining(true);
    try {
      const res = await api.trainModels(dataset.id, {
        problemType,
        targetColumn,
        featureColumns,
        testSize,
        missingStrategy,
        scaleNumerical,
        encodeCategorical,
        modelsToTrain: selectedModels,
      });
      onRunComplete(res.mlRun);
      setInspectedModelKey(res.mlRun.recommendedModel);
      setPastRuns((prev) => [res.mlRun, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Training failed.');
    } finally {
      setTraining(false);
    }
  };

  const modelChoices =
    problemType === 'classification' ? CLASSIFICATION_MODELS : REGRESSION_MODELS;
  const inspectedModel =
    activeMlRun?.models.find((m) => m.modelKey === inspectedModelKey) ??
    activeMlRun?.models[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Automated Machine Learning &amp; SHAP Lab
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Leak-free pipelines fit imputers, encoders, and scalers strictly on training folds before
            scoring held-out test records.
          </p>
        </div>
        {pastRuns.length > 0 && (
          <select
            value={activeMlRun?.id ?? ''}
            onChange={(e) => {
              const found = pastRuns.find((r) => r.id === e.target.value);
              if (found) onRunComplete(found);
            }}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="" disabled>
              Load Saved Run ({pastRuns.length})
            </option>
            {pastRuns.map((r) => (
              <option key={r.id} value={r.id}>
                {r.targetColumn} ({r.problemType}) · {new Date(r.createdAt).toLocaleTimeString()}
              </option>
            ))}
          </select>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      {/* Configuration Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Target Variable (Predict)
            </label>
            <select
              value={targetColumn}
              onChange={(e) => handleTargetChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {dataset.columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.kind} · {c.uniqueCount} unique)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Problem Type</label>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => handleProblemTypeChange('classification')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  problemType === 'classification'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Classification
              </button>
              <button
                type="button"
                onClick={() => handleProblemTypeChange('regression')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  problemType === 'regression'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Regression
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Holdout Test Split ({Math.round(testSize * 100)}% Test /{' '}
              {Math.round((1 - testSize) * 100)}% Train)
            </label>
            <input
              type="range"
              min={0.1}
              max={0.4}
              step={0.05}
              value={testSize}
              onChange={(e) => setTestSize(Number(e.target.value))}
              className="w-full accent-blue-600 mt-2"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Missing Value Strategy
            </label>
            <select
              value={missingStrategy}
              onChange={(e) =>
                setMissingStrategy(e.target.value as 'median_mode' | 'mean_mode' | 'drop')
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="median_mode">Impute Median / Mode (Train-fit)</option>
              <option value="mean_mode">Impute Mean / Mode (Train-fit)</option>
              <option value="drop">Drop Rows with Missing Values</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-slate-200">
          {/* Feature Selection */}
          <div className="lg:col-span-6">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700">
                Input Features ({featureColumns.length} selected)
              </span>
              <button
                type="button"
                onClick={() =>
                  setFeatureColumns(
                    dataset.columns
                      .filter((c) => c.name !== targetColumn && !c.highCardinality)
                      .map((c) => c.name)
                  )
                }
                className="text-xs text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
              >
                Select recommended
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto p-2 border border-slate-200 rounded-lg bg-slate-50/50">
              {dataset.columns
                .filter((c) => c.name !== targetColumn)
                .map((c) => (
                  <label
                    key={c.name}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer truncate"
                  >
                    <input
                      type="checkbox"
                      checked={featureColumns.includes(c.name)}
                      onChange={() => toggleFeature(c.name)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span className="truncate font-mono" title={c.name}>
                      {c.name}
                    </span>
                  </label>
                ))}
            </div>
          </div>

          {/* Encoding, Scaling & Algorithms */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Categorical Encoding
                </span>
                <select
                  value={encodeCategorical}
                  onChange={(e) => setEncodeCategorical(e.target.value as 'onehot' | 'ordinal')}
                  className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="onehot">One-Hot Encoding</option>
                  <option value="ordinal">Ordinal Encoding</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 mt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scaleNumerical}
                  onChange={(e) => setScaleNumerical(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                Standardize Numerical Features (Train-fit)
              </label>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-2">
                Algorithms to Train &amp; Compare
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {modelChoices.map((m) => (
                  <label
                    key={m.key}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedModels.includes(m.key)}
                      onChange={() => toggleModel(m.key)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>{m.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 flex items-center justify-end">
          <button
            type="button"
            disabled={training}
            onClick={handleTrain}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            {training ? 'Training & Computing SHAP...' : 'Train & Evaluate Models'}
          </button>
        </div>
      </div>

      {/* Results & Evaluation */}
      {activeMlRun && (
        <div className="space-y-6">
          {/* Warnings */}
          {activeMlRun.warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-1.5">
              {activeMlRun.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Recommended Model Callout */}
          <div className="bg-[#0B1221] text-white rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Award className="w-5 h-5 text-violet-300 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-medium text-violet-300">
                  Recommended Model (Evaluated on Held-Out Test Set)
                </div>
                <h2 className="text-lg font-bold mt-0.5">
                  {activeMlRun.models.find((m) => m.modelKey === activeMlRun.recommendedModel)
                    ?.modelName ?? activeMlRun.recommendedModel}
                </h2>
                <p className="text-sm text-slate-300 mt-1">{activeMlRun.recommendationReason}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenPredict(activeMlRun)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Open Prediction Studio
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Model Comparison Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Model Comparison ({activeMlRun.problemType}) — Click any row to inspect charts
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                    <th className="py-3 px-4">Algorithm</th>
                    {activeMlRun.problemType === 'classification' ? (
                      <>
                        <th className="py-3 px-4 text-right">Test Accuracy</th>
                        <th className="py-3 px-4 text-right">Precision</th>
                        <th className="py-3 px-4 text-right">Recall</th>
                        <th className="py-3 px-4 text-right">F1-Score</th>
                        <th className="py-3 px-4 text-right">ROC-AUC</th>
                        <th className="py-3 px-4 text-right">Train Acc</th>
                      </>
                    ) : (
                      <>
                        <th className="py-3 px-4 text-right">Test R²</th>
                        <th className="py-3 px-4 text-right">RMSE</th>
                        <th className="py-3 px-4 text-right">MAE</th>
                        <th className="py-3 px-4 text-right">MSE</th>
                        <th className="py-3 px-4 text-right">Train R²</th>
                      </>
                    )}
                    <th className="py-3 px-4 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeMlRun.models.map((m) => {
                    const isBest = m.modelKey === activeMlRun.recommendedModel;
                    const isSelected = m.modelKey === inspectedModel?.modelKey;
                    return (
                      <tr
                        key={m.modelKey}
                        onClick={() => setInspectedModelKey(m.modelKey)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {m.modelName}
                            {isBest && (
                              <span className="ml-2 text-[11px] font-medium text-blue-700">
                                · Recommended
                              </span>
                            )}
                          </div>
                          {m.overfitWarning && (
                            <div className="text-[11px] text-amber-700 mt-0.5">
                              {m.overfitWarning}
                            </div>
                          )}
                        </td>
                        {activeMlRun.problemType === 'classification' ? (
                          <>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                              {(m.testMetrics.accuracy * 100).toFixed(1)}%
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                              {(m.testMetrics.precision * 100).toFixed(1)}%
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                              {(m.testMetrics.recall * 100).toFixed(1)}%
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-blue-700">
                              {(m.testMetrics.f1 * 100).toFixed(1)}%
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                              {m.testMetrics.rocAuc}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                              {(m.trainMetrics.accuracy * 100).toFixed(1)}%
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-blue-700">
                              {m.testMetrics.r2}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                              {m.testMetrics.rmse}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                              {m.testMetrics.mae}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                              {m.testMetrics.mse}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                              {m.trainMetrics.r2}
                            </td>
                          </>
                        )}
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                          {m.trainingTimeMs} ms
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Diagnostics + Explainable AI (SHAP) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Diagnostic Plot for Selected Model */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-base font-semibold text-slate-900 mb-2">
                {inspectedModel?.modelName} — Held-Out Test Diagnostics
              </h3>
              {inspectedModel?.confusionMatrix && (
                <PlotlyChart
                  traces={[
                    {
                      type: 'heatmap',
                      x: inspectedModel.confusionMatrix.labels,
                      y: inspectedModel.confusionMatrix.labels,
                      z: inspectedModel.confusionMatrix.matrix,
                      text: inspectedModel.confusionMatrix.matrix.map((row) =>
                        row.map((v) => String(v))
                      ),
                      texttemplate: '%{text}',
                      colorscale: 'Blues',
                    },
                  ]}
                  layout={{
                    title: { text: 'Confusion Matrix (Actual vs Predicted)' },
                    xaxis: { title: 'Predicted Class' },
                    yaxis: { title: 'Actual Class', autorange: 'reversed' },
                    margin: { t: 44, r: 24, b: 56, l: 72 },
                  }}
                  filename={`confusion-matrix-${inspectedModel.modelKey}`}
                  height={340}
                />
              )}

              {inspectedModel?.rocCurve && (
                <div className="mt-4 pt-4 border-t border-slate-200">
                  <PlotlyChart
                    traces={[
                      {
                        type: 'scatter',
                        mode: 'lines',
                        name: `ROC (AUC = ${inspectedModel.rocCurve.auc})`,
                        x: inspectedModel.rocCurve.fpr,
                        y: inspectedModel.rocCurve.tpr,
                        line: { color: '#2563EB', width: 2.5 },
                      },
                      {
                        type: 'scatter',
                        mode: 'lines',
                        name: 'Random Baseline',
                        x: [0, 1],
                        y: [0, 1],
                        line: { color: '#94A3B8', dash: 'dash', width: 1.5 },
                      },
                    ]}
                    layout={{
                      title: { text: `ROC Curve (AUC = ${inspectedModel.rocCurve.auc})` },
                      xaxis: { title: 'False Positive Rate', range: [0, 1] },
                      yaxis: { title: 'True Positive Rate', range: [0, 1] },
                      margin: { t: 44, r: 24, b: 50, l: 56 },
                    }}
                    filename={`roc-${inspectedModel.modelKey}`}
                    height={300}
                  />
                </div>
              )}

              {inspectedModel?.residualSummary && (
                <PlotlyChart
                  traces={[
                    {
                      type: 'scatter',
                      mode: 'markers',
                      name: 'Predictions',
                      x: inspectedModel.residualSummary.actualSample,
                      y: inspectedModel.residualSummary.predictedSample,
                      marker: { color: '#2563EB', size: 7, opacity: 0.78 },
                    },
                    {
                      type: 'scatter',
                      mode: 'lines',
                      name: 'Ideal Fit (y = x)',
                      x: [
                        Math.min(...inspectedModel.residualSummary.actualSample),
                        Math.max(...inspectedModel.residualSummary.actualSample),
                      ],
                      y: [
                        Math.min(...inspectedModel.residualSummary.actualSample),
                        Math.max(...inspectedModel.residualSummary.actualSample),
                      ],
                      line: { color: '#7C3AED', dash: 'dash', width: 2 },
                    },
                  ]}
                  layout={{
                    title: { text: 'Actual vs Predicted Values (Test Set)' },
                    xaxis: { title: `Actual ${activeMlRun.targetColumn}` },
                    yaxis: { title: `Predicted ${activeMlRun.targetColumn}` },
                    margin: { t: 44, r: 24, b: 56, l: 64 },
                  }}
                  filename={`actual-vs-pred-${inspectedModel.modelKey}`}
                  height={360}
                />
              )}
            </div>

            {/* SHAP Explainable AI Panel */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
              <div className="mb-3">
                <h3 className="text-base font-semibold text-slate-900">
                  Explainable AI — Global SHAP Feature Importance
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Mean absolute Shapley attribution across held-out test records (Baseline
                  expectation:{' '}
                  <span className="font-mono tabular-nums font-medium">
                    {activeMlRun.expectedBaseline}
                  </span>
                  ).
                </p>
              </div>

              <PlotlyChart
                traces={[
                  {
                    type: 'bar',
                    orientation: 'h',
                    y: [...activeMlRun.shapGlobal].slice(0, 10).reverse().map((s) => s.feature),
                    x: [...activeMlRun.shapGlobal].slice(0, 10).reverse().map((s) => s.meanAbsShap),
                    marker: {
                      color: [...activeMlRun.shapGlobal]
                        .slice(0, 10)
                        .reverse()
                        .map((s) =>
                          s.direction === 'positive'
                            ? '#2563EB'
                            : s.direction === 'negative'
                            ? '#7C3AED'
                            : '#475569'
                        ),
                    },
                  },
                ]}
                layout={{
                  title: { text: 'Top Feature Drivers (Mean |SHAP|)' },
                  xaxis: { title: 'Mean |SHAP Contribution|' },
                  margin: { t: 44, r: 24, b: 50, l: 140 },
                }}
                filename="shap-global-importance"
                height={340}
              />

              <div className="mt-4 pt-4 border-t border-slate-200 space-y-2">
                {activeMlRun.shapGlobal.slice(0, 6).map((sh) => (
                  <div
                    key={sh.feature}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0"
                  >
                    <span className="font-mono font-medium text-slate-900">{sh.feature}</span>
                    <span className="text-slate-600">
                      Mean |SHAP|{' '}
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {sh.meanAbsShap}
                      </span>{' '}
                      <span aria-hidden="true">·</span> {sh.direction} avg effect
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

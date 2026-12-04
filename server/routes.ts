import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import multer from 'multer';
import type {
  CleaningOperationLog,
  DashboardOverview,
  DatasetDetail,
  DatasetProfile,
  DatasetSummary,
  EDAResult,
  MLRunResult,
  ReportRecord,
} from '../src/types.ts';
import { askDataAssistant } from './assistant.ts';
import {
  type AuthRequest,
  createSession,
  hashPassword,
  requireAuth,
  revokeSession,
  validateEmail,
  validatePasswordStrength,
  verifyPassword,
} from './auth.ts';
import { applyCleaningOperation, type CleaningActionType } from './cleaner.ts';
import { db } from './db.ts';
import { runEDA } from './eda.ts';
import { buildPredictionExplanation, computeGlobalShap } from './explainability.ts';
import {
  type FittedPipeline,
  type MLTrainRequest,
  type TrainedModelArtifact,
  trainMLModels,
} from './ml.ts';
import { profileDataset } from './profiler.ts';
import { generateExcelReport, generatePdfReport } from './reports.ts';
import { SAMPLE_DATASETS } from './samples.ts';
import { MAX_UPLOAD_BYTES, parseUploadedDataset, type RawRow } from './upload.ts';
import { buildPlotlyChartPayload, type ChartSpecRequest } from './viz.ts';

export const apiRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

interface DatasetRowRecord {
  id: string;
  user_id: string;
  name: string;
  original_filename: string;
  file_size: number;
  row_count: number;
  col_count: number;
  original_row_count: number;
  original_col_count: number;
  quality_score: number;
  original_quality_score: number;
  cleaned_version_active: number;
  original_data_json: string;
  cleaned_data_json: string;
  original_profile_json: string;
  current_profile_json: string;
  cleaning_logs_json: string;
  eda_json: string;
  created_at: string;
  updated_at: string;
}

function toDatasetSummary(row: DatasetRowRecord, modelsTrainedCount = 0): DatasetSummary {
  const logs = JSON.parse(row.cleaning_logs_json || '[]') as CleaningOperationLog[];
  return {
    id: row.id,
    name: row.name,
    originalFilename: row.original_filename,
    fileSize: row.file_size,
    rowCount: row.row_count,
    colCount: row.col_count,
    originalRowCount: row.original_row_count,
    originalColCount: row.original_col_count,
    qualityScore: row.quality_score,
    originalQualityScore: row.original_quality_score,
    cleanedVersionActive: Boolean(row.cleaned_version_active),
    cleaningLogsCount: logs.length,
    modelsTrainedCount,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toDatasetDetail(row: DatasetRowRecord, modelsTrainedCount = 0): DatasetDetail {
  const originalRows = JSON.parse(row.original_data_json) as RawRow[];
  const cleanedRows = JSON.parse(row.cleaned_data_json) as RawRow[];
  const originalProfile = JSON.parse(row.original_profile_json) as DatasetProfile;
  const currentProfile = JSON.parse(row.current_profile_json) as DatasetProfile;
  const cleaningLogs = JSON.parse(row.cleaning_logs_json || '[]') as CleaningOperationLog[];
  const eda = JSON.parse(row.eda_json) as EDAResult;

  return {
    ...toDatasetSummary(row, modelsTrainedCount),
    columns: currentProfile.columns,
    originalProfile,
    currentProfile,
    cleaningLogs,
    eda,
    previewRows: cleanedRows.slice(0, 60),
    originalPreviewRows: originalRows.slice(0, 60),
  };
}

// --- Public Auth & Contact Routes ---
apiRouter.post('/auth/register', (req, res: Response) => {
  const { name, email, password } = req.body ?? {};
  if (typeof name !== 'string' || name.trim().length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }
  if (!validateEmail(email)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  const pwdErr = validatePasswordStrength(password);
  if (pwdErr) {
    res.status(400).json({ error: pwdErr });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  db.prepare(
    'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, name.trim(), normalizedEmail, passwordHash, now);

  const token = createSession(id);
  res.status(201).json({
    token,
    user: { id, name: name.trim(), email: normalizedEmail, createdAt: now },
  });
});

apiRouter.post('/auth/login', (req, res: Response) => {
  const { email, password } = req.body ?? {};
  if (!validateEmail(email) || typeof password !== 'string' || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const userRow = db
    .prepare('SELECT id, name, email, password_hash, created_at FROM users WHERE email = ?')
    .get(normalizedEmail) as
    | { id: string; name: string; email: string; password_hash: string; created_at: string }
    | undefined;

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = createSession(userRow.id);
  res.json({
    token,
    user: {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      createdAt: userRow.created_at,
    },
  });
});

apiRouter.post('/auth/logout', requireAuth, (req: AuthRequest, res: Response) => {
  if (req.tokenHash) {
    revokeSession(req.tokenHash);
  }
  res.json({ success: true });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({ user: req.user });
});

apiRouter.post('/contact', (req, res: Response) => {
  const { name, email, organization, message } = req.body ?? {};
  if (typeof name !== 'string' || name.trim().length < 2) {
    res.status(400).json({ error: 'Please enter your name.' });
    return;
  }
  if (!validateEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (typeof message !== 'string' || message.trim().length < 10) {
    res.status(400).json({ error: 'Message must be at least 10 characters.' });
    return;
  }

  db.prepare(
    'INSERT INTO contact_messages (id, name, email, organization, message, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    crypto.randomUUID(),
    name.trim(),
    email.trim().toLowerCase(),
    typeof organization === 'string' ? organization.trim() : '',
    message.trim(),
    new Date().toISOString()
  );

  res.status(201).json({
    success: true,
    message: 'Thank you. Your inquiry has been recorded and our team will respond shortly.',
  });
});

// --- Public Sample Dataset Catalog & Download ---
apiRouter.get('/samples', (_req, res: Response) => {
  res.json({
    samples: SAMPLE_DATASETS.map((s) => ({
      slug: s.slug,
      name: s.name,
      filename: s.filename,
      domain: s.domain,
      description: s.description,
      recommendedTarget: s.recommendedTarget,
      problemType: s.problemType,
      rowCount: s.rowCount,
    })),
  });
});

apiRouter.get('/samples/:slug/download', (req, res: Response) => {
  const sample = SAMPLE_DATASETS.find((s) => s.slug === req.params.slug);
  if (!sample) {
    res.status(404).json({ error: 'Sample dataset not found.' });
    return;
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${sample.filename}"`);
  res.send(sample.csvContent);
});

// --- Helper to ingest parsed rows into DB ---
function persistNewDataset(
  userId: string,
  name: string,
  originalFilename: string,
  fileSize: number,
  rows: RawRow[],
  columns: string[]
) {
  const profile = profileDataset(rows, columns);
  const eda = runEDA(rows, profile);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const dataJson = JSON.stringify(rows);
  const profileJson = JSON.stringify(profile);

  db.prepare(
    `INSERT INTO datasets (
      id, user_id, name, original_filename, file_size,
      row_count, col_count, original_row_count, original_col_count,
      quality_score, original_quality_score, cleaned_version_active,
      original_data_json, cleaned_data_json, original_profile_json, current_profile_json,
      cleaning_logs_json, eda_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, '[]', ?, ?, ?)`
  ).run(
    id,
    userId,
    name,
    originalFilename,
    fileSize,
    profile.rowCount,
    profile.colCount,
    profile.rowCount,
    profile.colCount,
    profile.quality.score,
    profile.quality.score,
    dataJson,
    dataJson,
    profileJson,
    profileJson,
    JSON.stringify(eda),
    now,
    now
  );

  const created = db
    .prepare('SELECT * FROM datasets WHERE id = ? AND user_id = ?')
    .get(id, userId) as unknown as DatasetRowRecord;
  return toDatasetDetail(created, 0);
}

// --- Protected Workspace Routes ---
apiRouter.get('/dashboard', requireAuth, (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const dsRows = db
    .prepare('SELECT * FROM datasets WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as unknown as DatasetRowRecord[];

  const mlRows = db
    .prepare(
      `SELECT m.id, m.dataset_id, m.problem_type, m.target_column, m.models_json, m.recommended_model, m.created_at, d.name as dataset_name
       FROM ml_runs m
       JOIN datasets d ON d.id = m.dataset_id
       WHERE m.user_id = ?
       ORDER BY m.created_at DESC`
    )
    .all(userId) as unknown as Array<{
    id: string;
    dataset_id: string;
    problem_type: 'classification' | 'regression';
    target_column: string;
    models_json: string;
    recommended_model: string;
    created_at: string;
    dataset_name: string;
  }>;

  const reportRows = db
    .prepare(
      `SELECT r.id, r.dataset_id, r.ml_run_id, r.title, r.format, r.created_at, d.name as dataset_name
       FROM reports r
       JOIN datasets d ON d.id = r.dataset_id
       WHERE r.user_id = ?
       ORDER BY r.created_at DESC
       LIMIT 10`
    )
    .all(userId) as unknown as Array<{
    id: string;
    dataset_id: string;
    ml_run_id: string | null;
    title: string;
    format: 'pdf' | 'xlsx';
    created_at: string;
    dataset_name: string;
  }>;

  const mlCountsByDataset = new Map<string, number>();
  let totalModelsTrained = 0;
  for (const r of mlRows) {
    const models = JSON.parse(r.models_json) as Array<{ modelKey: string }>;
    totalModelsTrained += models.length;
    mlCountsByDataset.set(r.dataset_id, (mlCountsByDataset.get(r.dataset_id) ?? 0) + models.length);
  }

  const totalDatasets = dsRows.length;
  const totalRecordsProcessed = dsRows.reduce((acc, d) => acc + d.row_count, 0);
  const avgQualityScore =
    totalDatasets > 0
      ? Number((dsRows.reduce((acc, d) => acc + d.quality_score, 0) / totalDatasets).toFixed(1))
      : 0;

  const recentDatasets = dsRows
    .slice(0, 8)
    .map((d) => toDatasetSummary(d, mlCountsByDataset.get(d.id) ?? 0));

  const recentMlRuns = mlRows.slice(0, 6).map((r) => {
    const models = JSON.parse(r.models_json) as Array<{
      modelKey: string;
      modelName: string;
      testMetrics: Record<string, number>;
    }>;
    const best = models.find((m) => m.modelKey === r.recommended_model) ?? models[0];
    const primaryMetricLabel = r.problem_type === 'classification' ? 'Test F1' : 'Test R²';
    const primaryMetricValue =
      r.problem_type === 'classification'
        ? Number(((best?.testMetrics.f1 ?? 0) * 100).toFixed(1))
        : Number((best?.testMetrics.r2 ?? 0).toFixed(3));
    return {
      id: r.id,
      datasetId: r.dataset_id,
      datasetName: r.dataset_name,
      problemType: r.problem_type,
      targetColumn: r.target_column,
      recommendedModel: best?.modelName ?? r.recommended_model,
      primaryMetricLabel,
      primaryMetricValue,
      createdAt: r.created_at,
    };
  });

  const recentReports: ReportRecord[] = reportRows.map((r) => ({
    id: r.id,
    datasetId: r.dataset_id,
    datasetName: r.dataset_name,
    mlRunId: r.ml_run_id,
    title: r.title,
    format: r.format,
    createdAt: r.created_at,
  }));

  const activityTimeline: DashboardOverview['activityTimeline'] = [];
  for (const d of dsRows.slice(0, 4)) {
    activityTimeline.push({
      id: `ds_${d.id}`,
      type: 'upload',
      title: `Dataset profiled: ${d.name}`,
      detail: `${d.row_count.toLocaleString()} rows · ${d.col_count} columns · Quality ${d.quality_score}/100`,
      timestamp: d.created_at,
    });
    const logs = JSON.parse(d.cleaning_logs_json || '[]') as CleaningOperationLog[];
    if (logs.length > 0) {
      const last = logs[logs.length - 1];
      activityTimeline.push({
        id: `cl_${d.id}_${logs.length}`,
        type: 'clean',
        title: `Cleaned ${d.name}`,
        detail: last.details,
        timestamp: last.timestamp,
      });
    }
  }
  for (const m of recentMlRuns.slice(0, 4)) {
    activityTimeline.push({
      id: `ml_${m.id}`,
      type: 'ml',
      title: `Trained ${m.problemType} models on ${m.datasetName}`,
      detail: `Target "${m.targetColumn}" · Recommended ${m.recommendedModel}`,
      timestamp: m.createdAt,
    });
  }
  for (const rep of recentReports.slice(0, 3)) {
    activityTimeline.push({
      id: `rep_${rep.id}`,
      type: 'report',
      title: `Generated ${rep.format.toUpperCase()} report`,
      detail: rep.title,
      timestamp: rep.createdAt,
    });
  }
  activityTimeline.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  res.json({
    totalDatasets,
    totalRecordsProcessed,
    avgQualityScore,
    totalModelsTrained,
    recentDatasets,
    recentMlRuns,
    recentReports,
    activityTimeline: activityTimeline.slice(0, 10),
  } satisfies DashboardOverview);
});

apiRouter.post('/samples/:slug/load', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const sample = SAMPLE_DATASETS.find((s) => s.slug === req.params.slug);
    if (!sample) {
      res.status(404).json({ error: 'Sample dataset not found.' });
      return;
    }
    const buf = Buffer.from(sample.csvContent, 'utf8');
    const parsed = await parseUploadedDataset(buf, sample.filename);
    const detail = persistNewDataset(
      req.user!.id,
      sample.name,
      sample.filename,
      buf.length,
      parsed.rows,
      parsed.columns
    );
    res.status(201).json({ dataset: detail });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to load sample dataset.' });
  }
});

apiRouter.post(
  '/datasets/upload',
  requireAuth,
  (req: AuthRequest, res: Response, next) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const msg =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
            ? 'File size exceeds the 15 MB limit.'
            : err instanceof Error
            ? err.message
            : 'Invalid file upload.';
        res.status(400).json({ error: msg });
        return;
      }
      next();
    });
  },
  async (req: AuthRequest, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a CSV or Excel (.xlsx) file to upload.' });
        return;
      }
      const customName =
        typeof req.body?.name === 'string' && req.body.name.trim().length > 0
          ? req.body.name.trim()
          : file.originalname.replace(/\.(csv|xlsx|xls)$/i, '');

      const parsed = await parseUploadedDataset(file.buffer, file.originalname);
      const detail = persistNewDataset(
        req.user!.id,
        customName,
        file.originalname,
        file.size,
        parsed.rows,
        parsed.columns
      );

      res.status(201).json({
        dataset: detail,
        warning: parsed.truncatedWarning,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to process dataset.',
      });
    }
  }
);

apiRouter.get('/datasets/:id', requireAuth, (req: AuthRequest, res: Response) => {
  const row = db
    .prepare('SELECT * FROM datasets WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user!.id) as DatasetRowRecord | undefined;

  if (!row) {
    res.status(404).json({ error: 'Dataset not found.' });
    return;
  }

  const mlRows = db
    .prepare('SELECT models_json FROM ml_runs WHERE dataset_id = ? AND user_id = ?')
    .all(row.id, req.user!.id) as unknown as Array<{ models_json: string }>;
  const modelsCount = mlRows.reduce(
    (acc, r) => acc + (JSON.parse(r.models_json) as unknown[]).length,
    0
  );

  res.json({ dataset: toDatasetDetail(row, modelsCount) });
});

apiRouter.delete('/datasets/:id', requireAuth, (req: AuthRequest, res: Response) => {
  const result = db
    .prepare('DELETE FROM datasets WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Dataset not found.' });
    return;
  }
  res.json({ success: true });
});

apiRouter.post('/datasets/:id/clean', requireAuth, (req: AuthRequest, res: Response) => {
  const row = db
    .prepare('SELECT * FROM datasets WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user!.id) as DatasetRowRecord | undefined;
  if (!row) {
    res.status(404).json({ error: 'Dataset not found.' });
    return;
  }

  const { actionType, column } = req.body ?? {};
  const validActions = new Set<CleaningActionType>([
    'drop_duplicates',
    'impute_mean',
    'impute_median',
    'impute_mode',
    'drop_missing_rows',
    'cap_outliers_iqr',
    'normalize_categories',
    'coerce_numeric',
    'auto_clean',
    'reset_original',
  ]);

  if (!validActions.has(actionType)) {
    res.status(400).json({ error: 'Invalid cleaning operation requested.' });
    return;
  }

  const originalRows = JSON.parse(row.original_data_json) as RawRow[];
  const currentCleanedRows = JSON.parse(row.cleaned_data_json) as RawRow[];
  const existingLogs = JSON.parse(row.cleaning_logs_json || '[]') as CleaningOperationLog[];

  const result = applyCleaningOperation(
    originalRows,
    currentCleanedRows,
    actionType,
    typeof column === 'string' && column ? column : null
  );

  const eda = runEDA(result.cleanedRows, result.profile);
  const updatedLogs =
    actionType === 'reset_original' ? [] : [...existingLogs, result.log];
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE datasets SET
      row_count = ?, col_count = ?, quality_score = ?,
      cleaned_version_active = ?,
      cleaned_data_json = ?, current_profile_json = ?,
      cleaning_logs_json = ?, eda_json = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    result.profile.rowCount,
    result.profile.colCount,
    result.profile.quality.score,
    actionType === 'reset_original' ? 0 : 1,
    JSON.stringify(result.cleanedRows),
    JSON.stringify(result.profile),
    JSON.stringify(updatedLogs),
    JSON.stringify(eda),
    now,
    row.id,
    req.user!.id
  );

  const updated = db
    .prepare('SELECT * FROM datasets WHERE id = ? AND user_id = ?')
    .get(row.id, req.user!.id) as unknown as DatasetRowRecord;

  res.json({
    dataset: toDatasetDetail(updated),
    operationLog: result.log,
  });
});

apiRouter.post('/datasets/:id/viz', requireAuth, (req: AuthRequest, res: Response) => {
  const row = db
    .prepare('SELECT * FROM datasets WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user!.id) as DatasetRowRecord | undefined;
  if (!row) {
    res.status(404).json({ error: 'Dataset not found.' });
    return;
  }

  const cleanedRows = JSON.parse(row.cleaned_data_json) as RawRow[];
  const profile = JSON.parse(row.current_profile_json) as DatasetProfile;
  const eda = JSON.parse(row.eda_json) as EDAResult;
  const spec = (req.body ?? {}) as ChartSpecRequest;

  const payload = buildPlotlyChartPayload(cleanedRows, profile, eda, spec);
  if ('error' in payload) {
    res.status(400).json(payload);
    return;
  }
  res.json(payload);
});

// --- Machine Learning & Explainability Routes ---
apiRouter.post('/datasets/:id/ml/train', requireAuth, (req: AuthRequest, res: Response) => {
  try {
    const row = db
      .prepare('SELECT * FROM datasets WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as DatasetRowRecord | undefined;
    if (!row) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }

    const body = req.body ?? {};
    const problemType = body.problemType === 'regression' ? 'regression' : 'classification';
    const targetColumn = String(body.targetColumn ?? '');
    const featureColumns = Array.isArray(body.featureColumns)
      ? (body.featureColumns as string[]).filter((f) => f && f !== targetColumn)
      : [];

    if (!targetColumn) {
      res.status(400).json({ error: 'Please select a target variable.' });
      return;
    }
    if (featureColumns.length === 0) {
      res.status(400).json({ error: 'Please select at least one input feature.' });
      return;
    }

    const defaultModels =
      problemType === 'classification'
        ? ['logistic_regression', 'decision_tree', 'random_forest', 'xgboost', 'lightgbm', 'svm']
        : [
            'linear_regression',
            'decision_tree_reg',
            'random_forest_reg',
            'gradient_boosting_reg',
            'xgboost_reg',
          ];

    const trainReq: MLTrainRequest = {
      problemType,
      targetColumn,
      featureColumns,
      testSize: Number(body.testSize ?? 0.2),
      missingStrategy: body.missingStrategy ?? 'median_mode',
      scaleNumerical: body.scaleNumerical !== false,
      encodeCategorical: body.encodeCategorical === 'ordinal' ? 'ordinal' : 'onehot',
      modelsToTrain:
        Array.isArray(body.modelsToTrain) && body.modelsToTrain.length > 0
          ? body.modelsToTrain
          : defaultModels,
    };

    const cleanedRows = JSON.parse(row.cleaned_data_json) as RawRow[];
    const profile = JSON.parse(row.current_profile_json) as DatasetProfile;

    const mlOut = trainMLModels(cleanedRows, profile, trainReq);
    const bestArtifact = mlOut.artifacts[mlOut.recommendedModel];
    const { shapGlobal, expectedBaseline } = computeGlobalShap(
      mlOut.testRowsRaw,
      mlOut.pipeline,
      bestArtifact
    );

    const runId = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO ml_runs (
        id, user_id, dataset_id, problem_type, target_column, feature_columns_json,
        config_json, models_json, recommended_model, recommendation_reason, warnings_json,
        shap_global_json, expected_baseline_json, class_labels_json, artifacts_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      runId,
      req.user!.id,
      row.id,
      problemType,
      targetColumn,
      JSON.stringify(featureColumns),
      JSON.stringify(trainReq),
      JSON.stringify(mlOut.evaluations),
      mlOut.recommendedModel,
      mlOut.recommendationReason,
      JSON.stringify(mlOut.warnings),
      JSON.stringify(shapGlobal),
      JSON.stringify(expectedBaseline),
      mlOut.pipeline.classLabels ? JSON.stringify(mlOut.pipeline.classLabels) : null,
      JSON.stringify({ pipeline: mlOut.pipeline, artifacts: mlOut.artifacts }),
      now
    );

    const result: MLRunResult = {
      id: runId,
      datasetId: row.id,
      datasetName: row.name,
      problemType,
      targetColumn,
      featureColumns,
      config: {
        testSize: trainReq.testSize,
        missingStrategy: trainReq.missingStrategy,
        scaleNumerical: trainReq.scaleNumerical,
        encodeCategorical: trainReq.encodeCategorical,
        modelsToTrain: trainReq.modelsToTrain,
      },
      models: mlOut.evaluations,
      recommendedModel: mlOut.recommendedModel,
      recommendationReason: mlOut.recommendationReason,
      warnings: mlOut.warnings,
      shapGlobal,
      expectedBaseline,
      classLabels: mlOut.pipeline.classLabels,
      createdAt: now,
    };

    res.status(201).json({ mlRun: result });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Model training failed.',
    });
  }
});

function formatMlRunRow(r: Record<string, unknown>): MLRunResult {
  return {
    id: r.id as string,
    datasetId: r.dataset_id as string,
    datasetName: (r.dataset_name as string | undefined) ?? undefined,
    problemType: r.problem_type as 'classification' | 'regression',
    targetColumn: r.target_column as string,
    featureColumns: JSON.parse(r.feature_columns_json as string),
    config: JSON.parse(r.config_json as string),
    models: JSON.parse(r.models_json as string),
    recommendedModel: r.recommended_model as string,
    recommendationReason: r.recommendation_reason as string,
    warnings: JSON.parse((r.warnings_json as string) || '[]'),
    shapGlobal: JSON.parse(r.shap_global_json as string),
    expectedBaseline: JSON.parse(r.expected_baseline_json as string),
    classLabels: r.class_labels_json ? JSON.parse(r.class_labels_json as string) : undefined,
    createdAt: r.created_at as string,
  };
}

apiRouter.get('/datasets/:id/ml/runs', requireAuth, (req: AuthRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT m.*, d.name as dataset_name
       FROM ml_runs m
       JOIN datasets d ON d.id = m.dataset_id
       WHERE m.dataset_id = ? AND m.user_id = ?
       ORDER BY m.created_at DESC`
    )
    .all(req.params.id, req.user!.id) as unknown as Array<Record<string, unknown>>;

  res.json({ runs: rows.map(formatMlRunRow) });
});

apiRouter.get('/ml-runs/:runId', requireAuth, (req: AuthRequest, res: Response) => {
  const row = db
    .prepare(
      `SELECT m.*, d.name as dataset_name
       FROM ml_runs m
       JOIN datasets d ON d.id = m.dataset_id
       WHERE m.id = ? AND m.user_id = ?`
    )
    .get(req.params.runId, req.user!.id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'ML run not found.' });
    return;
  }
  res.json({ mlRun: formatMlRunRow(row) });
});

apiRouter.post('/ml-runs/:runId/predict', requireAuth, (req: AuthRequest, res: Response) => {
  const row = db
    .prepare('SELECT * FROM ml_runs WHERE id = ? AND user_id = ?')
    .get(req.params.runId, req.user!.id) as
    | { artifacts_json: string; recommended_model: string }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Trained model run not found.' });
    return;
  }

  const { inputs, modelKey } = req.body ?? {};
  if (!inputs || typeof inputs !== 'object') {
    res.status(400).json({ error: 'Feature input values are required.' });
    return;
  }

  const parsed = JSON.parse(row.artifacts_json) as {
    pipeline: FittedPipeline;
    artifacts: Record<string, TrainedModelArtifact>;
  };

  const chosenKey = typeof modelKey === 'string' && parsed.artifacts[modelKey]
    ? modelKey
    : row.recommended_model;
  const artifact = parsed.artifacts[chosenKey];

  if (!artifact) {
    res.status(400).json({ error: 'Selected model artifact is unavailable.' });
    return;
  }

  // Validate numeric fields
  for (const t of parsed.pipeline.transforms) {
    const val = (inputs as Record<string, unknown>)[t.originalFeature];
    if (
      t.kind === 'numerical' &&
      val !== undefined &&
      val !== '' &&
      val !== null &&
      Number.isNaN(Number(String(val).replace(/[$,%,]/g, '')))
    ) {
      res.status(400).json({
        error: `Field "${t.originalFeature}" requires a valid numeric value.`,
      });
      return;
    }
  }

  const explanation = buildPredictionExplanation(inputs, parsed.pipeline, artifact);
  res.json({ prediction: explanation });
});

// --- AI Data Assistant Routes ---
apiRouter.get('/datasets/:id/assistant', requireAuth, (req: AuthRequest, res: Response) => {
  const ds = db
    .prepare('SELECT id FROM datasets WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user!.id);
  if (!ds) {
    res.status(404).json({ error: 'Dataset not found.' });
    return;
  }

  const messages = db
    .prepare(
      'SELECT id, role, content, created_at FROM assistant_messages WHERE dataset_id = ? AND user_id = ? ORDER BY created_at ASC'
    )
    .all(req.params.id, req.user!.id);
  res.json({ messages });
});

apiRouter.post('/datasets/:id/assistant', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ds = db
      .prepare('SELECT * FROM datasets WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as DatasetRowRecord | undefined;
    if (!ds) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }

    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question) {
      res.status(400).json({ error: 'Please enter a question about your dataset.' });
      return;
    }

    const cleanedRows = JSON.parse(ds.cleaned_data_json) as RawRow[];
    const profile = JSON.parse(ds.current_profile_json) as DatasetProfile;
    const eda = JSON.parse(ds.eda_json) as EDAResult;

    const latestMlRow = db
      .prepare(
        'SELECT * FROM ml_runs WHERE dataset_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1'
      )
      .get(ds.id, req.user!.id) as Record<string, unknown> | undefined;
    const latestMl = latestMlRow ? formatMlRunRow(latestMlRow) : null;

    const priorMsgs = db
      .prepare(
        'SELECT role, content FROM assistant_messages WHERE dataset_id = ? AND user_id = ? ORDER BY created_at ASC'
      )
      .all(ds.id, req.user!.id) as unknown as Array<{ role: string; content: string }>;

    const answer = await askDataAssistant(
      question,
      ds.name,
      cleanedRows,
      profile,
      eda,
      priorMsgs,
      latestMl
    );

    const nowUser = new Date().toISOString();
    const nowAsst = new Date(Date.now() + 1).toISOString();
    const userMsgId = crypto.randomUUID();
    const asstMsgId = crypto.randomUUID();

    db.prepare(
      'INSERT INTO assistant_messages (id, user_id, dataset_id, role, content, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(userMsgId, req.user!.id, ds.id, 'user', question, nowUser);
    db.prepare(
      'INSERT INTO assistant_messages (id, user_id, dataset_id, role, content, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(asstMsgId, req.user!.id, ds.id, 'assistant', answer, nowAsst);

    res.json({
      userMessage: { id: userMsgId, role: 'user', content: question, created_at: nowUser },
      assistantMessage: { id: asstMsgId, role: 'assistant', content: answer, created_at: nowAsst },
    });
  } catch (err) {
    res.status(502).json({
      error:
        err instanceof Error
          ? err.message
          : 'Failed to generate AI Data Assistant response.',
    });
  }
});

// --- Automated Report Generation & History ---
apiRouter.post('/reports/generate', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { datasetId, mlRunId, format } = req.body ?? {};
    if (format !== 'pdf' && format !== 'xlsx') {
      res.status(400).json({ error: 'Report format must be "pdf" or "xlsx".' });
      return;
    }

    const ds = db
      .prepare('SELECT * FROM datasets WHERE id = ? AND user_id = ?')
      .get(datasetId, req.user!.id) as DatasetRowRecord | undefined;
    if (!ds) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }

    const mlRow = mlRunId
      ? (db
          .prepare('SELECT * FROM ml_runs WHERE id = ? AND dataset_id = ? AND user_id = ?')
          .get(mlRunId, ds.id, req.user!.id) as Record<string, unknown> | undefined)
      : (db
          .prepare(
            'SELECT * FROM ml_runs WHERE dataset_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1'
          )
          .get(ds.id, req.user!.id) as Record<string, unknown> | undefined);

    const reportId = crypto.randomUUID();
    const now = new Date().toISOString();
    const title = `${ds.name} — Intelligence Report`;

    db.prepare(
      'INSERT INTO reports (id, user_id, dataset_id, ml_run_id, title, format, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      reportId,
      req.user!.id,
      ds.id,
      mlRow ? (mlRow.id as string) : null,
      title,
      format,
      now
    );

    res.status(201).json({
      report: {
        id: reportId,
        datasetId: ds.id,
        datasetName: ds.name,
        mlRunId: mlRow ? (mlRow.id as string) : null,
        title,
        format,
        createdAt: now,
      } satisfies ReportRecord,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to create report.',
    });
  }
});

apiRouter.get('/reports/:id/download', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rep = db
      .prepare('SELECT * FROM reports WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as
      | {
          id: string;
          dataset_id: string;
          ml_run_id: string | null;
          title: string;
          format: 'pdf' | 'xlsx';
          created_at: string;
        }
      | undefined;

    if (!rep) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    const ds = db
      .prepare('SELECT * FROM datasets WHERE id = ? AND user_id = ?')
      .get(rep.dataset_id, req.user!.id) as DatasetRowRecord | undefined;
    if (!ds) {
      res.status(404).json({ error: 'Associated dataset not found.' });
      return;
    }

    const mlRow = rep.ml_run_id
      ? (db
          .prepare('SELECT * FROM ml_runs WHERE id = ? AND user_id = ?')
          .get(rep.ml_run_id, req.user!.id) as Record<string, unknown> | undefined)
      : undefined;

    const payload = {
      title: rep.title,
      datasetName: ds.name,
      originalFilename: ds.original_filename,
      generatedBy: `${req.user!.name} (${req.user!.email})`,
      generatedAt: rep.created_at,
      originalProfile: JSON.parse(ds.original_profile_json) as DatasetProfile,
      currentProfile: JSON.parse(ds.current_profile_json) as DatasetProfile,
      cleaningLogs: JSON.parse(ds.cleaning_logs_json || '[]') as CleaningOperationLog[],
      eda: JSON.parse(ds.eda_json) as EDAResult,
      mlRun: mlRow ? formatMlRunRow(mlRow) : null,
      cleanedRowsSample: JSON.parse(ds.cleaned_data_json) as RawRow[],
    };

    const safeSlug = ds.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'datasage';

    if (rep.format === 'pdf') {
      const pdfBuf = await generatePdfReport(payload);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}-report.pdf"`);
      res.send(pdfBuf);
    } else {
      const xlsxBuf = await generateExcelReport(payload);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}-report.xlsx"`);
      res.send(xlsxBuf);
    }
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to export report.',
    });
  }
});

apiRouter.delete('/reports/:id', requireAuth, (req: AuthRequest, res: Response) => {
  const result = db
    .prepare('DELETE FROM reports WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  res.json({ success: true });
});

apiRouter.get('/history', requireAuth, (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const dsRows = db
    .prepare('SELECT * FROM datasets WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as unknown as DatasetRowRecord[];

  const mlRows = db
    .prepare(
      `SELECT m.*, d.name as dataset_name
       FROM ml_runs m
       JOIN datasets d ON d.id = m.dataset_id
       WHERE m.user_id = ?
       ORDER BY m.created_at DESC`
    )
    .all(userId) as unknown as Array<Record<string, unknown>>;

  const repRows = db
    .prepare(
      `SELECT r.*, d.name as dataset_name
       FROM reports r
       JOIN datasets d ON d.id = r.dataset_id
       WHERE r.user_id = ?
       ORDER BY r.created_at DESC`
    )
    .all(userId) as unknown as Array<{
    id: string;
    dataset_id: string;
    dataset_name: string;
    ml_run_id: string | null;
    title: string;
    format: 'pdf' | 'xlsx';
    created_at: string;
  }>;

  const mlCountMap = new Map<string, number>();
  for (const r of mlRows) {
    const dsId = r.dataset_id as string;
    const count = (JSON.parse(r.models_json as string) as unknown[]).length;
    mlCountMap.set(dsId, (mlCountMap.get(dsId) ?? 0) + count);
  }

  res.json({
    datasets: dsRows.map((d) => toDatasetSummary(d, mlCountMap.get(d.id) ?? 0)),
    mlRuns: mlRows.map(formatMlRunRow),
    reports: repRows.map((r) => ({
      id: r.id,
      datasetId: r.dataset_id,
      datasetName: r.dataset_name,
      mlRunId: r.ml_run_id,
      title: r.title,
      format: r.format,
      createdAt: r.created_at,
    })),
  });
});

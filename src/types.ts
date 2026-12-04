export type ColumnKind = 'numerical' | 'categorical' | 'boolean' | 'datetime';

export interface ColumnProfile {
  name: string;
  kind: ColumnKind;
  rawType: string;
  nonNullCount: number;
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  highCardinality: boolean;
  inconsistentCategories: boolean;
  inconsistentSamples?: string[];
  outlierCount: number;
  invalidCount: number;
  sampleValues: string[];
  // Numerical summary
  mean?: number | null;
  median?: number | null;
  mode?: string | number | null;
  std?: number | null;
  min?: number | null;
  max?: number | null;
  q1?: number | null;
  q3?: number | null;
  iqr?: number | null;
  skewness?: number | null;
  // Categorical summary
  topCategories?: Array<{ value: string; count: number; pct: number }>;
}

export interface QualityBreakdown {
  score: number;
  completenessScore: number;
  uniquenessScore: number;
  consistencyScore: number;
  validityScore: number;
  rules: Array<{ label: string; weight: number; achieved: number; detail: string }>;
}

export interface CleaningRecommendation {
  id: string;
  column: string | null;
  issueType:
    | 'missing'
    | 'duplicates'
    | 'outliers'
    | 'inconsistent_categories'
    | 'type_mismatch'
    | 'high_cardinality';
  severity: 'high' | 'medium' | 'low';
  description: string;
  recommendedAction: string;
  actionType:
    | 'drop_duplicates'
    | 'impute_mean'
    | 'impute_median'
    | 'impute_mode'
    | 'drop_missing_rows'
    | 'cap_outliers_iqr'
    | 'normalize_categories'
    | 'coerce_numeric';
}

export interface CleaningOperationLog {
  timestamp: string;
  actionType: string;
  column: string | null;
  details: string;
  rowsBefore: number;
  rowsAfter: number;
  qualityBefore: number;
  qualityAfter: number;
}

export interface DatasetProfile {
  rowCount: number;
  colCount: number;
  duplicateCount: number;
  totalMissingCells: number;
  missingPct: number;
  totalOutliers: number;
  numericalColumns: string[];
  categoricalColumns: string[];
  booleanColumns: string[];
  datetimeColumns: string[];
  highCardinalityColumns: string[];
  quality: QualityBreakdown;
  columns: ColumnProfile[];
  recommendations: CleaningRecommendation[];
}

export interface EDAResult {
  shape: { rows: number; cols: number };
  memoryEstimateKB: number;
  descriptiveStats: Array<{
    column: string;
    count: number;
    mean: number | null;
    median: number | null;
    mode: string | number | null;
    std: number | null;
    min: number | null;
    q1: number | null;
    q3: number | null;
    max: number | null;
  }>;
  correlations: {
    columns: string[];
    matrix: number[][];
    strongPairs: Array<{ colA: string; colB: string; r: number }>;
  };
  categoricalBreakdowns: Array<{
    column: string;
    uniqueCount: number;
    frequencies: Array<{ value: string; count: number; pct: number }>;
  }>;
  groupAggregations: Array<{
    groupBy: string;
    metric: string;
    groups: Array<{ category: string; count: number; mean: number; sum: number; min: number; max: number }>;
  }>;
  insights: string[];
}

export interface DatasetSummary {
  id: string;
  name: string;
  originalFilename: string;
  fileSize: number;
  rowCount: number;
  colCount: number;
  originalRowCount: number;
  originalColCount: number;
  qualityScore: number;
  originalQualityScore: number;
  cleanedVersionActive: boolean;
  cleaningLogsCount: number;
  modelsTrainedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DatasetDetail extends DatasetSummary {
  columns: ColumnProfile[];
  originalProfile: DatasetProfile;
  currentProfile: DatasetProfile;
  cleaningLogs: CleaningOperationLog[];
  eda: EDAResult;
  previewRows: Array<Record<string, unknown>>;
  originalPreviewRows: Array<Record<string, unknown>>;
}

export type ProblemType = 'classification' | 'regression';

export interface ModelEvaluationResult {
  modelKey: string;
  modelName: string;
  problemType: ProblemType;
  trainMetrics: Record<string, number>;
  testMetrics: Record<string, number>;
  confusionMatrix?: {
    labels: string[];
    matrix: number[][];
  };
  rocCurve?: {
    fpr: number[];
    tpr: number[];
    auc: number;
  };
  residualSummary?: {
    meanError: number;
    stdError: number;
    actualSample: number[];
    predictedSample: number[];
  };
  featureImportances: Array<{ feature: string; importance: number }>;
  overfitWarning?: string;
  trainingTimeMs: number;
}

export interface ShapGlobalItem {
  feature: string;
  meanAbsShap: number;
  meanSignedShap: number;
  direction: 'positive' | 'negative' | 'mixed';
}

export interface MLRunResult {
  id: string;
  datasetId: string;
  datasetName?: string;
  problemType: ProblemType;
  targetColumn: string;
  featureColumns: string[];
  config: {
    testSize: number;
    missingStrategy: 'median_mode' | 'mean_mode' | 'drop';
    scaleNumerical: boolean;
    encodeCategorical: 'onehot' | 'ordinal';
    modelsToTrain: string[];
  };
  models: ModelEvaluationResult[];
  recommendedModel: string;
  recommendationReason: string;
  warnings: string[];
  shapGlobal: ShapGlobalItem[];
  expectedBaseline: number | string;
  classLabels?: string[];
  createdAt: string;
}

export interface PredictionResponse {
  modelKey: string;
  modelName: string;
  problemType: ProblemType;
  prediction: string | number;
  probabilities?: Array<{ label: string; probability: number }>;
  confidenceNote: string;
  baselineValue: number;
  localExplanations: Array<{
    feature: string;
    inputValue: string;
    contribution: number;
    direction: 'positive' | 'negative';
  }>;
  narrative: string;
}

export interface ReportRecord {
  id: string;
  datasetId: string;
  datasetName: string;
  mlRunId: string | null;
  title: string;
  format: 'pdf' | 'xlsx';
  createdAt: string;
}

export interface DashboardOverview {
  totalDatasets: number;
  totalRecordsProcessed: number;
  avgQualityScore: number;
  totalModelsTrained: number;
  recentDatasets: DatasetSummary[];
  recentMlRuns: Array<{
    id: string;
    datasetId: string;
    datasetName: string;
    problemType: ProblemType;
    targetColumn: string;
    recommendedModel: string;
    primaryMetricLabel: string;
    primaryMetricValue: number;
    createdAt: string;
  }>;
  recentReports: ReportRecord[];
  activityTimeline: Array<{
    id: string;
    type: 'upload' | 'clean' | 'ml' | 'report';
    title: string;
    detail: string;
    timestamp: string;
  }>;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

import type {
  AuthUser,
  DashboardOverview,
  DatasetDetail,
  DatasetSummary,
  MLRunResult,
  PredictionResponse,
  ProblemType,
  ReportRecord,
} from './types';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers ?? {});
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) errMsg = json.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(errMsg);
  }

  return (await res.json()) as T;
}

export async function downloadAuthorizedFile(path: string, fallbackFilename: string) {
  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(path, { headers });
  if (!res.ok) {
    let errMsg = `Download failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) errMsg = json.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }
  const blob = await res.blob();
  const disp = res.headers.get('Content-Disposition') ?? '';
  const match = disp.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? fallbackFilename;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  register: (payload: { name: string; email: string; password: string }) =>
    apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => apiRequest<{ success: boolean }>('/api/auth/logout', { method: 'POST' }),

  contact: (payload: { name: string; email: string; organization: string; message: string }) =>
    apiRequest<{ success: boolean; message: string }>('/api/contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSamples: () =>
    apiRequest<{
      samples: Array<{
        slug: string;
        name: string;
        filename: string;
        domain: string;
        description: string;
        recommendedTarget: string;
        problemType: ProblemType;
        rowCount: number;
      }>;
    }>('/api/samples'),

  loadSample: (slug: string) =>
    apiRequest<{ dataset: DatasetDetail }>(`/api/samples/${encodeURIComponent(slug)}/load`, {
      method: 'POST',
    }),

  getDashboard: () => apiRequest<DashboardOverview>('/api/dashboard'),

  uploadDataset: (file: File, name?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (name) form.append('name', name);
    return apiRequest<{ dataset: DatasetDetail; warning?: string }>('/api/datasets/upload', {
      method: 'POST',
      body: form,
    });
  },

  getDataset: (id: string) =>
    apiRequest<{ dataset: DatasetDetail }>(`/api/datasets/${encodeURIComponent(id)}`),

  deleteDataset: (id: string) =>
    apiRequest<{ success: boolean }>(`/api/datasets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  cleanDataset: (id: string, actionType: string, column?: string | null) =>
    apiRequest<{ dataset: DatasetDetail; operationLog: unknown }>(
      `/api/datasets/${encodeURIComponent(id)}/clean`,
      {
        method: 'POST',
        body: JSON.stringify({ actionType, column: column ?? null }),
      }
    ),

  getChartData: (
    id: string,
    spec: {
      chartType: string;
      xColumn?: string;
      yColumn?: string;
      groupColumn?: string;
      filterColumn?: string;
      filterValue?: string;
    }
  ) =>
    apiRequest<{
      traces: Record<string, unknown>[];
      layout: Record<string, unknown>;
      filteredRowCount: number;
      totalRowCount: number;
    }>(`/api/datasets/${encodeURIComponent(id)}/viz`, {
      method: 'POST',
      body: JSON.stringify(spec),
    }),

  trainModels: (
    id: string,
    payload: {
      problemType: ProblemType;
      targetColumn: string;
      featureColumns: string[];
      testSize: number;
      missingStrategy: 'median_mode' | 'mean_mode' | 'drop';
      scaleNumerical: boolean;
      encodeCategorical: 'onehot' | 'ordinal';
      modelsToTrain: string[];
    }
  ) =>
    apiRequest<{ mlRun: MLRunResult }>(`/api/datasets/${encodeURIComponent(id)}/ml/train`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMlRuns: (datasetId: string) =>
    apiRequest<{ runs: MLRunResult[] }>(
      `/api/datasets/${encodeURIComponent(datasetId)}/ml/runs`
    ),

  getMlRun: (runId: string) =>
    apiRequest<{ mlRun: MLRunResult }>(`/api/ml-runs/${encodeURIComponent(runId)}`),

  predict: (runId: string, inputs: Record<string, unknown>, modelKey?: string) =>
    apiRequest<{ prediction: PredictionResponse }>(
      `/api/ml-runs/${encodeURIComponent(runId)}/predict`,
      {
        method: 'POST',
        body: JSON.stringify({ inputs, modelKey }),
      }
    ),

  getAssistantMessages: (datasetId: string) =>
    apiRequest<{
      messages: Array<{ id: string; role: 'user' | 'assistant'; content: string; created_at: string }>;
    }>(`/api/datasets/${encodeURIComponent(datasetId)}/assistant`),

  askAssistant: (datasetId: string, question: string) =>
    apiRequest<{
      userMessage: { id: string; role: 'user'; content: string; created_at: string };
      assistantMessage: { id: string; role: 'assistant'; content: string; created_at: string };
    }>(`/api/datasets/${encodeURIComponent(datasetId)}/assistant`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  generateReport: (datasetId: string, format: 'pdf' | 'xlsx', mlRunId?: string | null) =>
    apiRequest<{ report: ReportRecord }>('/api/reports/generate', {
      method: 'POST',
      body: JSON.stringify({ datasetId, format, mlRunId: mlRunId ?? null }),
    }),

  deleteReport: (id: string) =>
    apiRequest<{ success: boolean }>(`/api/reports/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getHistory: () =>
    apiRequest<{
      datasets: DatasetSummary[];
      mlRuns: MLRunResult[];
      reports: ReportRecord[];
    }>('/api/history'),
};

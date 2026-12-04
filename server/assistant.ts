import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { DatasetProfile, EDAResult, MLRunResult } from '../src/types.ts';
import type { RawRow } from './upload.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to enable the AI Data Assistant.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Compute exact deterministic lookup tables so Gemini never has to guess
function buildVerifiedContextPayload(
  datasetName: string,
  rows: RawRow[],
  profile: DatasetProfile,
  eda: EDAResult,
  mlRun?: MLRunResult | null
) {
  const columnSummaries = profile.columns.map((c) => ({
    name: c.name,
    type: c.kind,
    missingCount: c.missingCount,
    missingPct: c.missingPct,
    uniqueCount: c.uniqueCount,
    outlierCount: c.outlierCount,
    mean: c.mean,
    median: c.median,
    mode: c.mode,
    std: c.std,
    min: c.min,
    max: c.max,
    topCategories: c.topCategories?.slice(0, 6),
  }));

  return {
    datasetName,
    rowCount: profile.rowCount,
    colCount: profile.colCount,
    duplicateCount: profile.duplicateCount,
    totalMissingCells: profile.totalMissingCells,
    missingPct: profile.missingPct,
    qualityScore: profile.quality.score,
    qualityBreakdown: profile.quality.rules,
    columns: columnSummaries,
    strongCorrelations: eda.correlations.strongPairs.slice(0, 10),
    groupAggregations: eda.groupAggregations.slice(0, 8),
    calculatedInsights: eda.insights,
    sampleRows: rows.slice(0, 5),
    latestMLRun: mlRun
      ? {
          problemType: mlRun.problemType,
          targetColumn: mlRun.targetColumn,
          recommendedModel: mlRun.recommendedModel,
          recommendationReason: mlRun.recommendationReason,
          models: mlRun.models.map((m) => ({
            modelName: m.modelName,
            testMetrics: m.testMetrics,
            trainMetrics: m.trainMetrics,
            overfitWarning: m.overfitWarning,
          })),
          shapTopFeatures: mlRun.shapGlobal.slice(0, 10),
        }
      : null,
  };
}

export async function askDataAssistant(
  question: string,
  datasetName: string,
  rows: RawRow[],
  profile: DatasetProfile,
  eda: EDAResult,
  history: Array<{ role: string; content: string }>,
  mlRun?: MLRunResult | null
): Promise<string> {
  const ai = getGeminiClient();
  const verifiedContext = buildVerifiedContextPayload(datasetName, rows, profile, eda, mlRun);

  const systemInstruction = `You are DataSage AI Assistant, a rigorous quantitative data scientist analyzing an uploaded tabular dataset.

CRITICAL ACCURACY RULES:
1. You must ONLY cite numbers, column names, categories, correlations, quality metrics, ML scores, and SHAP importances that appear explicitly in the VERIFIED_DATASET_CONTEXT below.
2. NEVER fabricate statistics, never estimate unseen aggregates, and never invent columns or records.
3. If the user asks for a calculation or cross-tabulation not pre-computed in VERIFIED_DATASET_CONTEXT (for example, a custom filter combination not listed in groupAggregations), clearly state what can be confirmed from the computed statistics and explain transparently why the uncomputed breakdown is not directly available in the summary context (suggesting the Visualization Studio or EDA tab for interactive filtering).
4. Keep responses concise, structured, and executive-ready with exact figures and units.`;

  const priorTurns = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n');

  const prompt = `VERIFIED_DATASET_CONTEXT (JSON):
${JSON.stringify(verifiedContext, null, 2)}

${priorTurns ? `RECENT CONVERSATION:\n${priorTurns}\n\n` : ''}USER QUESTION:
${question}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const answer = response.text?.trim();
  if (!answer) {
    throw new Error('The AI assistant returned an empty response. Please try rephrasing your question.');
  }
  return answer;
}

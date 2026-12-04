import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import type {
  CleaningOperationLog,
  DatasetProfile,
  EDAResult,
  MLRunResult,
} from '../src/types.ts';
import type { RawRow } from './upload.ts';

export interface ReportPayload {
  title: string;
  datasetName: string;
  originalFilename: string;
  generatedBy: string;
  generatedAt: string;
  originalProfile: DatasetProfile;
  currentProfile: DatasetProfile;
  cleaningLogs: CleaningOperationLog[];
  eda: EDAResult;
  mlRun?: MLRunResult | null;
  cleanedRowsSample: RawRow[];
}

export async function generatePdfReport(data: ReportPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 46, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const ensureSpace = (needed = 90) => {
      if (doc.y + needed > doc.page.height - 54) {
        doc.addPage();
      }
    };

    const drawSectionHeader = (title: string) => {
      ensureSpace(70);
      doc.moveDown(0.7);
      doc
        .font('Helvetica-Bold')
        .fontSize(13)
        .fillColor('#0F172A')
        .text(title);
      doc
        .moveTo(46, doc.y + 3)
        .lineTo(doc.page.width - 46, doc.y + 3)
        .strokeColor('#2563EB')
        .lineWidth(1.2)
        .stroke();
      doc.moveDown(0.5);
    };

    // Cover Banner
    doc.rect(0, 0, doc.page.width, 118).fill('#0B1221');
    doc
      .font('Helvetica-Bold')
      .fontSize(20)
      .fillColor('#FFFFFF')
      .text('DataSage AI — Executive Intelligence Report', 46, 32);
    doc
      .font('Helvetica')
      .fontSize(10.5)
      .fillColor('#CBD5E1')
      .text(`Dataset: ${data.datasetName} (${data.originalFilename})`, 46, 64)
      .text(`Prepared for: ${data.generatedBy}  |  Generated: ${new Date(data.generatedAt).toLocaleString()}`, 46, 82);

    doc.y = 136;

    // 1. Dataset Overview & Data Quality
    drawSectionHeader('1. Dataset Overview & Quality Assessment');
    const p = data.currentProfile;
    const orig = data.originalProfile;
    doc.font('Helvetica').fontSize(10).fillColor('#1E293B');
    doc.text(
      `Active Shape: ${p.rowCount.toLocaleString()} rows × ${p.colCount} columns (Original: ${orig.rowCount.toLocaleString()} rows × ${orig.colCount} columns)`
    );
    doc.text(
      `Column Types: ${p.numericalColumns.length} Numerical, ${p.categoricalColumns.length} Categorical, ${p.booleanColumns.length} Boolean, ${p.datetimeColumns.length} Datetime`
    );
    doc.text(
      `Data Quality Score: ${p.quality.score}/100 (Original Upload Score: ${orig.quality.score}/100)`
    );
    doc.text(
      `Missing Cells: ${p.totalMissingCells.toLocaleString()} (${p.missingPct}%)  |  Duplicates: ${p.duplicateCount.toLocaleString()}  |  Outliers: ${p.totalOutliers.toLocaleString()}`
    );

    doc.moveDown(0.4);
    for (const rule of p.quality.rules) {
      ensureSpace(24);
      doc
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .fillColor('#0F172A')
        .text(`• ${rule.label}: ${rule.achieved}/${rule.weight} pts`, { continued: true })
        .font('Helvetica')
        .fillColor('#475569')
        .text(` — ${rule.detail}`);
    }

    // 2. Cleaning Operations
    drawSectionHeader('2. Data Cleaning & Transformation Audit');
    if (data.cleaningLogs.length === 0) {
      doc
        .font('Helvetica')
        .fontSize(10)
        .fillColor('#475569')
        .text('No cleaning transformations applied yet; active dataset matches the original upload.');
    } else {
      for (const log of data.cleaningLogs) {
        ensureSpace(32);
        doc
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .fillColor('#1E293B')
          .text(
            `[${new Date(log.timestamp).toLocaleTimeString()}] ${log.actionType}${log.column ? ` (${log.column})` : ''}`
          );
        doc
          .font('Helvetica')
          .fontSize(9)
          .fillColor('#475569')
          .text(
            `${log.details} Rows: ${log.rowsBefore} → ${log.rowsAfter} | Quality: ${log.qualityBefore} → ${log.qualityAfter}`
          );
        doc.moveDown(0.25);
      }
    }

    // 3. Key Analytical Insights
    drawSectionHeader('3. Automated Exploratory Insights');
    for (const insight of data.eda.insights) {
      ensureSpace(28);
      doc.font('Helvetica').fontSize(9.8).fillColor('#1E293B').text(`• ${insight}`);
      doc.moveDown(0.2);
    }

    // 4. Descriptive Statistics Table
    if (data.eda.descriptiveStats.length > 0) {
      drawSectionHeader('4. Numerical Descriptive Statistics');
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A');
      const colWidths = [120, 50, 62, 62, 62, 62, 62];
      const headers = ['Column', 'Count', 'Mean', 'Median', 'Std Dev', 'Min', 'Max'];
      let x = 46;
      const startY = doc.y;
      headers.forEach((h, i) => {
        doc.text(h, x, startY, { width: colWidths[i], align: i === 0 ? 'left' : 'right' });
        x += colWidths[i];
      });
      doc.moveDown(0.4);
      doc.font('Helvetica').fontSize(8.5).fillColor('#334155');
      for (const stat of data.eda.descriptiveStats.slice(0, 18)) {
        ensureSpace(20);
        const rowY = doc.y;
        let rx = 46;
        const vals = [
          stat.column.slice(0, 20),
          String(stat.count),
          stat.mean !== null ? String(stat.mean) : '-',
          stat.median !== null ? String(stat.median) : '-',
          stat.std !== null ? String(stat.std) : '-',
          stat.min !== null ? String(stat.min) : '-',
          stat.max !== null ? String(stat.max) : '-',
        ];
        vals.forEach((v, i) => {
          doc.text(v, rx, rowY, { width: colWidths[i], align: i === 0 ? 'left' : 'right' });
          rx += colWidths[i];
        });
        doc.moveDown(0.35);
      }
    }

    // 5. Machine Learning & SHAP Explainability
    if (data.mlRun) {
      const ml = data.mlRun;
      drawSectionHeader('5. Machine Learning Evaluation & Model Comparison');
      doc
        .font('Helvetica')
        .fontSize(10)
        .fillColor('#1E293B')
        .text(`Problem Type: ${ml.problemType.toUpperCase()}  |  Target Column: ${ml.targetColumn}`)
        .text(`Recommended Model: ${ml.recommendedModel}`)
        .text(ml.recommendationReason);
      doc.moveDown(0.4);

      for (const m of ml.models) {
        ensureSpace(34);
        const metricSummary =
          ml.problemType === 'classification'
            ? `Test Accuracy: ${(m.testMetrics.accuracy * 100).toFixed(1)}% | F1: ${(m.testMetrics.f1 * 100).toFixed(1)}% | Precision: ${(m.testMetrics.precision * 100).toFixed(1)}% | Recall: ${(m.testMetrics.recall * 100).toFixed(1)}% | ROC-AUC: ${m.testMetrics.rocAuc}`
            : `Test R²: ${m.testMetrics.r2} | RMSE: ${m.testMetrics.rmse} | MAE: ${m.testMetrics.mae} | MSE: ${m.testMetrics.mse}`;
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A').text(m.modelName);
        doc.font('Helvetica').fontSize(9).fillColor('#334155').text(metricSummary);
        if (m.overfitWarning) {
          doc.font('Helvetica').fontSize(8.5).fillColor('#B45309').text(`Warning: ${m.overfitWarning}`);
        }
        doc.moveDown(0.25);
      }

      drawSectionHeader('6. Explainable AI — SHAP Global Feature Drivers');
      for (const item of ml.shapGlobal.slice(0, 10)) {
        ensureSpace(20);
        doc
          .font('Helvetica')
          .fontSize(9.5)
          .fillColor('#1E293B')
          .text(
            `• ${item.feature}: Mean |SHAP| = ${item.meanAbsShap} (${item.direction} average influence, signed mean ${item.meanSignedShap})`
          );
      }
    }

    doc.end();
  });
}

export async function generateExcelReport(data: ReportPayload): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DataSage AI';
  wb.created = new Date();

  const headerStyle = (row: ExcelJS.Row) => {
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  };

  // Sheet 1: Overview & Quality
  const s1 = wb.addWorksheet('Overview & Quality');
  s1.columns = [
    { header: 'Metric', key: 'metric', width: 34 },
    { header: 'Active Value', key: 'active', width: 28 },
    { header: 'Original Upload', key: 'original', width: 28 },
  ];
  headerStyle(s1.getRow(1));
  s1.addRows([
    { metric: 'Report Title', active: data.title, original: '' },
    { metric: 'Dataset Name', active: data.datasetName, original: data.originalFilename },
    { metric: 'Row Count', active: data.currentProfile.rowCount, original: data.originalProfile.rowCount },
    { metric: 'Column Count', active: data.currentProfile.colCount, original: data.originalProfile.colCount },
    { metric: 'Data Quality Score (/100)', active: data.currentProfile.quality.score, original: data.originalProfile.quality.score },
    { metric: 'Missing Cells (%)', active: `${data.currentProfile.totalMissingCells} (${data.currentProfile.missingPct}%)`, original: `${data.originalProfile.totalMissingCells} (${data.originalProfile.missingPct}%)` },
    { metric: 'Duplicate Rows', active: data.currentProfile.duplicateCount, original: data.originalProfile.duplicateCount },
    { metric: 'IQR Outliers', active: data.currentProfile.totalOutliers, original: data.originalProfile.totalOutliers },
  ]);
  s1.addRow({});
  const insightHeader = s1.addRow(['Calculated EDA Insights']);
  insightHeader.font = { bold: true };
  for (const ins of data.eda.insights) {
    s1.addRow([ins]);
  }

  // Sheet 2: Descriptive Statistics
  const s2 = wb.addWorksheet('Descriptive Statistics');
  s2.columns = [
    { header: 'Column', key: 'column', width: 24 },
    { header: 'Count', key: 'count', width: 12 },
    { header: 'Mean', key: 'mean', width: 14 },
    { header: 'Median', key: 'median', width: 14 },
    { header: 'Mode', key: 'mode', width: 14 },
    { header: 'Std Dev', key: 'std', width: 14 },
    { header: 'Min', key: 'min', width: 14 },
    { header: 'Q1', key: 'q1', width: 14 },
    { header: 'Q3', key: 'q3', width: 14 },
    { header: 'Max', key: 'max', width: 14 },
  ];
  headerStyle(s2.getRow(1));
  for (const st of data.eda.descriptiveStats) {
    s2.addRow(st);
  }

  // Sheet 3: Correlations
  if (data.eda.correlations.columns.length >= 2) {
    const s3 = wb.addWorksheet('Correlation Matrix');
    const cols = ['Feature', ...data.eda.correlations.columns];
    s3.addRow(cols);
    headerStyle(s3.getRow(1));
    data.eda.correlations.columns.forEach((col, i) => {
      s3.addRow([col, ...data.eda.correlations.matrix[i]]);
    });
  }

  // Sheet 4: Cleaning Log
  const s4 = wb.addWorksheet('Cleaning Operations');
  s4.columns = [
    { header: 'Timestamp', key: 'timestamp', width: 24 },
    { header: 'Action', key: 'actionType', width: 20 },
    { header: 'Column', key: 'column', width: 18 },
    { header: 'Details', key: 'details', width: 48 },
    { header: 'Rows Before', key: 'rowsBefore', width: 14 },
    { header: 'Rows After', key: 'rowsAfter', width: 14 },
    { header: 'Quality Before', key: 'qualityBefore', width: 14 },
    { header: 'Quality After', key: 'qualityAfter', width: 14 },
  ];
  headerStyle(s4.getRow(1));
  for (const log of data.cleaningLogs) {
    s4.addRow({ ...log, column: log.column ?? 'All' });
  }

  // Sheet 5: ML Comparison & SHAP
  if (data.mlRun) {
    const s5 = wb.addWorksheet('ML & SHAP Evaluation');
    s5.addRow([`Target: ${data.mlRun.targetColumn}`, `Problem: ${data.mlRun.problemType}`, `Recommended: ${data.mlRun.recommendedModel}`]);
    s5.addRow([data.mlRun.recommendationReason]);
    s5.addRow([]);
    const metricKeys =
      data.mlRun.problemType === 'classification'
        ? ['accuracy', 'precision', 'recall', 'f1', 'rocAuc']
        : ['r2', 'rmse', 'mae', 'mse'];
    const mlHead = s5.addRow(['Model', ...metricKeys.map((k) => `Test ${k}`), ...metricKeys.map((k) => `Train ${k}`)]);
    headerStyle(mlHead);
    for (const m of data.mlRun.models) {
      s5.addRow([
        m.modelName,
        ...metricKeys.map((k) => m.testMetrics[k] ?? ''),
        ...metricKeys.map((k) => m.trainMetrics[k] ?? ''),
      ]);
    }
    s5.addRow([]);
    const shapHead = s5.addRow(['SHAP Feature', 'Mean |SHAP|', 'Mean Signed SHAP', 'Direction']);
    headerStyle(shapHead);
    for (const sh of data.mlRun.shapGlobal) {
      s5.addRow([sh.feature, sh.meanAbsShap, sh.meanSignedShap, sh.direction]);
    }
  }

  // Sheet 6: Cleaned Data Preview (up to 500 rows)
  if (data.cleanedRowsSample.length > 0) {
    const s6 = wb.addWorksheet('Cleaned Data Sample');
    const keys = Object.keys(data.cleanedRowsSample[0]);
    s6.addRow(keys);
    headerStyle(s6.getRow(1));
    for (const row of data.cleanedRowsSample.slice(0, 500)) {
      s6.addRow(keys.map((k) => row[k] ?? null));
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

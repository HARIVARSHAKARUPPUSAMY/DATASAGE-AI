# DataSage AI — Universal Data Intelligence & Prediction Platform

DataSage AI is a full-stack data science, automated cleaning, exploratory analysis, interactive visualization, machine learning, explainable AI (SHAP), and automated reporting platform for structured CSV and Excel datasets.

## Features

- **Authentication & User Isolation**: Account registration, email/password login, password complexity validation, `scrypt` salted password hashing, Bearer session tokens, and per-user dataset isolation in SQLite.
- **Smart Dataset Upload**: Drag-and-drop `.csv` and `.xlsx` ingestion (up to 15 MB) with automatic column type detection (numerical, categorical, boolean, datetime), preview tables, and metadata inspection.
- **Automated Data Quality & Cleaning**: Detects missing cells, duplicate rows, IQR outliers, type mismatches, inconsistent category casing/whitespace, and high-cardinality columns. Computes a transparent 100-point quality score and maintains both the pristine original copy and the user-cleaned copy.
- **Exploratory Data Analysis (EDA)**: Computes dataset shape, descriptive statistics (mean, median, mode, standard deviation, quartiles, min/max), Pearson correlation matrices, categorical frequency distributions, group-by aggregations, and factual written insights.
- **Interactive Visualization Studio**: Powered by Plotly with 10 chart types (Histogram, Bar, Line, Pie/Donut, Box Plot, Scatter, Density Heatmap, Correlation Matrix, Count Plot, and Pair Plot / SPLOM), category filters, group comparisons, and PNG/SVG downloads.
- **Automated Machine Learning Lab**: Leak-free preprocessing pipeline fitted strictly on training folds (missing-value imputation, one-hot/ordinal encoding, standard scaling) with configurable train/test splits:
  - *Classification*: Logistic Regression, Decision Tree, Random Forest, XGBoost, LightGBM, Support Vector Machine (Accuracy, Precision, Recall, F1-score, Confusion Matrix, ROC-AUC).
  - *Regression*: Linear Regression, Decision Tree Regressor, Random Forest Regressor, Gradient Boosting Regressor, XGBoost Regressor (MAE, MSE, RMSE, R²).
  - Evaluates generalization gaps and flags potential overfitting.
- **Explainable AI (SHAP)**: Marginal Shapley attributions for global feature importance ranking and per-prediction positive/negative driver explanations.
- **AI Data Assistant**: Powered by Gemini (`gemini-4-hydrogen`) on the server and grounded strictly in verified dataset statistics, correlations, ML evaluations, and SHAP rankings.
- **Real-Time Prediction Studio & Reports**: Dynamic prediction forms generated from model features, probability/confidence reporting, local SHAP breakdowns, CSV prediction export, and downloadable multi-page PDF (`pdfkit`) & multi-sheet Excel (`exceljs`) reports.

## Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Plotly.js, Lucide Icons (`src/`)
- **Backend**: Express + TypeScript (`server.ts`, `server/`)
  - `server/db.ts` — SQLite persistence (`node:sqlite`)
  - `server/auth.ts` — `scrypt` hashing & Bearer session verification
  - `server/upload.ts` — CSV (`csv-parse`) & Excel (`exceljs`) ingestion
  - `server/profiler.ts` — Column profiling & 4-rule quality scoring
  - `server/cleaner.ts` — Non-destructive cleaning & audit logging
  - `server/eda.ts` — Descriptive stats, Pearson correlations, group-bys, insights
  - `server/viz.ts` — Plotly trace & layout builder
  - `server/ml.ts` — Leak-free pipelines, 11 ML models, train/test evaluation
  - `server/explainability.ts` — Global & local Shapley attributions
  - `server/assistant.ts` — Server-side `@google/genai` Data Assistant
  - `server/reports.ts` — PDF & Excel report generators
  - `server/samples.ts` — Multi-domain sample CSV datasets

## Setup & Run Instructions

1. Configure environment variables in `.env` (see `.env.example`):
   ```
   GEMINI_API_KEY="your_gemini_api_key"
   PORT=3000
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run in development mode:
   ```bash
   npm run dev
   ```
4. Build and run in production:
   ```bash
   npm run build
   npm start
   ```

## Sample Datasets Included

- **Student Academic Performance** (`student_performance.csv`) — Education classification & regression
- **E-Commerce Order Revenue** (`ecommerce_orders.csv`) — Retail revenue regression
- **Clinical 30-Day Readmission Risk** (`healthcare_readmission.csv`) — Healthcare risk classification
- **Workforce Attrition & Compensation** (`employee_attrition.csv`) — People analytics classification

import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Database, Download, Layers, Sparkles } from 'lucide-react';
import { api } from '../api';
import type { ProblemType } from '../types';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
}

interface SampleCard {
  slug: string;
  name: string;
  filename: string;
  domain: string;
  description: string;
  recommendedTarget: string;
  problemType: ProblemType;
  rowCount: number;
}

export function LandingPage({ onOpenAuth }: LandingPageProps) {
  const [samples, setSamples] = useState<SampleCard[]>([]);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactOrg, setContactOrg] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactStatus, setContactStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api
      .getSamples()
      .then((res) => setSamples(res.samples))
      .catch(() => {
        // Silent fallback if offline
      });
  }, []);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactStatus(null);
    setSubmitting(true);
    try {
      const res = await api.contact({
        name: contactName,
        email: contactEmail,
        organization: contactOrg,
        message: contactMessage,
      });
      setContactStatus({ type: 'ok', text: res.message });
      setContactName('');
      setContactEmail('');
      setContactOrg('');
      setContactMessage('');
    } catch (err) {
      setContactStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not submit inquiry.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Bar Contract: Brand wordmark — 5 nav links — 1 primary CTA */}
      <header className="sticky top-0 z-40 bg-[#0B1221]/95 backdrop-blur border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#home"
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect x="2" y="2" width="20" height="20" rx="5" fill="#2563EB" />
              <path
                d="M7 15.5L10.5 11.5L13.5 13.8L17.5 8.5"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="17.5" cy="8.5" r="1.5" fill="#A78BFA" />
            </svg>
            DataSage AI
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#home" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Home
            </a>
            <a href="#features" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#about" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              About
            </a>
            <a href="#contact" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Get Started
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <section id="home" className="bg-[#0B1221] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-violet-300 tracking-wide mb-4">
              Universal Data Intelligence &amp; Prediction Platform
            </p>
            <h1
              className="font-display font-bold tracking-tight text-white leading-[1.08] mb-6"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.75rem)', textWrap: 'balance' }}
            >
              Turn Raw Data Into Intelligent Decisions.
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-xl mb-8">
              Upload any structured CSV or Excel workbook—across education, retail, healthcare,
              people analytics, or finance—to run automated quality auditing, statistical EDA,
              interactive visualizations, leak-free machine learning, SHAP explanations, and
              board-ready PDF/Excel reporting.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Get Started
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#features"
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-slate-200 border border-slate-700 hover:border-slate-500 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Explore Features
              </a>
            </div>
            <div className="mt-8 pt-6 border-t border-slate-800/80 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
              <span>CSV &amp; XLSX Ingestion</span>
              <span aria-hidden="true">·</span>
              <span>Non-Destructive Cleaning</span>
              <span aria-hidden="true">·</span>
              <span>11 ML Algorithms</span>
              <span aria-hidden="true">·</span>
              <span>SHAP Attribution</span>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="w-full rounded-xl overflow-hidden border border-slate-800 bg-[#111A2E] relative min-h-[320px]">
              <img
                src="/src/assets/images/hero_datasage_workspace_1796386829826.jpg"
                alt="DataSage AI analytical pipeline and predictive regression geometry"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B1221]/80 via-transparent to-transparent pointer-events-none" />
              <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between text-xs text-slate-200">
                <span>Leak-Free Preprocessing &amp; Predictive Modeling</span>
                <span className="font-mono tabular-nums text-blue-300">Train / Holdout Split</span>
              </div>
            </div>
          </div>
        </div>

        {/* Quantitative Platform Specifications Strip */}
        <div className="border-t border-slate-800/80 bg-[#0F172A]">
          <div className="max-w-7xl mx-auto px-6 py-6 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white">11</div>
              <div className="text-xs text-slate-400 mt-1">Classification &amp; Regression Algorithms</div>
            </div>
            <div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white">10</div>
              <div className="text-xs text-slate-400 mt-1">Interactive Chart &amp; Matrix Types</div>
            </div>
            <div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white">100 pt</div>
              <div className="text-xs text-slate-400 mt-1">Transparent Data Quality Scoring</div>
            </div>
            <div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white">PDF / XLSX</div>
              <div className="text-xs text-slate-400 mt-1">Automated Multi-Section Reports</div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Overview Section */}
      <section id="features" className="py-20 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-14">
            <p className="text-xs font-semibold text-blue-600 tracking-wide mb-2">Platform Capabilities</p>
            <h2
              className="text-3xl font-bold tracking-tight text-slate-900 mb-3"
              style={{ textWrap: 'balance' }}
            >
              End-to-end analytical workflows built for real tabular datasets
            </h2>
            <p className="text-base text-slate-600">
              Every module computes directly against your uploaded records—preserving original files
              while giving analysts full control over cleaning, modeling, and reporting.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-5 rounded-xl overflow-hidden border border-slate-200 bg-slate-900 flex flex-col">
              <div className="aspect-[4/3] w-full overflow-hidden">
                <img
                  src="/src/assets/images/feature_ml_pipeline_1796386831171.jpg"
                  alt="Isometric illustration of automated tabular cleaning and decision tree modeling"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 bg-[#0F172A] text-white flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-lg font-semibold mb-2">
                    Leak-Free Automated Machine Learning
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Imputers, scalers, and categorical encoders fit strictly on training partitions
                    before scoring held-out test records. Generalization warnings highlight
                    overfitting whenever training scores diverge from test performance.
                  </p>
                </div>
                <div className="mt-5 pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                  <span>Logistic · Trees · RF · XGBoost · LightGBM · SVM</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
              {[
                {
                  num: '01. Smart Dataset Ingestion',
                  desc: 'Drag-and-drop CSV and Excel files up to 15 MB with automatic numerical, categorical, boolean, and datetime schema detection.',
                },
                {
                  num: '02. Non-Destructive Cleaning',
                  desc: 'Audits missing cells, exact duplicates, IQR outliers, type mismatches, and casing variants with side-by-side before/after comparison.',
                },
                {
                  num: '03. Statistical EDA Engine',
                  desc: 'Generates descriptive metrics (mean, median, mode, std, quartiles), Pearson correlation matrices, and category group-bys automatically.',
                },
                {
                  num: '04. Interactive Plotly Studio',
                  desc: 'Build histograms, box plots, scatter plots, correlation heatmaps, count plots, and pair plots with category filtering and PNG/SVG export.',
                },
                {
                  num: '05. SHAP Explainable AI',
                  desc: 'Quantifies global feature importance and decomposes individual predictions into positive and negative Shapley contributions.',
                },
                {
                  num: '06. Grounded AI Data Assistant',
                  desc: 'Ask natural-language questions answered strictly from computed statistics, correlations, and model results—never fabricated numbers.',
                },
              ].map((item) => (
                <div
                  key={item.num}
                  className="p-6 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white transition-colors"
                >
                  <h3 className="text-base font-semibold text-slate-900 mb-2">{item.num}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-20 bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-semibold text-violet-700 tracking-wide mb-2">Workflow Architecture</p>
            <h2 className="text-3xl font-bold tracking-tight text-slate-900 mb-3">
              From raw spreadsheet to explainable predictions in four steps
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {[
              {
                step: 'Step 01',
                title: 'Upload & Profile',
                body: 'Ingest CSV or Excel files securely. DataSage inspects schema types, missingness, duplicates, and outliers.',
              },
              {
                step: 'Step 02',
                title: 'Clean & Explore',
                body: 'Apply selective or automated cleaning on a working copy while computing EDA statistics and interactive charts.',
              },
              {
                step: 'Step 03',
                title: 'Train & Explain',
                body: 'Select your target variable, compare up to 6 models on held-out test splits, and inspect SHAP drivers.',
              },
              {
                step: 'Step 04',
                title: 'Predict & Export',
                body: 'Run real-time predictions with local explanations and export complete PDF or Excel intelligence reports.',
              },
            ].map((s) => (
              <div key={s.step} className="bg-white p-6 rounded-xl border border-slate-200">
                <div className="text-xs font-mono font-semibold text-blue-600 mb-2">{s.step}</div>
                <h3 className="text-base font-semibold text-slate-900 mb-2">{s.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{s.body}</p>
              </div>
            ))}
          </div>

          {/* Sample Datasets Ready for Testing */}
          {samples.length > 0 && (
            <div className="mt-14 pt-12 border-t border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
                <div>
                  <h3 className="text-xl font-bold text-slate-900">
                    Multi-domain test datasets included
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Download any sample CSV to inspect locally or load it directly once signed in.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Open in workspace <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {samples.map((s) => (
                  <div
                    key={s.slug}
                    className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between"
                  >
                    <div>
                      <div className="text-xs text-slate-500 mb-1.5">
                        {s.domain} <span aria-hidden="true">·</span> {s.rowCount} rows
                      </div>
                      <h4 className="text-sm font-semibold text-slate-900 mb-1.5">{s.name}</h4>
                      <p className="text-xs text-slate-600 leading-relaxed mb-4">{s.description}</p>
                    </div>
                    <a
                      href={`/api/samples/${encodeURIComponent(s.slug)}/download`}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download CSV
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* About & Technology Overview */}
      <section id="about" className="py-20 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-6 rounded-xl overflow-hidden border border-slate-200">
            <img
              src="/src/assets/images/about_research_lab_1796386831490.jpg"
              alt="Data science engineering workspace with analytical dashboards"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover min-h-[320px]"
            />
          </div>
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold text-blue-600 tracking-wide mb-2">
              Technology &amp; Reliability
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-slate-900 mb-4">
              Built for transparent, reproducible quantitative analysis
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              DataSage AI separates data ingestion, profiling, non-destructive transformation,
              exploratory statistics, model training, and reporting into isolated server modules
              backed by per-user SQLite persistence. Uploaded spreadsheets are parsed safely in memory
              and never executed as code.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-1">
                  <Layers className="w-4 h-4 text-blue-600" />
                  Frontend Stack
                </div>
                <p className="text-xs text-slate-600">
                  React, TypeScript, Tailwind CSS, Plotly.js
                </p>
              </div>
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-1">
                  <Database className="w-4 h-4 text-violet-700" />
                  Backend &amp; Export
                </div>
                <p className="text-xs text-slate-600">
                  Node.js, Express, SQLite, PDFKit, ExcelJS
                </p>
              </div>
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-1">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  Intelligence
                </div>
                <p className="text-xs text-slate-600">
                  Statistical ML, Shapley XAI, Gemini Assistant
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="py-20 bg-slate-50">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold text-blue-600 tracking-wide mb-2">Contact</p>
            <h2 className="text-3xl font-bold tracking-tight text-slate-900 mb-3">
              Questions about enterprise deployment or custom models?
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              Send an inquiry to our engineering team or create a free workspace account to test
              DataSage AI immediately with your own CSV and Excel files.
            </p>
            <div className="space-y-3 text-sm text-slate-700">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Isolated user workspaces and session security</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Full PDF and multi-sheet Excel audit exports</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Works across finance, education, healthcare, and retail</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <form
              onSubmit={handleContactSubmit}
              className="bg-white p-6 sm:p-8 rounded-xl border border-slate-200 space-y-4"
            >
              {contactStatus && (
                <div
                  className={`px-4 py-3 text-xs font-medium rounded-lg border ${
                    contactStatus.type === 'ok'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  {contactStatus.text}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="c-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Name
                  </label>
                  <input
                    id="c-name"
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Jordan Lee"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="c-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Email
                  </label>
                  <input
                    id="c-email"
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="jordan@organization.org"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="c-org" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Organization (Optional)
                </label>
                <input
                  id="c-org"
                  type="text"
                  value={contactOrg}
                  onChange={(e) => setContactOrg(e.target.value)}
                  placeholder="Northstar Analytics"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="c-msg" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Message
                </label>
                <textarea
                  id="c-msg"
                  rows={4}
                  required
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Tell us about your datasets and predictive analytics goals..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-[#0B1221] hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {submitting ? 'Sending...' : 'Send Inquiry'}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0B1221] text-slate-400 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div className="text-base font-bold text-white font-display">DataSage AI</div>
            <p className="text-xs text-slate-400 mt-1">
              Universal Data Intelligence &amp; Prediction Platform
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              Documentation
            </a>
            <a href="#about" className="hover:text-white transition-colors">
              Architecture
            </a>
            <a href="#contact" className="hover:text-white transition-colors">
              Contact
            </a>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="text-blue-400 hover:text-blue-300 font-medium cursor-pointer"
            >
              Sign In
            </button>
          </div>
          <div className="text-xs text-slate-500">
            &copy; {new Date().getFullYear()} DataSage AI
          </div>
        </div>
      </footer>
    </div>
  );
}

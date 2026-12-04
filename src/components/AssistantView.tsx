import { useEffect, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { api } from '../api';
import type { DatasetDetail } from '../types';

interface AssistantViewProps {
  dataset: DatasetDetail | null;
  onGoUpload: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

const SUGGESTED_QUESTIONS = [
  'What are the most important findings in this dataset?',
  'Are there missing values, duplicates, or outliers I should address?',
  'Which categories show the highest averages across key numeric metrics?',
  'Which features influence the prediction target most strongly?',
];

export function AssistantView({ dataset, onGoUpload }: AssistantViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dataset) return;
    setError(null);
    api
      .getAssistantMessages(dataset.id)
      .then((res) => setMessages(res.messages))
      .catch(() => setMessages([]));
  }, [dataset?.id]);

  if (!dataset) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h2 className="text-lg font-bold text-slate-900 mb-2">No dataset selected</h2>
        <p className="text-sm text-slate-600 mb-5">
          Upload or select a dataset to ask questions grounded in calculated statistics and ML
          results.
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

  const sendQuestion = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);
    setSending(true);
    setQuestion('');
    try {
      const res = await api.askAssistant(dataset.id, trimmed);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant request failed.');
      setQuestion(trimmed);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">AI Data Assistant</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Answers are strictly grounded in calculated statistics, correlations, group-bys, and
          SHAP metrics for <span className="font-medium text-slate-900">{dataset.name}</span>.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col min-h-[540px]">
        {/* Prompt Suggestions */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={sending}
              onClick={() => sendQuestion(q)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-blue-50 hover:text-blue-700 border border-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Messages */}
        <div className="flex-1 p-6 space-y-4 overflow-y-auto max-h-[480px]">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <MessageSquare className="w-8 h-8 text-blue-600 mb-3" />
              <div className="text-sm font-semibold text-slate-900">
                Ask a verified analytical question
              </div>
              <p className="text-xs text-slate-500 max-w-md mt-1">
                DataSage reads your active dataset profile, descriptive statistics, correlation
                matrix, and trained ML/SHAP outputs without fabricating uncomputed numbers.
              </p>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-2xl px-4 py-3 rounded-xl text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#0B1221] text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))
          )}
          {sending && (
            <div className="text-xs text-slate-500 italic">
              Analyzing verified dataset context...
            </div>
          )}
        </div>

        {error && (
          <div className="mx-6 mb-3 px-4 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(question);
          }}
          className="p-4 border-t border-slate-200 flex items-center gap-3 bg-white"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about averages, correlations, missing data, or SHAP drivers..."
            className="flex-1 px-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={sending || !question.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            Ask
          </button>
        </form>
      </div>
    </div>
  );
}

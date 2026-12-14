import React, { useState } from 'react';
import { Bot, Loader2, Send, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Banner } from '../components/UI';

const SAMPLE_PROMPTS = [
  'What were my total expenses this month?',
  'Which invoices are overdue?',
  'Which suppliers received the highest payments?',
  'What were my top five expense categories?',
  'Which transactions are unmatched?',
  'How much money do customers owe us?',
  'What payments are due next week?',
  'Compare this month with the previous month.',
];

export default function AssistantPage() {
  const { activeBusiness } = useAuth();
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        'Hello! I am FinPilot Assistant. Ask me anything about your invoices, expenses, overdue receivables, supplier spending, or unmatched bank transactions. All answers are strictly scoped to your current business workspace.',
      ai_powered: true,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendQuestion = async (text) => {
    const q = (text || input).trim();
    if (!q || loading) return;

    const nextHistory = [...messages, { role: 'user', content: q }];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await api.post('/assistant/chat', {
        question: q,
        history: nextHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.answer,
          ai_powered: res.ai_powered,
          configuration_required: res.configuration_required,
          disclaimer: res.disclaimer,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Error: ${err.message}`,
          ai_powered: false,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 h-[calc(100vh-140px)] flex flex-col">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">FinPilot AI Assistant</h1>
          <p className="text-sm text-slate-500">
            Grounded in {activeBusiness?.name} database records • Predefined validated queries only
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          <ShieldCheck className="h-4 w-4" /> Tenant-Isolated • Read-Only
        </div>
      </div>

      <Banner type="info">
        FinPilot Assistant cannot execute unrestricted SQL, approve payments, or transfer funds. Verified database figures are distinguished from estimates.
      </Banner>

      {/* Suggested Prompts */}
      <div className="flex flex-wrap gap-2">
        {SAMPLE_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            onClick={() => sendQuestion(prompt)}
            className="px-3 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:border-brand-500 hover:text-brand-700 transition-colors"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Chat Window */}
      <div className="flex-1 bg-white rounded-2xl border border-slate-200 shadow-card flex flex-col overflow-hidden min-h-[360px]">
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m, idx) => (
            <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-2xl rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-brand-600 text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                {m.role === 'assistant' && (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-700 mb-1">
                    <Bot className="h-3.5 w-3.5" />
                    FinPilot Assistant
                    {m.configuration_required && (
                      <span className="ml-2 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">
                        OpenAI API Key Required
                      </span>
                    )}
                  </div>
                )}
                <div className="leading-relaxed">{m.content}</div>
                {m.disclaimer && (
                  <p className="mt-2 pt-2 border-t border-slate-200/80 text-[11px] text-slate-500">
                    {m.disclaimer}
                  </p>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
              Querying verified workspace records...
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion();
          }}
          className="p-3 border-t border-slate-200 bg-slate-50 flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about overdue invoices, GST, cash position, or top expenses..."
            className="flex-1 px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-50 inline-flex items-center gap-2"
          >
            <Send className="h-4 w-4" /> Ask
          </button>
        </form>
      </div>
    </div>
  );
}

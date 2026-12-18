import { useState } from 'react';
import { Code2, Play, Sparkles, Terminal } from 'lucide-react';
import { aiService } from '../services/jarvisApi';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';
import MarkdownRenderer from '../components/MarkdownRenderer';

const MODES = [
  { value: 'explain', label: 'Explain Code' },
  { value: 'generate', label: 'Generate Code' },
  { value: 'debug', label: 'Debug Code' },
  { value: 'review', label: 'Review Code' },
  { value: 'improve', label: 'Suggest Improvements' },
  { value: 'structure', label: 'Project Structure' },
  { value: 'explain_error', label: 'Explain Error' },
];

const LANGUAGES = [
  'javascript',
  'typescript',
  'python',
  'react',
  'nodejs',
  'sql',
  'html',
  'css',
  'java',
  'cpp',
  'go',
  'rust',
];

export default function CodingPage() {
  const { showToast } = useToast();

  const [mode, setMode] = useState('explain');
  const [language, setLanguage] = useState('javascript');
  const [prompt, setPrompt] = useState('');
  const [code, setCode] = useState('');
  const [output, setOutput] = useState('');
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleRun = async (e) => {
    e.preventDefault();
    if (!code.trim() && !prompt.trim()) {
      showToast('Enter code, an error, or a prompt first.', 'error');
      return;
    }

    setLoading(true);
    try {
      const res = await aiService.codeAssist({ mode, language, code, prompt });
      setOutput(res.result);
      setMeta({ model: res.model, tokens: res.tokens });
    } catch (err) {
      showToast(getErrorMessage(err, 'Coding assistant request failed.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
          <Code2 className="w-6 h-6 text-[#7C3AED]" />
          JARVIS Coding Studio
        </h1>
        <p className="text-sm text-[#94A3B8]">
          Explain, generate, debug, review, or architect code across multiple programming languages.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Editor Input Pane */}
        <form onSubmit={handleRun} className="jarvis-glass rounded-2xl p-5 space-y-4 flex flex-col">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">Action Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value)}
                className="jarvis-input"
              >
                {MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">Language / Stack</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="jarvis-input"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">
              Instructions / Requirements
            </label>
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Optimize time complexity or explain why this throws TypeError..."
              className="jarvis-input"
            />
          </div>

          <div className="flex-1 flex flex-col">
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-[#94A3B8] flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#00D9FF]" />
                Code / Stack Trace Editor
              </label>
              <span className="text-[11px] font-mono text-[#94A3B8]">{code.length} chars</span>
            </div>
            <textarea
              rows={13}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              placeholder="// Paste your code or error trace here..."
              className="w-full flex-1 rounded-xl bg-[#070B14] border border-[#00D9FF]/25 p-4 font-mono text-xs sm:text-sm text-[#F8FAFC] placeholder-[#94A3B8]/50 outline-none focus:border-[#00D9FF]"
            />
          </div>

          <button type="submit" disabled={loading} className="jarvis-btn-primary w-full py-3">
            <Play className="w-4 h-4" />
            {loading ? 'Analyzing with JARVIS...' : 'Execute Coding Analysis'}
          </button>
        </form>

        {/* Output Pane */}
        <section className="jarvis-glass rounded-2xl p-5 flex flex-col min-h-[420px]">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#00D9FF]/15">
            <h2 className="font-display font-semibold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#00D9FF]" />
              Analysis Output
            </h2>
            {meta && (
              <span className="text-[11px] font-mono text-[#94A3B8]">
                {meta.model} • {meta.tokens} tokens
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="h-full flex items-center justify-center text-sm font-mono text-[#00D9FF]">
                RUNNING CODE DIAGNOSTICS...
              </div>
            ) : output ? (
              <MarkdownRenderer content={output} />
            ) : (
              <div className="h-full flex items-center justify-center text-center text-sm text-[#94A3B8] px-6">
                Select a mode, paste code or describe what to build, and run analysis to see syntax-highlighted results here.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

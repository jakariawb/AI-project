import { useState } from 'react';
import { Globe, Search, ExternalLink, AlertCircle, Sparkles } from 'lucide-react';
import { aiService } from '../services/jarvisApi';
import { getErrorMessage } from '../services/api';
import MarkdownRenderer from '../components/MarkdownRenderer';

export default function SearchPage() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await aiService.webSearch({ query: query.trim(), summarize: true });
      setData(res);
    } catch (err) {
      setError(getErrorMessage(err, 'Web search failed.'));
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
          <Globe className="w-6 h-6 text-[#00D9FF]" />
          Live Web Search
        </h1>
        <p className="text-sm text-[#94A3B8]">
          Search current web sources via the backend search provider with real cited references.
        </p>
      </div>

      <form onSubmit={handleSearch} className="jarvis-glass rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search real-time news, docs, or current facts..."
            className="jarvis-input pl-10"
          />
        </div>
        <button type="submit" disabled={loading || !query.trim()} className="jarvis-btn-primary shrink-0">
          <Search className="w-4 h-4" />
          {loading ? 'Searching...' : 'Search Web'}
        </button>
      </form>

      {error && (
        <div className="jarvis-glass rounded-2xl p-4 border-amber-500/40 flex items-start gap-3 text-sm text-amber-200">
          <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">{error}</p>
            <p className="text-xs text-amber-200/75 mt-1">
              Configure <code className="text-[#00D9FF]">TAVILY_API_KEY</code> or{' '}
              <code className="text-[#00D9FF]">SERPER_API_KEY</code> in{' '}
              <code className="text-[#00D9FF]">backend/.env</code> to enable live search.
            </p>
          </div>
        </div>
      )}

      {data && (
        <div className="space-y-6">
          {data.summary && (
            <section className="jarvis-glass rounded-2xl p-5 space-y-2">
              <h2 className="font-display font-semibold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#00D9FF]" />
                Synthesized Answer ({data.provider})
              </h2>
              <MarkdownRenderer content={data.summary} />
            </section>
          )}

          <section className="space-y-3">
            <h2 className="font-display font-semibold text-white">
              Source References ({data.results?.length || 0})
            </h2>
            {data.results?.map((item, idx) => (
              <a
                key={idx}
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="block jarvis-glass jarvis-glass-hover rounded-2xl p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-medium text-[#00D9FF] text-sm">{item.title}</h3>
                  <ExternalLink className="w-4 h-4 text-[#94A3B8] shrink-0" />
                </div>
                <p className="text-xs text-[#94A3B8] truncate">{item.url}</p>
                <p className="text-sm text-[#F8FAFC]/90 leading-relaxed">{item.snippet}</p>
              </a>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}

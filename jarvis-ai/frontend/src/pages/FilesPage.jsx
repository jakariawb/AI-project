import { useState, useEffect, useCallback } from 'react';
import { FileText, Upload, Sparkles, Send, Trash2, Lock } from 'lucide-react';
import { fileService } from '../services/jarvisApi';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';
import MarkdownRenderer from '../components/MarkdownRenderer';

export default function FilesPage() {
  const { showToast } = useToast();

  const [files, setFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState([]);

  const loadFiles = useCallback(async () => {
    try {
      const res = await fileService.list();
      setFiles(res.files || []);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load files.'), 'error');
    }
  }, [showToast]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await fileService.upload(file);
      showToast(`Uploaded and extracted "${res.file.originalName}".`, 'success');
      await loadFiles();
      const detail = await fileService.getById(res.file._id);
      setSelectedFile(detail.file);
      setQaHistory([]);
    } catch (err) {
      showToast(getErrorMessage(err, 'File upload failed.'), 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const selectFile = async (id) => {
    try {
      const res = await fileService.getById(id);
      setSelectedFile(res.file);
      setQaHistory([]);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not open file.'), 'error');
    }
  };

  const handleSummarize = async () => {
    if (!selectedFile) return;
    setSummarizing(true);
    try {
      const res = await fileService.summarize(selectedFile._id);
      setSelectedFile((prev) => ({ ...prev, summary: res.summary }));
      showToast('Document summarized.', 'success');
      loadFiles();
    } catch (err) {
      showToast(getErrorMessage(err, 'Summarization failed.'), 'error');
    } finally {
      setSummarizing(false);
    }
  };

  const handleAsk = async (e) => {
    e.preventDefault();
    if (!selectedFile || !question.trim()) return;
    const q = question.trim();
    setQuestion('');
    setAsking(true);
    try {
      const res = await fileService.ask(selectedFile._id, q);
      setQaHistory((prev) => [...prev, { q, a: res.answer }]);
    } catch (err) {
      showToast(getErrorMessage(err, 'Document Q&A failed.'), 'error');
    } finally {
      setAsking(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await fileService.remove(id);
      if (selectedFile?._id === id) {
        setSelectedFile(null);
        setQaHistory([]);
      }
      showToast('File removed securely.', 'info');
      loadFiles();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete file.'), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
            <FileText className="w-6 h-6 text-[#00D9FF]" />
            File & Document Assistant
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Upload PDF, TXT, Markdown, CSV, JSON, or code files (max 10MB). Files remain private to your account.
          </p>
        </div>

        <label className="jarvis-btn-primary cursor-pointer self-start">
          <Upload className="w-4 h-4" />
          {uploading ? 'Extracting...' : 'Upload Document'}
          <input
            type="file"
            onChange={handleUpload}
            disabled={uploading}
            accept=".pdf,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.html,.css,.yaml,.yml,.xml,.log"
            className="hidden"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* File List */}
        <aside className="lg:col-span-4 jarvis-glass rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span className="font-mono uppercase">Your Private Vault</span>
            <span className="inline-flex items-center gap-1 text-[#22C55E]">
              <Lock className="w-3 h-3" /> Private
            </span>
          </div>

          {files.length === 0 ? (
            <p className="text-sm text-[#94A3B8] py-8 text-center">
              No documents uploaded yet.
            </p>
          ) : (
            <div className="space-y-2 max-h-[540px] overflow-y-auto">
              {files.map((f) => (
                <div
                  key={f._id}
                  onClick={() => selectFile(f._id)}
                  className={`rounded-xl p-3 border cursor-pointer transition flex items-start justify-between gap-2 ${
                    selectedFile?._id === f._id
                      ? 'bg-[#00D9FF]/15 border-[#00D9FF]/45'
                      : 'bg-[#0D1424]/70 border-white/10 hover:border-[#00D9FF]/30'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{f.originalName}</p>
                    <p className="text-[11px] text-[#94A3B8] mt-0.5">
                      {(f.size / 1024).toFixed(1)} KB • {f.characterCount.toLocaleString()} chars
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(f._id);
                    }}
                    aria-label="Delete file"
                    className="p-1 text-[#94A3B8] hover:text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Inspector & Q&A */}
        <section className="lg:col-span-8 jarvis-glass rounded-2xl p-5 space-y-5">
          {!selectedFile ? (
            <div className="h-80 flex items-center justify-center text-sm text-[#94A3B8] text-center">
              Select an uploaded file or upload a new document to extract text, summarize, and ask questions.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#00D9FF]/15">
                <div>
                  <h2 className="font-display font-semibold text-white">
                    {selectedFile.originalName}
                  </h2>
                  <p className="text-xs text-[#94A3B8]">
                    Extracted {selectedFile.extractedText?.length?.toLocaleString() || 0} characters
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSummarize}
                  disabled={summarizing}
                  className="jarvis-btn-primary text-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {summarizing ? 'Summarizing...' : 'Summarize Document'}
                </button>
              </div>

              {selectedFile.summary && (
                <div className="rounded-xl bg-[#0D1424]/80 border border-[#00D9FF]/25 p-4">
                  <p className="text-xs font-mono uppercase text-[#00D9FF] mb-2">AI Summary</p>
                  <MarkdownRenderer content={selectedFile.summary} />
                </div>
              )}

              <div>
                <p className="text-xs font-mono uppercase text-[#94A3B8] mb-2">Extracted Text Preview</p>
                <pre className="rounded-xl bg-[#070B14] border border-white/10 p-3.5 text-xs font-mono text-[#94A3B8] max-h-48 overflow-y-auto whitespace-pre-wrap">
                  {selectedFile.extractedText || 'No readable text found.'}
                </pre>
              </div>

              {/* Document Q&A */}
              <div className="space-y-3 pt-2 border-t border-white/10">
                <p className="text-xs font-mono uppercase text-[#00D9FF]">Ask Questions About This File</p>

                {qaHistory.map((item, idx) => (
                  <div key={idx} className="space-y-2">
                    <div className="rounded-xl bg-[#00D9FF]/10 border border-[#00D9FF]/25 px-3.5 py-2 text-sm text-white">
                      <strong>Q:</strong> {item.q}
                    </div>
                    <div className="rounded-xl bg-[#0D1424]/85 border border-white/10 px-4 py-3">
                      <MarkdownRenderer content={item.a} />
                    </div>
                  </div>
                ))}

                <form onSubmit={handleAsk} className="flex gap-2">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask anything about the document content..."
                    className="jarvis-input"
                  />
                  <button
                    type="submit"
                    disabled={asking || !question.trim()}
                    className="jarvis-btn-primary shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    {asking ? 'Asking...' : 'Ask'}
                  </button>
                </form>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

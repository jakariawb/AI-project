import { useState, useEffect, useCallback, useRef } from 'react';
import { Brain, Plus, Search, Pencil, Trash2, ShieldCheck, X, Check } from 'lucide-react';
import { memoryService } from '../services/jarvisApi';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';
import ConfirmModal from '../components/ConfirmModal';

const MEMORY_TYPES = [
  { value: 'identity', label: 'Identity' },
  { value: 'preference', label: 'Preference' },
  { value: 'goal', label: 'Learning Goal' },
  { value: 'project', label: 'Project' },
  { value: 'interest', label: 'Interest' },
  { value: 'instruction', label: 'Instruction' },
  { value: 'general', label: 'General' },
];

export default function MemoryPage() {
  const { showToast } = useToast();

  const [memories, setMemories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const [newType, setNewType] = useState('preference');
  const [newContent, setNewContent] = useState('');
  const [newTags, setNewTags] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const [editingId, setEditingId] = useState(null);
  const [editContent, setEditContent] = useState('');
  const [editType, setEditType] = useState('general');
  const [editTags, setEditTags] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const fetchMemories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await memoryService.list({
        q: searchQuery || undefined,
        type: typeFilter || undefined,
      });
      setMemories(res.memories || []);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load memories.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, typeFilter, showToast]);

  useEffect(() => {
    fetchMemories();
  }, [fetchMemories]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newContent.trim() || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await memoryService.create({
        memoryType: newType,
        content: newContent.trim(),
        tags: newTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setNewContent('');
      setNewTags('');
      showToast('Memory saved to JARVIS core.', 'success');
      fetchMemories();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not save memory.'), 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleUpdate = async (id) => {
    if (!editContent.trim()) return;
    try {
      await memoryService.update(id, {
        memoryType: editType,
        content: editContent.trim(),
        tags: editTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setEditingId(null);
      showToast('Memory updated.', 'success');
      fetchMemories();
    } catch (err) {
      showToast(getErrorMessage(err, 'Update failed.'), 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await memoryService.remove(deleteTarget._id);
      setDeleteTarget(null);
      showToast('Memory deleted.', 'success');
      fetchMemories();
    } catch (err) {
      showToast(getErrorMessage(err, 'Delete failed.'), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
            <Brain className="w-6 h-6 text-[#00D9FF]" />
            Personal AI Memory
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Manage user-approved facts, goals, projects, and preferences JARVIS uses during conversations.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/10 px-3 py-2 text-xs text-green-200">
          <ShieldCheck className="w-4 h-4 text-[#22C55E] shrink-0" />
          Explicit Memory Only — chats are never auto-saved here
        </div>
      </div>

      {/* Add Memory Form */}
      <form onSubmit={handleCreate} className="jarvis-glass rounded-2xl p-5 space-y-4">
        <h2 className="font-display font-semibold text-white text-sm uppercase tracking-wider">
          Add Approved Memory
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value)}
            className="jarvis-input"
            aria-label="Memory category"
          >
            {MEMORY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={newTags}
            onChange={(e) => setNewTags(e.target.value)}
            placeholder="Tags (comma-separated, e.g. react, backend)"
            className="jarvis-input sm:col-span-3"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            required
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="e.g. I prefer TypeScript and clean functional React components with Tailwind CSS."
            className="jarvis-input flex-1"
          />
          <button type="submit" disabled={saving || !newContent.trim()} className="jarvis-btn-primary shrink-0">
            <Plus className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Memory'}
          </button>
        </div>
      </form>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search saved memories or tags..."
            className="jarvis-input pl-10"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="jarvis-input sm:w-52"
          aria-label="Filter by memory type"
        >
          <option value="">All Categories</option>
          {MEMORY_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {/* Memory Cards */}
      {loading ? (
        <p className="text-sm text-[#94A3B8]">Loading memories...</p>
      ) : memories.length === 0 ? (
        <div className="jarvis-glass rounded-2xl p-10 text-center text-sm text-[#94A3B8]">
          No memories found. Add your preferences, projects, or instructions above so JARVIS can personalize responses.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {memories.map((mem) => (
            <div key={mem._id} className="jarvis-glass rounded-2xl p-5 flex flex-col justify-between gap-3">
              {editingId === mem._id ? (
                <div className="space-y-3">
                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value)}
                    className="jarvis-input text-xs"
                  >
                    {MEMORY_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={3}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="jarvis-input text-sm"
                  />
                  <input
                    type="text"
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    placeholder="Tags (comma-separated)"
                    className="jarvis-input text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="jarvis-btn-secondary py-1.5 px-3 text-xs"
                    >
                      <X className="w-3.5 h-3.5" /> Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdate(mem._id)}
                      className="jarvis-btn-primary py-1.5 px-3 text-xs"
                    >
                      <Check className="w-3.5 h-3.5" /> Save
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="rounded-full bg-[#00D9FF]/15 border border-[#00D9FF]/30 px-2.5 py-0.5 text-[11px] font-mono uppercase text-[#00D9FF]">
                        {mem.memoryType}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(mem._id);
                            setEditType(mem.memoryType);
                            setEditContent(mem.content);
                            setEditTags((mem.tags || []).join(', '));
                          }}
                          aria-label="Edit memory"
                          className="p-1.5 text-[#94A3B8] hover:text-[#00D9FF]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(mem)}
                          aria-label="Delete memory"
                          className="p-1.5 text-[#94A3B8] hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-[#F8FAFC] leading-relaxed">{mem.content}</p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                    <div className="flex flex-wrap gap-1.5">
                      {(mem.tags || []).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-[#0D1424] px-2 py-0.5 text-[11px] font-mono text-[#94A3B8]"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                    <span className="text-[11px] text-[#94A3B8]">
                      {new Date(mem.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Memory"
        message="Remove this memory from JARVIS? It will no longer be included in AI context."
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

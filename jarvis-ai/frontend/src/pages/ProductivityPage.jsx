import { useState, useEffect, useCallback, useRef } from 'react';
import {
  CheckSquare,
  StickyNote,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  Clock,
  Search,
  Pin,
  Calendar,
} from 'lucide-react';
import { taskService, noteService } from '../services/jarvisApi';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';

const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

export default function ProductivityPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState('tasks');

  // Tasks state
  const [tasks, setTasks] = useState([]);
  const [summary, setSummary] = useState({ total: 0, pending: 0, inProgress: 0, completed: 0, urgent: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState('medium');
  const [taskDue, setTaskDue] = useState('');
  const [taskReminder, setTaskReminder] = useState('');

  // Notes state
  const [notes, setNotes] = useState([]);
  const [noteSearch, setNoteSearch] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const submittingTaskRef = useRef(false);
  const submittingNoteRef = useRef(false);

  const loadTasks = useCallback(async () => {
    try {
      const res = await taskService.list({ status: statusFilter || undefined });
      setTasks(res.tasks || []);
      setSummary(res.summary || { total: 0, pending: 0, inProgress: 0, completed: 0, urgent: 0 });
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load tasks.'), 'error');
    }
  }, [statusFilter, showToast]);

  const loadNotes = useCallback(async () => {
    try {
      const res = await noteService.list({ q: noteSearch || undefined });
      setNotes(res.notes || []);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load notes.'), 'error');
    }
  }, [noteSearch, showToast]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const handleCreateTask = async (e) => {
    e.preventDefault();
    if (!taskTitle.trim() || submittingTaskRef.current) return;
    submittingTaskRef.current = true;
    try {
      await taskService.create({
        title: taskTitle.trim(),
        description: taskDesc.trim(),
        priority: taskPriority,
        dueDate: taskDue || null,
        reminderAt: taskReminder || null,
      });
      setTaskTitle('');
      setTaskDesc('');
      setTaskDue('');
      setTaskReminder('');
      showToast('Task added.', 'success');
      loadTasks();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not create task.'), 'error');
    } finally {
      submittingTaskRef.current = false;
    }
  };

  const toggleTaskStatus = async (task) => {
    const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
    try {
      await taskService.update(task._id, { status: nextStatus });
      loadTasks();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to update task.'), 'error');
    }
  };

  const handleDeleteTask = async (id) => {
    try {
      await taskService.remove(id);
      showToast('Task removed.', 'info');
      loadTasks();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete task.'), 'error');
    }
  };

  const handleCreateNote = async (e) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim() || submittingNoteRef.current) return;
    submittingNoteRef.current = true;
    try {
      await noteService.create({
        title: noteTitle.trim(),
        content: noteContent.trim(),
        tags: noteTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setNoteTitle('');
      setNoteContent('');
      setNoteTags('');
      showToast('Note saved.', 'success');
      loadNotes();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save note.'), 'error');
    } finally {
      submittingNoteRef.current = false;
    }
  };

  const togglePinNote = async (note) => {
    try {
      await noteService.update(note._id, { pinned: !note.pinned });
      loadNotes();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update note.'), 'error');
    }
  };

  const handleDeleteNote = async (id) => {
    try {
      await noteService.remove(id);
      showToast('Note deleted.', 'info');
      loadNotes();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete note.'), 'error');
    }
  };

  const upcomingReminders = tasks.filter(
    (t) => t.reminderAt && t.status !== 'completed'
  );

  return (
    <div className="space-y-6">
      {/* Header & Daily Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Personal Productivity</h1>
          <p className="text-sm text-[#94A3B8]">
            Manage tasks, priorities, reminders, and personal notes.
          </p>
        </div>

        <div className="flex gap-2 bg-[#0D1424] p-1 rounded-xl border border-[#00D9FF]/20 self-start">
          <button
            type="button"
            onClick={() => setTab('tasks')}
            className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition ${
              tab === 'tasks' ? 'bg-[#00D9FF]/20 text-[#00D9FF]' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <CheckSquare className="w-4 h-4" /> Tasks
          </button>
          <button
            type="button"
            onClick={() => setTab('notes')}
            className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition ${
              tab === 'notes' ? 'bg-[#00D9FF]/20 text-[#00D9FF]' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <StickyNote className="w-4 h-4" /> Notes
          </button>
        </div>
      </div>

      {/* Daily Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="jarvis-glass rounded-xl p-4">
          <p className="text-xs text-[#94A3B8]">Pending</p>
          <p className="font-display text-2xl font-bold text-white mt-1">{summary.pending}</p>
        </div>
        <div className="jarvis-glass rounded-xl p-4">
          <p className="text-xs text-[#94A3B8]">Completed</p>
          <p className="font-display text-2xl font-bold text-[#22C55E] mt-1">{summary.completed}</p>
        </div>
        <div className="jarvis-glass rounded-xl p-4">
          <p className="text-xs text-[#94A3B8]">Urgent Open</p>
          <p className="font-display text-2xl font-bold text-red-400 mt-1">{summary.urgent}</p>
        </div>
        <div className="jarvis-glass rounded-xl p-4">
          <p className="text-xs text-[#94A3B8]">Active Reminders</p>
          <p className="font-display text-2xl font-bold text-[#00D9FF] mt-1">
            {upcomingReminders.length}
          </p>
        </div>
      </div>

      {tab === 'tasks' ? (
        <div className="space-y-6">
          <form onSubmit={handleCreateTask} className="jarvis-glass rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-white">
              Create New Task
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Task title..."
                className="jarvis-input md:col-span-2"
              />
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value)}
                className="jarvis-input"
                aria-label="Task priority"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    Priority: {p.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                placeholder="Optional description..."
                className="jarvis-input"
              />
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#94A3B8] shrink-0" />
                <input
                  type="date"
                  value={taskDue}
                  onChange={(e) => setTaskDue(e.target.value)}
                  className="jarvis-input"
                  title="Due Date"
                />
              </div>
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#94A3B8] shrink-0" />
                <input
                  type="datetime-local"
                  value={taskReminder}
                  onChange={(e) => setTaskReminder(e.target.value)}
                  className="jarvis-input"
                  title="Reminder Time"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button type="submit" className="jarvis-btn-primary">
                <Plus className="w-4 h-4" /> Add Task
              </button>
            </div>
          </form>

          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display font-semibold text-white">Task Queue</h2>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="jarvis-input w-44 text-xs"
              aria-label="Filter tasks by status"
            >
              <option value="">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          {tasks.length === 0 ? (
            <div className="jarvis-glass rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
              No tasks match this filter.
            </div>
          ) : (
            <div className="space-y-2.5">
              {tasks.map((task) => {
                const done = task.status === 'completed';
                return (
                  <div
                    key={task._id}
                    className="jarvis-glass rounded-xl p-4 flex items-start justify-between gap-4"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleTaskStatus(task)}
                        aria-label={done ? 'Mark incomplete' : 'Mark complete'}
                        className="mt-0.5 text-[#00D9FF] hover:scale-110 transition"
                      >
                        {done ? (
                          <CheckCircle2 className="w-5 h-5 text-[#22C55E]" />
                        ) : (
                          <Circle className="w-5 h-5" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <p
                          className={`font-medium text-sm ${
                            done ? 'line-through text-[#94A3B8]' : 'text-white'
                          }`}
                        >
                          {task.title}
                        </p>
                        {task.description && (
                          <p className="text-xs text-[#94A3B8] mt-0.5">{task.description}</p>
                        )}
                        <div className="flex flex-wrap gap-3 mt-1.5 text-[11px] text-[#94A3B8]">
                          {task.dueDate && (
                            <span>Due: {new Date(task.dueDate).toLocaleDateString()}</span>
                          )}
                          {task.reminderAt && (
                            <span className="text-[#00D9FF]">
                              Reminder: {new Date(task.reminderAt).toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono uppercase ${
                          task.priority === 'urgent'
                            ? 'bg-red-500/20 text-red-300'
                            : task.priority === 'high'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-[#00D9FF]/15 text-[#00D9FF]'
                        }`}
                      >
                        {task.priority}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteTask(task._id)}
                        aria-label="Delete task"
                        className="p-1.5 text-[#94A3B8] hover:text-red-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <form onSubmit={handleCreateNote} className="jarvis-glass rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-white">
              Create Personal Note
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Note title..."
                className="jarvis-input"
              />
              <input
                type="text"
                value={noteTags}
                onChange={(e) => setNoteTags(e.target.value)}
                placeholder="Tags (comma-separated)"
                className="jarvis-input"
              />
            </div>
            <textarea
              rows={3}
              required
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Write your note..."
              className="jarvis-input"
            />
            <div className="flex justify-end">
              <button type="submit" className="jarvis-btn-primary">
                <Plus className="w-4 h-4" /> Save Note
              </button>
            </div>
          </form>

          <div className="relative">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
            <input
              type="text"
              value={noteSearch}
              onChange={(e) => setNoteSearch(e.target.value)}
              placeholder="Search notes by title, content, or tags..."
              className="jarvis-input pl-10"
            />
          </div>

          {notes.length === 0 ? (
            <div className="jarvis-glass rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
              No notes saved yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {notes.map((note) => (
                <div key={note._id} className="jarvis-glass rounded-2xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display font-semibold text-white">{note.title}</h3>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => togglePinNote(note)}
                        aria-label="Toggle pin"
                        className={`p-1.5 rounded ${
                          note.pinned ? 'text-[#00D9FF]' : 'text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note._id)}
                        aria-label="Delete note"
                        className="p-1.5 text-[#94A3B8] hover:text-red-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm text-[#94A3B8] whitespace-pre-wrap">{note.content}</p>
                  {note.tags?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {note.tags.map((t) => (
                        <span
                          key={t}
                          className="rounded-md bg-[#0D1424] px-2 py-0.5 text-[11px] font-mono text-[#00D9FF]"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

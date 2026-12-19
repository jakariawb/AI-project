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
  Bell,
  BellOff,
  AlarmClock,
  Volume2,
  Repeat,
  Smartphone,
  Copy,
  Check,
} from 'lucide-react';
import { taskService, noteService, settingsService } from '../services/jarvisApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';
import {
  playAlarmPreview,
  formatCountdown,
  toLocalDateTimeInput,
} from '../utils/alarmSound';

const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const REPEAT_OPTIONS = [
  { value: 'none', label: 'Once' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Weekdays' },
];

const QUICK_PRESETS = [
  { label: '+5m', minutes: 5 },
  { label: '+15m', minutes: 15 },
  { label: '+30m', minutes: 30 },
  { label: '+1h', minutes: 60 },
];

const buildPresetDateTime = (minutes) => {
  const target = new Date(Date.now() + minutes * 60 * 1000);
  return toLocalDateTimeInput(target);
};

const buildTomorrowNineAm = () => {
  const target = new Date();
  target.setDate(target.getDate() + 1);
  target.setHours(9, 0, 0, 0);
  return toLocalDateTimeInput(target);
};

const notifyAlarmMonitor = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('nexus:alarms-updated'));
  }
};

export default function ProductivityPage() {
  const { user, setUser } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState('tasks');
  const [now, setNow] = useState(() => new Date());
  const [notifPermission, setNotifPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [phoneLinkData, setPhoneLinkData] = useState(null);
  const [phoneInput, setPhoneInput] = useState(user?.assistantSettings?.phoneNumber || '');
  const [savingPhone, setSavingPhone] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showPhoneSync, setShowPhoneSync] = useState(false);
  const [remoteMsg, setRemoteMsg] = useState('');

  // Tasks state
  const [tasks, setTasks] = useState([]);
  const [summary, setSummary] = useState({ total: 0, pending: 0, inProgress: 0, completed: 0, urgent: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState('medium');
  const [taskDue, setTaskDue] = useState('');
  const [taskReminder, setTaskReminder] = useState('');
  const [taskAlarmEnabled, setTaskAlarmEnabled] = useState(true);
  const [taskAlarmRepeat, setTaskAlarmRepeat] = useState('none');

  // Notes state
  const [notes, setNotes] = useState([]);
  const [noteSearch, setNoteSearch] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [noteReminder, setNoteReminder] = useState('');
  const [noteAlarmEnabled, setNoteAlarmEnabled] = useState(true);
  const [noteAlarmRepeat, setNoteAlarmRepeat] = useState('none');

  // Inline alarm editing
  const [editingAlarm, setEditingAlarm] = useState(null); // { type: 'task'|'note', id, reminderAt, alarmRepeat }

  const submittingTaskRef = useRef(false);
  const submittingNoteRef = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setPhoneInput(user?.assistantSettings?.phoneNumber || '');
  }, [user?.assistantSettings?.phoneNumber]);

  const refreshPhoneLink = useCallback(() => {
    settingsService.getPhoneLink().then(setPhoneLinkData).catch(() => {});
  }, []);

  useEffect(() => {
    refreshPhoneLink();
  }, [refreshPhoneLink]);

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

  useEffect(() => {
    const onAlarmsUpdated = () => {
      loadTasks();
      loadNotes();
    };
    window.addEventListener('nexus:alarms-updated', onAlarmsUpdated);
    return () => window.removeEventListener('nexus:alarms-updated', onAlarmsUpdated);
  }, [loadTasks, loadNotes]);

  const requestNotificationAccess = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === 'granted') {
        showToast('Desktop alarm notifications enabled.', 'success');
      }
    } catch {
      // ignore
    }
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    if (!taskTitle.trim() || submittingTaskRef.current) return;
    submittingTaskRef.current = true;
    try {
      const isoReminder = taskReminder ? new Date(taskReminder).toISOString() : null;
      await taskService.create({
        title: taskTitle.trim(),
        description: taskDesc.trim(),
        priority: taskPriority,
        dueDate: taskDue || null,
        reminderAt: isoReminder,
        alarmEnabled: Boolean(isoReminder && taskAlarmEnabled),
        alarmRepeat: taskAlarmRepeat,
      });
      setTaskTitle('');
      setTaskDesc('');
      setTaskDue('');
      setTaskReminder('');
      setTaskAlarmRepeat('none');
      showToast(isoReminder && taskAlarmEnabled ? 'Task and alarm scheduled.' : 'Task added.', 'success');
      loadTasks();
      notifyAlarmMonitor();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not create task.'), 'error');
    } finally {
      submittingTaskRef.current = false;
    }
  };

  const toggleTaskStatus = async (task) => {
    const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
    try {
      await taskService.update(task._id, {
        status: nextStatus,
        ...(nextStatus === 'completed' ? { alarmEnabled: false } : {}),
      });
      loadTasks();
      notifyAlarmMonitor();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to update task.'), 'error');
    }
  };

  const toggleTaskAlarm = async (task) => {
    if (!task.reminderAt) {
      setEditingAlarm({
        type: 'task',
        id: task._id,
        reminderAt: buildPresetDateTime(15),
        alarmRepeat: task.alarmRepeat || 'none',
      });
      return;
    }
    try {
      await taskService.update(task._id, {
        alarmEnabled: !task.alarmEnabled,
        alarmTriggeredAt: null,
      });
      loadTasks();
      notifyAlarmMonitor();
      showToast(!task.alarmEnabled ? 'Task alarm turned ON.' : 'Task alarm turned OFF.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to toggle task alarm.'), 'error');
    }
  };

  const handleDeleteTask = async (id) => {
    try {
      await taskService.remove(id);
      showToast('Task removed.', 'info');
      loadTasks();
      notifyAlarmMonitor();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete task.'), 'error');
    }
  };

  const handleCreateNote = async (e) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim() || submittingNoteRef.current) return;
    submittingNoteRef.current = true;
    try {
      const isoReminder = noteReminder ? new Date(noteReminder).toISOString() : null;
      await noteService.create({
        title: noteTitle.trim(),
        content: noteContent.trim(),
        tags: noteTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        reminderAt: isoReminder,
        alarmEnabled: Boolean(isoReminder && noteAlarmEnabled),
        alarmRepeat: noteAlarmRepeat,
      });
      setNoteTitle('');
      setNoteContent('');
      setNoteTags('');
      setNoteReminder('');
      setNoteAlarmRepeat('none');
      showToast(isoReminder && noteAlarmEnabled ? 'Note saved with alarm.' : 'Note saved.', 'success');
      loadNotes();
      notifyAlarmMonitor();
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

  const toggleNoteAlarm = async (note) => {
    if (!note.reminderAt) {
      setEditingAlarm({
        type: 'note',
        id: note._id,
        reminderAt: buildPresetDateTime(15),
        alarmRepeat: note.alarmRepeat || 'none',
      });
      return;
    }
    try {
      await noteService.update(note._id, {
        alarmEnabled: !note.alarmEnabled,
        alarmTriggeredAt: null,
      });
      loadNotes();
      notifyAlarmMonitor();
      showToast(!note.alarmEnabled ? 'Note alarm turned ON.' : 'Note alarm turned OFF.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to toggle note alarm.'), 'error');
    }
  };

  const handleDeleteNote = async (id) => {
    try {
      await noteService.remove(id);
      showToast('Note deleted.', 'info');
      loadNotes();
      notifyAlarmMonitor();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete note.'), 'error');
    }
  };

  const handleSaveInlineAlarm = async (e) => {
    e.preventDefault();
    if (!editingAlarm) return;
    try {
      const iso = editingAlarm.reminderAt ? new Date(editingAlarm.reminderAt).toISOString() : null;
      const payload = {
        reminderAt: iso,
        alarmEnabled: Boolean(iso),
        alarmRepeat: editingAlarm.alarmRepeat || 'none',
        alarmTriggeredAt: null,
      };
      if (editingAlarm.type === 'task') {
        await taskService.update(editingAlarm.id, payload);
        loadTasks();
      } else {
        await noteService.update(editingAlarm.id, payload);
        loadNotes();
      }
      setEditingAlarm(null);
      notifyAlarmMonitor();
      showToast(iso ? 'Alarm time updated.' : 'Alarm cleared.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update alarm time.'), 'error');
    }
  };

  const activeTaskAlarms = tasks.filter(
    (t) => t.alarmEnabled && t.reminderAt && t.status !== 'completed'
  );
  const activeNoteAlarms = notes.filter((n) => n.alarmEnabled && n.reminderAt);
  const totalActiveAlarms = activeTaskAlarms.length + activeNoteAlarms.length;

  const timezoneLabel = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="space-y-6">
      {/* Header & Live Time System */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Tasks, Notes & Time Alarm</h1>
          <p className="text-sm text-[#94A3B8]">
            Manage tasks, personal notes, live time schedules, and ringing alarms.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              playAlarmPreview();
              showToast('Alarm chime tested.', 'info');
            }}
            className="jarvis-btn-secondary py-2 px-3 text-xs"
          >
            <Volume2 className="w-3.5 h-3.5 text-[#00D9FF]" />
            Test Alarm Sound
          </button>

          {notifPermission === 'default' && (
            <button
              type="button"
              onClick={requestNotificationAccess}
              className="jarvis-btn-secondary py-2 px-3 text-xs border-[#22C55E]/40 text-[#22C55E]"
            >
              <Bell className="w-3.5 h-3.5" />
              Enable Notifications
            </button>
          )}

          <div className="flex gap-2 bg-[#0D1424] p-1 rounded-xl border border-[#00D9FF]/20">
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
      </div>

      {/* Live Clock & Time System Strip */}
      <section className="jarvis-glass rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-[#00D9FF]/25">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#00D9FF]/15 border border-[#00D9FF]/35 flex items-center justify-center text-[#00D9FF] shrink-0">
            <AlarmClock className="w-6 h-6" />
          </div>
          <div>
            <p className="font-mono text-2xl sm:text-3xl font-bold text-white tracking-wider">
              {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </p>
            <p className="text-xs text-[#94A3B8]">
              {now.toLocaleDateString(undefined, {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}{' '}
              • {timezoneLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <button
            type="button"
            onClick={() => {
              setShowPhoneSync((v) => !v);
              refreshPhoneLink();
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 transition ${
              phoneLinkData?.connectedCount > 0
                ? 'bg-[#22C55E]/15 border-[#22C55E]/40 text-[#22C55E]'
                : 'bg-[#0D1424]/85 border-[#00D9FF]/25 text-[#00D9FF] hover:border-[#00D9FF]/60'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            {phoneLinkData?.connectedCount > 0
              ? `Phone Connected (${phoneLinkData.connectedCount})`
              : 'Connect Phone'}
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D1424]/85 border border-[#00D9FF]/25 px-3 py-2 text-[#00D9FF]">
            <Bell className="w-4 h-4" />
            {totalActiveAlarms} Active {totalActiveAlarms === 1 ? 'Alarm' : 'Alarms'}
          </span>
        </div>
      </section>

      {showPhoneSync && (
        <section className="jarvis-glass rounded-2xl p-4 sm:p-5 space-y-3 border-[#00D9FF]/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#00D9FF]" />
              Phone Alarm &amp; Bangla Voice Sync (No App Install Required)
            </h2>
            <span className="text-[11px] font-mono text-[#94A3B8]">
              Live Phones: {phoneLinkData?.connectedCount || 0} • Background Push: {phoneLinkData?.pushSubscribersCount || 0}
            </span>
          </div>

          <p className="text-xs text-[#94A3B8]">
            ১) আপনার ফোন একই Wi-Fi-তে রেখে নিচের লিংকটি ফোনের Chrome/Safari-তে খুলে <strong>Activate</strong> চাপুন — ল্যাপটপ ও ফোনে একসাথে অ্যালার্ম, বাংলা ভয়েস ও ২-৩টা মেসেজ যাবে। ২) সিম SMS/ভয়েস কলের জন্য আপনার ফোন নম্বর সেভ করুন:
          </p>

          {phoneLinkData?.urls?.[0] && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={phoneLinkData.urls[0]}
                className="jarvis-input py-1.5 text-xs font-mono"
              />
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(phoneLinkData.urls[0]);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 1800);
                  showToast('Phone link copied! Open it in your phone browser.', 'success');
                }}
                className="jarvis-btn-secondary py-1.5 px-3 text-xs shrink-0"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Copied' : 'Copy Link'}
              </button>
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingPhone(true);
              try {
                const res = await settingsService.update({
                  assistantSettings: {
                    phoneNumber: phoneInput.trim(),
                    phoneNotifyEnabled: true,
                    phoneSmsCount: 3,
                    phoneVoiceCallEnabled: true,
                  },
                });
                setUser(res.user);
                showToast('Phone number saved for task alarms.', 'success');
              } catch (err) {
                showToast(getErrorMessage(err, 'Could not save phone number.'), 'error');
              } finally {
                setSavingPhone(false);
              }
            }}
            className="flex flex-wrap items-center gap-2 pt-1"
          >
            <input
              type="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="Phone number (e.g. +8801XXXXXXXXX)"
              className="jarvis-input py-1.5 text-xs max-w-xs"
            />
            <button type="submit" disabled={savingPhone} className="jarvis-btn-primary py-1.5 px-3 text-xs">
              {savingPhone ? 'Saving...' : 'Save Phone'}
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await settingsService.testPhoneAlarm({ phoneNumber: phoneInput });
                  showToast(res.message || 'Test alarm sent to phone!', 'success');
                } catch (err) {
                  showToast(getErrorMessage(err, 'Phone test failed.'), 'error');
                }
              }}
              className="jarvis-btn-secondary py-1.5 px-3 text-xs"
            >
              Test Phone Alarm
            </button>
          </form>

          {/* Live Connected Phones Telemetry & Remote Control */}
          {(phoneLinkData?.connectedPhones?.length > 0 || phoneLinkData?.pushSubscribersCount > 0) && (
            <div className="pt-3 border-t border-white/10 space-y-3">
              {phoneLinkData?.connectedPhones?.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {phoneLinkData.connectedPhones.map((p) => (
                    <div
                      key={p.clientId}
                      className="rounded-xl bg-[#0D1424] border border-[#22C55E]/35 px-3 py-2 text-xs flex flex-wrap items-center gap-3"
                    >
                      <span className="font-semibold text-[#22C55E]">{p.deviceName}</span>
                      {p.battery !== null && (
                        <span className="font-mono text-[#00D9FF]">
                          Battery: {p.battery}%{p.charging ? ' ⚡' : ''}
                        </span>
                      )}
                      <span className="font-mono text-[#94A3B8]">
                        Mic: {p.micReady ? 'Ready' : 'Prompt'} • Alert: {p.notifReady ? 'On' : 'In-App'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await settingsService.sendPhoneCommand({ action: 'ring' });
                      showToast(res.message, 'success');
                    } catch (err) {
                      showToast(getErrorMessage(err, 'Could not ring phone.'), 'error');
                    }
                  }}
                  className="jarvis-btn-secondary py-1.5 px-3 text-xs border-[#00D9FF]/45 text-[#00D9FF]"
                >
                  Ring Phone Now
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await settingsService.sendPhoneCommand({ action: 'stop' });
                      showToast('Phone alarm stopped.', 'info');
                    } catch (err) {
                      showToast(getErrorMessage(err, 'Failed to stop phone alarm.'), 'error');
                    }
                  }}
                  className="jarvis-btn-secondary py-1.5 px-3 text-xs"
                >
                  Stop Phone Alarm
                </button>
                <input
                  type="text"
                  value={remoteMsg}
                  onChange={(e) => setRemoteMsg(e.target.value)}
                  placeholder="ফোনে কথা/মেসেজ পাঠান (বাংলা/English)..."
                  className="jarvis-input py-1.5 text-xs flex-1 min-w-[200px]"
                />
                <button
                  type="button"
                  disabled={!remoteMsg.trim()}
                  onClick={async () => {
                    try {
                      const res = await settingsService.sendPhoneCommand({
                        action: 'speak',
                        message: remoteMsg.trim(),
                      });
                      setRemoteMsg('');
                      showToast(res.message, 'success');
                    } catch (err) {
                      showToast(getErrorMessage(err, 'Could not send voice message.'), 'error');
                    }
                  }}
                  className="jarvis-btn-primary py-1.5 px-3 text-xs"
                >
                  Speak on Phone
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Daily Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="jarvis-glass rounded-xl p-4">
          <p className="text-xs text-[#94A3B8]">Pending Tasks</p>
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
          <p className="text-xs text-[#94A3B8]">Scheduled Alarms</p>
          <p className="font-display text-2xl font-bold text-[#00D9FF] mt-1">{totalActiveAlarms}</p>
        </div>
      </div>

      {tab === 'tasks' ? (
        <div className="space-y-6">
          <form onSubmit={handleCreateTask} className="jarvis-glass rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-white">
              Create New Task & Alarm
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
                <Clock className="w-4 h-4 text-[#00D9FF] shrink-0" />
                <input
                  type="datetime-local"
                  value={taskReminder}
                  onChange={(e) => setTaskReminder(e.target.value)}
                  className="jarvis-input"
                  title="Alarm Date & Time"
                />
              </div>
            </div>

            {/* Quick Time Presets + Alarm Options */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-[#94A3B8]">Quick Alarm:</span>
                {QUICK_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setTaskReminder(buildPresetDateTime(preset.minutes));
                      setTaskAlarmEnabled(true);
                    }}
                    className="rounded-lg border border-[#00D9FF]/25 bg-[#0D1424] px-2.5 py-1 text-xs font-mono text-[#00D9FF] hover:border-[#00D9FF]/60"
                  >
                    {preset.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setTaskReminder(buildTomorrowNineAm());
                    setTaskAlarmEnabled(true);
                  }}
                  className="rounded-lg border border-[#00D9FF]/25 bg-[#0D1424] px-2.5 py-1 text-xs font-mono text-[#00D9FF] hover:border-[#00D9FF]/60"
                >
                  Tomorrow 9 AM
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer text-[#F8FAFC]">
                  <input
                    type="checkbox"
                    checked={taskAlarmEnabled}
                    onChange={(e) => setTaskAlarmEnabled(e.target.checked)}
                    className="rounded border-[#00D9FF]/40 bg-[#0D1424] text-[#00D9FF]"
                  />
                  Ring Alarm
                </label>

                <div className="flex items-center gap-1.5">
                  <Repeat className="w-3.5 h-3.5 text-[#94A3B8]" />
                  <select
                    value={taskAlarmRepeat}
                    onChange={(e) => setTaskAlarmRepeat(e.target.value)}
                    className="jarvis-input py-1.5 px-2.5 text-xs w-28"
                    aria-label="Task alarm repeat"
                  >
                    {REPEAT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <button type="submit" className="jarvis-btn-primary">
                  <Plus className="w-4 h-4" /> Add Task
                </button>
              </div>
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
                const countdown =
                  task.alarmEnabled && task.reminderAt && !done
                    ? formatCountdown(task.reminderAt, now.getTime())
                    : '';
                const isEditingThis =
                  editingAlarm?.type === 'task' && editingAlarm?.id === task._id;

                return (
                  <div
                    key={task._id}
                    className="jarvis-glass rounded-xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-4">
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
                          <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] text-[#94A3B8]">
                            {task.dueDate && (
                              <span>Due: {new Date(task.dueDate).toLocaleDateString()}</span>
                            )}
                            {task.reminderAt && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingAlarm({
                                    type: 'task',
                                    id: task._id,
                                    reminderAt: toLocalDateTimeInput(task.reminderAt),
                                    alarmRepeat: task.alarmRepeat || 'none',
                                  })
                                }
                                className={`inline-flex items-center gap-1 hover:underline ${
                                  task.alarmEnabled ? 'text-[#00D9FF]' : 'text-[#94A3B8]'
                                }`}
                              >
                                <AlarmClock className="w-3.5 h-3.5" />
                                {new Date(task.reminderAt).toLocaleString()}
                                {task.alarmRepeat && task.alarmRepeat !== 'none'
                                  ? ` (${task.alarmRepeat})`
                                  : ''}
                              </button>
                            )}
                            {countdown && (
                              <span className="rounded-md bg-[#00D9FF]/15 border border-[#00D9FF]/30 px-2 py-0.5 font-mono text-[#00D9FF]">
                                {countdown}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!done && (
                          <button
                            type="button"
                            onClick={() => toggleTaskAlarm(task)}
                            title={
                              task.reminderAt
                                ? task.alarmEnabled
                                  ? 'Turn alarm OFF'
                                  : 'Turn alarm ON'
                                : 'Set alarm time'
                            }
                            className={`p-1.5 rounded-lg border transition ${
                              task.alarmEnabled && task.reminderAt
                                ? 'border-[#00D9FF]/45 bg-[#00D9FF]/15 text-[#00D9FF]'
                                : 'border-white/10 text-[#94A3B8] hover:text-white'
                            }`}
                          >
                            {task.alarmEnabled && task.reminderAt ? (
                              <Bell className="w-4 h-4" />
                            ) : (
                              <BellOff className="w-4 h-4" />
                            )}
                          </button>
                        )}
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

                    {isEditingThis && (
                      <form
                        onSubmit={handleSaveInlineAlarm}
                        className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-2"
                      >
                        <input
                          type="datetime-local"
                          value={editingAlarm.reminderAt}
                          onChange={(e) =>
                            setEditingAlarm((prev) => ({ ...prev, reminderAt: e.target.value }))
                          }
                          className="jarvis-input py-1.5 text-xs w-52"
                        />
                        <select
                          value={editingAlarm.alarmRepeat}
                          onChange={(e) =>
                            setEditingAlarm((prev) => ({ ...prev, alarmRepeat: e.target.value }))
                          }
                          className="jarvis-input py-1.5 text-xs w-28"
                        >
                          {REPEAT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <button type="submit" className="jarvis-btn-primary py-1.5 px-3 text-xs">
                          Save Alarm
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingAlarm(null)}
                          className="jarvis-btn-secondary py-1.5 px-3 text-xs"
                        >
                          Cancel
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <form onSubmit={handleCreateNote} className="jarvis-glass rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-white">
              Create Personal Note & Alarm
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

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <Clock className="w-4 h-4 text-[#00D9FF] shrink-0" />
                <input
                  type="datetime-local"
                  value={noteReminder}
                  onChange={(e) => setNoteReminder(e.target.value)}
                  className="jarvis-input py-1.5 text-xs w-52"
                  title="Note Alarm Date & Time"
                />
                {QUICK_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setNoteReminder(buildPresetDateTime(preset.minutes));
                      setNoteAlarmEnabled(true);
                    }}
                    className="rounded-lg border border-[#00D9FF]/25 bg-[#0D1424] px-2.5 py-1 text-xs font-mono text-[#00D9FF] hover:border-[#00D9FF]/60"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer text-[#F8FAFC]">
                  <input
                    type="checkbox"
                    checked={noteAlarmEnabled}
                    onChange={(e) => setNoteAlarmEnabled(e.target.checked)}
                    className="rounded border-[#00D9FF]/40 bg-[#0D1424] text-[#00D9FF]"
                  />
                  Ring Alarm
                </label>

                <select
                  value={noteAlarmRepeat}
                  onChange={(e) => setNoteAlarmRepeat(e.target.value)}
                  className="jarvis-input py-1.5 px-2.5 text-xs w-28"
                  aria-label="Note alarm repeat"
                >
                  {REPEAT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <button type="submit" className="jarvis-btn-primary">
                  <Plus className="w-4 h-4" /> Save Note
                </button>
              </div>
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
              {notes.map((note) => {
                const countdown =
                  note.alarmEnabled && note.reminderAt
                    ? formatCountdown(note.reminderAt, now.getTime())
                    : '';
                const isEditingThis =
                  editingAlarm?.type === 'note' && editingAlarm?.id === note._id;

                return (
                  <div key={note._id} className="jarvis-glass rounded-2xl p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display font-semibold text-white">{note.title}</h3>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleNoteAlarm(note)}
                          title={
                            note.reminderAt
                              ? note.alarmEnabled
                                ? 'Turn alarm OFF'
                                : 'Turn alarm ON'
                              : 'Set note alarm'
                          }
                          className={`p-1.5 rounded ${
                            note.alarmEnabled && note.reminderAt
                              ? 'text-[#00D9FF]'
                              : 'text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          {note.alarmEnabled && note.reminderAt ? (
                            <Bell className="w-4 h-4" />
                          ) : (
                            <BellOff className="w-4 h-4" />
                          )}
                        </button>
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

                    {note.reminderAt && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingAlarm({
                              type: 'note',
                              id: note._id,
                              reminderAt: toLocalDateTimeInput(note.reminderAt),
                              alarmRepeat: note.alarmRepeat || 'none',
                            })
                          }
                          className={`inline-flex items-center gap-1 hover:underline ${
                            note.alarmEnabled ? 'text-[#00D9FF]' : 'text-[#94A3B8]'
                          }`}
                        >
                          <AlarmClock className="w-3.5 h-3.5" />
                          {new Date(note.reminderAt).toLocaleString()}
                          {note.alarmRepeat && note.alarmRepeat !== 'none'
                            ? ` (${note.alarmRepeat})`
                            : ''}
                        </button>
                        {countdown && (
                          <span className="rounded-md bg-[#00D9FF]/15 border border-[#00D9FF]/30 px-2 py-0.5 font-mono text-[#00D9FF]">
                            {countdown}
                          </span>
                        )}
                      </div>
                    )}

                    {isEditingThis && (
                      <form
                        onSubmit={handleSaveInlineAlarm}
                        className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-2"
                      >
                        <input
                          type="datetime-local"
                          value={editingAlarm.reminderAt}
                          onChange={(e) =>
                            setEditingAlarm((prev) => ({ ...prev, reminderAt: e.target.value }))
                          }
                          className="jarvis-input py-1.5 text-xs w-48"
                        />
                        <select
                          value={editingAlarm.alarmRepeat}
                          onChange={(e) =>
                            setEditingAlarm((prev) => ({ ...prev, alarmRepeat: e.target.value }))
                          }
                          className="jarvis-input py-1.5 text-xs w-24"
                        >
                          {REPEAT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <button type="submit" className="jarvis-btn-primary py-1.5 px-3 text-xs">
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingAlarm(null)}
                          className="jarvis-btn-secondary py-1.5 px-3 text-xs"
                        >
                          Cancel
                        </button>
                      </form>
                    )}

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
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

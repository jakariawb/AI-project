import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  MessageSquarePlus,
  Mic,
  Code2,
  FileText,
  Globe,
  CheckSquare,
  Brain,
  Clock,
  Cpu,
  ArrowUpRight,
  Sparkles,
  Smartphone,
  Mail,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  conversationService,
  taskService,
  memoryService,
  healthService,
} from '../services/jarvisApi';
import JarvisOrb from '../components/JarvisOrb';

const getTimeGreeting = (date) => {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
};

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [now, setNow] = useState(() => new Date());
  const [conversations, setConversations] = useState([]);
  const [taskSummary, setTaskSummary] = useState({ total: 0, pending: 0, inProgress: 0, completed: 0, urgent: 0 });
  const [recentTasks, setRecentTasks] = useState([]);
  const [memoryCount, setMemoryCount] = useState(0);
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      try {
        const [convRes, taskRes, memRes, healthRes] = await Promise.all([
          conversationService.list(),
          taskService.list(),
          memoryService.list(),
          healthService.check(),
        ]);
        if (!active) return;
        setConversations((convRes.conversations || []).slice(0, 5));
        setTaskSummary(taskRes.summary || { total: 0, pending: 0, inProgress: 0, completed: 0, urgent: 0 });
        setRecentTasks((taskRes.tasks || []).filter((t) => t.status !== 'completed').slice(0, 4));
        setMemoryCount((memRes.memories || []).length);
        setHealth(healthRes);
      } catch {
        // handled cleanly via empty states
      } finally {
        if (active) setLoading(false);
      }
    };
    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const quickActions = [
    {
      title: 'New AI Chat',
      desc: 'Start a context-aware conversation with streaming responses',
      icon: MessageSquarePlus,
      to: '/chat?new=1',
      accent: 'text-[#00D9FF]',
    },
    {
      title: 'Voice Assistant',
      desc: 'Speak directly with your Personal Assistant',
      icon: Mic,
      to: '/voice',
      accent: 'text-[#22C55E]',
    },
    {
      title: 'Voice to Phone',
      desc: 'Send hands-free text or voice audio messages to your phone',
      icon: Smartphone,
      to: '/voice-phone',
      accent: 'text-[#00D9FF]',
    },
    {
      title: 'Email Automation',
      desc: 'Draft bulk job emails, attach your CV, and send via Gmail',
      icon: Mail,
      to: '/email',
      accent: 'text-[#22C55E]',
    },
    {
      title: 'Coding Studio',
      desc: 'Explain, debug, review, or generate code',
      icon: Code2,
      to: '/coding',
      accent: 'text-[#7C3AED]',
    },
    {
      title: 'Document Lab',
      desc: 'Upload PDFs or code files and ask questions',
      icon: FileText,
      to: '/files',
      accent: 'text-[#00D9FF]',
    },
    {
      title: 'Web Search',
      desc: 'Search live sources with referenced summaries',
      icon: Globe,
      to: '/search',
      accent: 'text-sky-400',
    },
    {
      title: 'Personal Memory',
      desc: `${memoryCount} user-approved memory entries stored`,
      icon: Brain,
      to: '/memory',
      accent: 'text-purple-400',
    },
  ];

  const greeting = getTimeGreeting(now);

  return (
    <div className="space-y-6">
      {/* Hero HUD Card */}
      <section className="jarvis-glass rounded-2xl p-6 sm:p-8 relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#00D9FF]/30 bg-[#00D9FF]/10 px-3 py-1 text-xs font-mono text-[#00D9FF]">
              <span className="w-2 h-2 rounded-full bg-[#22C55E] animate-pulse" />
              {health?.openaiConfigured ? 'PERSONAL ASSISTANT READY' : 'CORE STANDBY (ADD OPENAI KEY)'}
            </div>

            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-white leading-tight">
              {greeting}, {user?.name}.{' '}
              <span className="text-[#00D9FF]">How can I assist you today?</span>
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-sm text-[#94A3B8]">
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Clock className="w-4 h-4 text-[#00D9FF]" />
                {now.toLocaleDateString(undefined, {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}{' '}
                • {now.toLocaleTimeString()}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Cpu className="w-4 h-4 text-[#7C3AED]" />
                Model: {health?.model || 'gpt-4o-mini'}
              </span>
            </div>

            <div className="pt-2 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate('/chat?new=1')}
                className="jarvis-btn-primary"
              >
                <MessageSquarePlus className="w-4 h-4" />
                New Chat
              </button>
              <button
                type="button"
                onClick={() => navigate('/voice')}
                className="jarvis-btn-secondary"
              >
                <Mic className="w-4 h-4 text-[#22C55E]" />
                Activate Voice
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center shrink-0">
            <JarvisOrb
              state="idle"
              size="lg"
              onClick={() => navigate('/voice')}
            />
            <span className="mt-2 text-xs font-mono text-[#94A3B8]">Click orb for Voice Link</span>
          </div>
        </div>
      </section>

      {/* Metrics Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="jarvis-glass rounded-2xl p-5">
          <p className="text-xs font-mono uppercase tracking-wider text-[#94A3B8]">AI Interactions</p>
          <p className="mt-2 font-display text-3xl font-bold text-white">
            {user?.aiUsage?.totalMessages || 0}
          </p>
          <p className="mt-1 text-xs text-[#00D9FF]">Assistant responses delivered</p>
        </div>

        <div className="jarvis-glass rounded-2xl p-5">
          <p className="text-xs font-mono uppercase tracking-wider text-[#94A3B8]">Tokens Processed</p>
          <p className="mt-2 font-display text-3xl font-bold text-white">
            {(user?.aiUsage?.totalTokens || 0).toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#94A3B8]">Tracked across AI sessions</p>
        </div>

        <div className="jarvis-glass rounded-2xl p-5">
          <p className="text-xs font-mono uppercase tracking-wider text-[#94A3B8]">Active Tasks</p>
          <p className="mt-2 font-display text-3xl font-bold text-white">
            {taskSummary.pending + taskSummary.inProgress}
          </p>
          <p className="mt-1 text-xs text-[#22C55E]">
            {taskSummary.completed} completed • {taskSummary.urgent} urgent
          </p>
        </div>

        <div className="jarvis-glass rounded-2xl p-5">
          <p className="text-xs font-mono uppercase tracking-wider text-[#94A3B8]">Saved Memories</p>
          <p className="mt-2 font-display text-3xl font-bold text-white">{memoryCount}</p>
          <p className="mt-1 text-xs text-purple-300">User-approved context items</p>
        </div>
      </section>

      {/* Quick Actions */}
      <section>
        <h2 className="font-display text-lg font-semibold text-white mb-3 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#00D9FF]" />
          Quick Modules
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {quickActions.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.title}
                to={card.to}
                className="jarvis-glass jarvis-glass-hover rounded-2xl p-5 flex items-start justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <Icon className={`w-5 h-5 ${card.accent}`} />
                    <h3 className="font-display font-semibold text-white">{card.title}</h3>
                  </div>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">{card.desc}</p>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#94A3B8] shrink-0" />
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Conversations & Tasks */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="jarvis-glass rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display font-semibold text-white">Recent Conversations</h2>
            <Link to="/chat" className="text-xs text-[#00D9FF] hover:underline">
              Open Chat
            </Link>
          </div>

          {loading ? (
            <p className="text-sm text-[#94A3B8]">Loading conversations...</p>
          ) : conversations.length === 0 ? (
            <div className="text-sm text-[#94A3B8] py-6 text-center">
              No conversations yet. Start a new chat with your Personal Assistant!
            </div>
          ) : (
            <div className="space-y-2.5">
              {conversations.map((conv) => (
                <Link
                  key={conv._id}
                  to={`/chat?id=${conv._id}`}
                  className="block rounded-xl bg-[#0D1424]/75 border border-[#00D9FF]/10 hover:border-[#00D9FF]/40 px-4 py-3 transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-white truncate">{conv.title}</p>
                    <span className="text-[11px] font-mono text-[#94A3B8] shrink-0">
                      {conv.messageCount} msgs
                    </span>
                  </div>
                  {conv.lastMessagePreview && (
                    <p className="mt-1 text-xs text-[#94A3B8] truncate">{conv.lastMessagePreview}</p>
                  )}
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="jarvis-glass rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display font-semibold text-white flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#22C55E]" />
              Personal Task Summary
            </h2>
            <Link to="/productivity" className="text-xs text-[#00D9FF] hover:underline">
              Manage Tasks
            </Link>
          </div>

          {loading ? (
            <p className="text-sm text-[#94A3B8]">Loading tasks...</p>
          ) : recentTasks.length === 0 ? (
            <div className="text-sm text-[#94A3B8] py-6 text-center">
              All clear! No pending tasks right now.
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentTasks.map((task) => (
                <div
                  key={task._id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-[#0D1424]/75 border border-[#00D9FF]/10 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{task.title}</p>
                    {task.dueDate && (
                      <p className="text-xs text-[#94A3B8]">
                        Due {new Date(task.dueDate).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono uppercase shrink-0 ${
                      task.priority === 'urgent'
                        ? 'bg-red-500/20 text-red-300'
                        : task.priority === 'high'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-[#00D9FF]/15 text-[#00D9FF]'
                    }`}
                  >
                    {task.priority}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

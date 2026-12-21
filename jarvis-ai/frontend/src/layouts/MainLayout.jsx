import { useState, useEffect } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  MessageSquare,
  Mic,
  Brain,
  CheckSquare,
  Code2,
  FileText,
  Globe,
  Settings,
  LogOut,
  Menu,
  X,
  Activity,
  Smartphone,
  Mail,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { healthService } from '../services/jarvisApi';
import ParticleField from '../components/ParticleField';
import AlarmMonitor from '../components/AlarmMonitor';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/chat', label: 'AI Chat', icon: MessageSquare },
  { to: '/voice', label: 'Voice Assistant', icon: Mic },
  { to: '/voice-phone', label: 'Voice to Phone', icon: Smartphone },
  { to: '/email', label: 'Email Automation', icon: Mail },
  { to: '/memory', label: 'AI Memory', icon: Brain },
  { to: '/productivity', label: 'Tasks & Notes', icon: CheckSquare },
  { to: '/coding', label: 'Coding Studio', icon: Code2 },
  { to: '/files', label: 'File Assistant', icon: FileText },
  { to: '/search', label: 'Web Search', icon: Globe },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function MainLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [systemStatus, setSystemStatus] = useState({
    reachable: true,
    databaseConnected: true,
    openaiConfigured: true,
  });

  useEffect(() => {
    let active = true;
    let timer;

    const checkHealth = () => {
      healthService
        .check()
        .then((res) => {
          if (!active) return;
          setSystemStatus({ ...res, reachable: true });
        })
        .catch(() => {
          if (!active) return;
          setSystemStatus({ reachable: false, databaseConnected: false, openaiConfigured: false });
          timer = setTimeout(checkHealth, 4000);
        });
    };

    checkHealth();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const renderLinks = (onSelect) => (
    <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto" aria-label="Primary navigation">
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onSelect}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
              isActive
                ? 'bg-gradient-to-r from-[#00D9FF]/20 to-[#7C3AED]/15 text-[#00D9FF] border border-[#00D9FF]/40 shadow-glow-cyan'
                : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111C30]/80 border border-transparent'
            }`
          }
        >
          <Icon className="w-4 h-4 shrink-0" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="relative min-h-screen bg-[#070B14] text-[#F8FAFC] hud-grid-bg flex">
      <ParticleField />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 z-20 bg-[#0D1424]/90 backdrop-blur-xl border-r border-[#00D9FF]/15">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-[#00D9FF]/15">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#00D9FF]/30 to-[#7C3AED]/30 border border-[#00D9FF]/50 flex items-center justify-center shadow-glow-cyan">
            <span className="font-display font-bold text-[#00D9FF]">P</span>
          </div>
          <div>
            <p className="font-display font-bold tracking-wide text-sm text-white">Personal Assistant</p>
            <p className="text-[11px] font-mono text-[#00D9FF]/80">VOICE &amp; AI OS</p>
          </div>
        </div>

        {renderLinks()}

        <div className="p-4 border-t border-[#00D9FF]/15 space-y-3">
          <div className="rounded-xl bg-[#111C30]/75 border border-[#00D9FF]/15 px-3 py-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#94A3B8] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#00D9FF]" />
                Core Status
              </span>
              <span
                className={`inline-flex items-center gap-1 font-mono ${
                  systemStatus.databaseConnected ? 'text-[#22C55E]' : 'text-amber-400'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    systemStatus.databaseConnected ? 'bg-[#22C55E]' : 'bg-amber-400'
                  }`}
                />
                {systemStatus.databaseConnected ? 'ONLINE' : 'DEGRADED'}
              </span>
            </div>
            {!systemStatus.reachable ? (
              <p className="mt-1 text-[11px] text-red-300">
                Backend unreachable on port 5000. Start backend server.
              </p>
            ) : (
              !systemStatus.openaiConfigured && (
                <p className="mt-1 text-[11px] text-amber-300">
                  OpenAI API key not set in backend/.env
                </p>
              )
            )}
          </div>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{user?.name}</p>
              <p className="text-xs text-[#94A3B8] truncate">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Log out"
              aria-label="Log out"
              className="p-2 rounded-lg text-[#94A3B8] hover:text-red-400 hover:bg-red-500/10 transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="lg:hidden fixed top-0 inset-x-0 z-30 h-14 bg-[#0D1424]/95 backdrop-blur-xl border-b border-[#00D9FF]/15 flex items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#00D9FF]/20 border border-[#00D9FF]/50 flex items-center justify-center">
            <span className="font-display font-bold text-xs text-[#00D9FF]">P</span>
          </div>
          <span className="font-display font-bold tracking-wide text-sm">Personal Assistant</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          className="p-2 rounded-lg text-[#94A3B8] hover:text-white"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 w-72 max-w-[85vw] bg-[#0D1424] border-r border-[#00D9FF]/20 flex flex-col h-full">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#00D9FF]/15">
              <span className="font-display font-bold tracking-wide text-[#00D9FF]">Personal Assistant</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="p-1.5 text-[#94A3B8] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderLinks(() => setMobileOpen(false))}
            <div className="p-4 border-t border-[#00D9FF]/15 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{user?.name}</p>
                <p className="text-xs text-[#94A3B8] truncate">{user?.email}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="jarvis-btn-secondary px-3 py-1.5 text-xs"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="relative z-10 flex-1 lg:pl-64 pt-14 lg:pt-0 min-h-screen flex flex-col">
        <div className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
          <Outlet />
        </div>
      </main>
      <AlarmMonitor />
    </div>
  );
}

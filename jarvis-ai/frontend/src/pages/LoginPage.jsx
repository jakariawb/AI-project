import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Lock, Mail, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';
import JarvisOrb from '../components/JarvisOrb';

export default function LoginPage() {
  const { login, loginWithGoogle } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const redirectAfterLogin = () => {
    const from = location.state?.from;
    const target = from?.pathname ? `${from.pathname}${from.search || ''}` : '/dashboard';
    navigate(target, { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);

    try {
      await login({ email, password });
      showToast('Welcome back. Personal Assistant systems online.', 'success');
      redirectAfterLogin();
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to log in.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (submitting) return;
    setError('');
    setSubmitting(true);

    try {
      await loginWithGoogle();
      showToast('Signed in with Google. Personal Assistant online.', 'success');
      redirectAfterLogin();
    } catch (err) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setError(getErrorMessage(err, 'Google Sign-In failed.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070B14] hud-grid-bg flex items-center justify-center p-4">
      <div className="jarvis-glass w-full max-w-md rounded-2xl p-6 sm:p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center mb-6">
          <JarvisOrb state={submitting ? 'thinking' : 'idle'} size="sm" />
          <h1 className="mt-4 font-display text-2xl font-bold tracking-wide text-white">
            Personal Assistant
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Sign in with Firebase or email to access your workspace
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={submitting}
          onClick={handleGoogleLogin}
          className="jarvis-btn-secondary w-full py-2.5 mb-4"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.4c-.2 1.2-1.4 3.6-5.4 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
            />
          </svg>
          Continue with Google
        </button>

        <div className="relative flex items-center justify-center my-4">
          <div className="border-t border-white/10 w-full" />
          <span className="bg-[#0D1424] px-3 text-[11px] font-mono uppercase text-[#94A3B8]">
            or email
          </span>
          <div className="border-t border-white/10 w-full" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="jarvis-input pl-10"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="password" className="block text-xs font-medium text-[#94A3B8]">
                Password
              </label>
              <Link
                to="/forgot-password"
                state={{ email }}
                className="text-xs text-[#00D9FF] hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="jarvis-input pl-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label="Toggle password visibility"
                className="absolute right-3 top-2.5 text-[#94A3B8] hover:text-white"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button type="submit" disabled={submitting} className="jarvis-btn-primary w-full py-3">
            {submitting ? 'Authenticating...' : 'Initialize Session'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#94A3B8]">
          New here?{' '}
          <Link to="/register" className="text-[#00D9FF] hover:underline font-medium">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}

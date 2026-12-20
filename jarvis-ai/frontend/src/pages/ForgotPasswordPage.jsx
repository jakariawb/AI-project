import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Mail, ArrowLeft, Send, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import JarvisOrb from '../components/JarvisOrb';

const mapResetError = (err) => {
  const code = err?.code || '';
  if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
  if (code === 'auth/user-not-found') return 'No Firebase account was found with this email.';
  if (code === 'auth/too-many-requests') {
    return 'Too many reset attempts. Please wait a few minutes and try again.';
  }
  return err?.message || 'Could not send password reset email.';
};

export default function ForgotPasswordPage() {
  const { resetPassword } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();

  const [email, setEmail] = useState(location.state?.email || '');
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);

    try {
      await resetPassword(email);
      const clean = email.trim();
      setSentTo(clean);
      showToast('Password reset email sent!', 'success');
    } catch (err) {
      setError(mapResetError(err));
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
            Reset Password
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Enter your email to receive a Firebase password reset link
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {sentTo ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 p-4 text-sm text-emerald-100 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#22C55E] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">Reset Link Sent</p>
                <p className="text-xs text-emerald-100/85">
                  We sent a password reset link to <span className="font-mono">{sentTo}</span>.
                  Please check your Inbox and Spam folder. (If you normally use Google Sign-In, use{' '}
                  <strong>Continue with Google</strong> on the login page.)
                </p>
              </div>
            </div>

            <Link to="/login" className="jarvis-btn-primary w-full py-3">
              <ArrowLeft className="w-4 h-4" />
              Back to Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="reset-email" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="jarvis-input pl-10"
                />
              </div>
            </div>

            <button type="submit" disabled={submitting} className="jarvis-btn-primary w-full py-3">
              <Send className="w-4 h-4" />
              {submitting ? 'Sending Reset Link...' : 'Send Password Reset Email'}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-[#94A3B8]">
          Remember your password?{' '}
          <Link to="/login" className="text-[#00D9FF] hover:underline font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

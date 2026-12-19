import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Mail, Lock, Globe, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';
import JarvisOrb from '../components/JarvisOrb';

export default function RegisterPage() {
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('Bangla & English');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);

    try {
      await register({ name, email, password, preferredLanguage });
      showToast('Account initialized. Welcome to J.A.R.V.I.S.', 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(getErrorMessage(err, 'Registration failed.'));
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
            Create JARVIS Profile
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Set up your secure personal AI assistant
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="name" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Full Name
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
              <input
                id="name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jakaria"
                className="jarvis-input pl-10"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
              <input
                id="reg-email"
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
            <label htmlFor="reg-password" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Password (8+ chars, letters & numbers)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
              <input
                id="reg-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="jarvis-input pl-10"
              />
            </div>
          </div>

          <div>
            <label htmlFor="lang" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Preferred Language
            </label>
            <div className="relative">
              <Globe className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
              <select
                id="lang"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                className="jarvis-input pl-10"
              >
                <option value="Bangla & English">Bangla & English (Bilingual)</option>
                <option value="Bangla">Bangla (বাংলা)</option>
                <option value="English">English</option>
              </select>
            </div>
          </div>

          <button type="submit" disabled={submitting} className="jarvis-btn-primary w-full py-3">
            {submitting ? 'Creating Account...' : 'Create Account'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#94A3B8]">
          Already registered?{' '}
          <Link to="/login" className="text-[#00D9FF] hover:underline font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

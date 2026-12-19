import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import JarvisOrb from '../components/JarvisOrb';

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#070B14] flex flex-col items-center justify-center gap-4">
        <JarvisOrb state="thinking" size="md" />
        <p className="font-mono text-xs tracking-widest text-[#00D9FF]">AUTHENTICATING NEURAL LINK...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}

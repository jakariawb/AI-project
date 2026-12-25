import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authService } from '../services/jarvisApi';
import {
  firebaseAuth,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  signOut,
} from '../config/firebase';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await authService.me();
      setUser(data.user);
      return data.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const handleUnauthorized = () => setUser(null);
    window.addEventListener('jarvis:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('jarvis:unauthorized', handleUnauthorized);
  }, []);

  const loginWithGoogle = async () => {
    const credential = await signInWithPopup(firebaseAuth, googleProvider);
    const idToken = await credential.user.getIdToken();
    const data = await authService.firebaseLogin({ idToken });
    setUser(data.user);
    return data.user;
  };

  const login = async ({ email, password }) => {
    try {
      const credential = await signInWithEmailAndPassword(firebaseAuth, email, password);
      const idToken = await credential.user.getIdToken();
      const data = await authService.firebaseLogin({ idToken });
      setUser(data.user);
      return data.user;
    } catch (fbErr) {
      // Fall back to existing local MongoDB credentials if account was registered locally
      const code = fbErr?.code || '';
      if (
        code === 'auth/user-not-found' ||
        code === 'auth/invalid-credential' ||
        code === 'auth/operation-not-allowed' ||
        code === 'auth/wrong-password'
      ) {
        try {
          const data = await authService.login({ email, password });
          setUser(data.user);
          return data.user;
        } catch (localErr) {
          // If backend returned 401 and Firebase had already rejected the credentials, keep clear message
          if (localErr?.response?.status === 401 && localErr?.response?.data?.message) {
            throw localErr;
          }
          throw localErr;
        }
      }
      throw fbErr;
    }
  };

  const register = async ({ name, email, password, preferredLanguage }) => {
    try {
      const credential = await createUserWithEmailAndPassword(firebaseAuth, email, password);
      if (name) {
        await updateProfile(credential.user, { displayName: name }).catch(() => {});
      }
      const idToken = await credential.user.getIdToken();
      const data = await authService.firebaseLogin({ idToken, name, preferredLanguage });
      setUser(data.user);
      return data.user;
    } catch (fbErr) {
      if (fbErr?.code === 'auth/operation-not-allowed') {
        const data = await authService.register({ name, email, password, preferredLanguage });
        setUser(data.user);
        return data.user;
      }
      throw fbErr;
    }
  };

  const resetPassword = async (email) => {
    const cleanEmail = String(email || '').trim();
    if (!cleanEmail) {
      throw new Error('Please enter your email address.');
    }
    await sendPasswordResetEmail(firebaseAuth, cleanEmail);
  };

  const logout = async () => {
    try {
      await authService.logout();
      await signOut(firebaseAuth).catch(() => {});
    } finally {
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        login,
        loginWithGoogle,
        register,
        resetPassword,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};

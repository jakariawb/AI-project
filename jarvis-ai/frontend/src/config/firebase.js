import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyBqSGRoJLcghkdpENz_k44GJQ_XWx9kfNM',
  authDomain: 'ai-personal-assistant-ae127.firebaseapp.com',
  projectId: 'ai-personal-assistant-ae127',
  storageBucket: 'ai-personal-assistant-ae127.firebasestorage.app',
  messagingSenderId: '20413407102',
  appId: '1:20413407102:web:fb94e3562797cadc071d2f',
  measurementId: 'G-VVLY9F5VN5',
};

const firebaseApp = initializeApp(firebaseConfig);
const firebaseAuth = getAuth(firebaseApp);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Initialize Analytics safely only in supported browser environments
if (typeof window !== 'undefined') {
  isSupported()
    .then((supported) => {
      if (supported) getAnalytics(firebaseApp);
    })
    .catch(() => {});
}

const connectGmailWithGooglePopup = async () => {
  const gmailProvider = new GoogleAuthProvider();
  gmailProvider.addScope('https://www.googleapis.com/auth/gmail.send');
  gmailProvider.setCustomParameters({ prompt: 'consent', access_type: 'online' });
  const result = await signInWithPopup(firebaseAuth, gmailProvider);
  const cred = GoogleAuthProvider.credentialFromResult(result);
  return {
    email: result.user?.email || '',
    displayName: result.user?.displayName || '',
    accessToken: cred?.accessToken || '',
  };
};

export {
  firebaseApp,
  firebaseAuth,
  googleProvider,
  connectGmailWithGooglePopup,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  signOut,
};

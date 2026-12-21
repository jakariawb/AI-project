import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import MainLayout from '../layouts/MainLayout';
import LoginPage from '../pages/LoginPage';
import RegisterPage from '../pages/RegisterPage';
import ForgotPasswordPage from '../pages/ForgotPasswordPage';
import DashboardPage from '../pages/DashboardPage';
import ChatPage from '../pages/ChatPage';
import VoicePage from '../pages/VoicePage';
import VoiceToPhonePage from '../pages/VoiceToPhonePage';
import EmailAutomationPage from '../pages/EmailAutomationPage';
import MemoryPage from '../pages/MemoryPage';
import ProductivityPage from '../pages/ProductivityPage';
import CodingPage from '../pages/CodingPage';
import FilesPage from '../pages/FilesPage';
import SearchPage from '../pages/SearchPage';
import SettingsPage from '../pages/SettingsPage';
import PhoneAlarmPage from '../pages/PhoneAlarmPage';

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/phone-alarm" element={<PhoneAlarmPage />} />

      <Route
        element={
          <ProtectedRoute>
            <MainLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/voice" element={<VoicePage />} />
        <Route path="/voice-phone" element={<VoiceToPhonePage />} />
        <Route path="/email" element={<EmailAutomationPage />} />
        <Route path="/memory" element={<MemoryPage />} />
        <Route path="/productivity" element={<ProductivityPage />} />
        <Route path="/coding" element={<CodingPage />} />
        <Route path="/files" element={<FilesPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

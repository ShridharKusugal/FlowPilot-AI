import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, Link } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { DataProvider } from './context/DataContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LoginPage } from './components/LoginPage.tsx';
import { RegisterPage } from './pages/RegisterPage.tsx';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.tsx';
import { ResetPasswordPage } from './pages/ResetPasswordPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { AppShell, ALL_NAV_ROLES } from './components/AppShell.tsx';
import { OverviewPage } from './pages/OverviewPage.tsx';
import { RequestCentrePage } from './pages/RequestCentrePage.tsx';
import { WorkflowCentrePage } from './pages/WorkflowCentrePage.tsx';
import { MyTasksPage } from './pages/MyTasksPage.tsx';
import { ApprovalCentrePage } from './pages/ApprovalCentrePage.tsx';
import { DepartmentOpsPage } from './pages/DepartmentOpsPage.tsx';
import { AiIntelligencePage } from './pages/AiIntelligencePage.tsx';
import { PolicyCentrePage } from './pages/PolicyCentrePage.tsx';
import { VendorManagementPage } from './pages/VendorManagementPage.tsx';
import { ExecutionHistoryPage } from './pages/ExecutionHistoryPage.tsx';
import { ProcessIntelligencePage } from './pages/ProcessIntelligencePage.tsx';
import { ReportsAnalyticsPage } from './pages/ReportsAnalyticsPage.tsx';
import { UserManagementPage } from './pages/UserManagementPage.tsx';
import { SystemSettingsPage } from './pages/SystemSettingsPage.tsx';
import { ROLE_LABELS, type UserRole } from './types/domain.ts';

function RequireRole({ roles, children }: { roles: UserRole[]; children: React.ReactNode }) {
  const { activeRole } = useAuth();
  if (!roles.includes(activeRole)) {
    return (
      <div className="max-w-lg mx-auto mt-14 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-8 text-center">
        <div className="w-10 h-10 rounded-md bg-[#E5EAF0] text-[#344B68] flex items-center justify-center mx-auto mb-3">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <h2 className="text-[18px] font-semibold text-[#17263C]">Access restricted</h2>
        <p className="text-[15px] text-[#596779] mt-1.5">
          Your current role (<strong className="text-[#202B3A]">{ROLE_LABELS[activeRole]}</strong>) does not have permission to view this section.
        </p>
        <Link
          to="/"
          className="inline-flex items-center justify-center mt-5 rounded-md bg-[#344B68] px-4 py-2 text-[14px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] transition-colors"
        >
          Return to Overview
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}

function AppRoutes() {
  const { authReady, profile } = useAuth();
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('flowpilot-theme-v2') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('flowpilot-theme-v2', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const toggleDarkMode = () => setDarkMode((d) => !d);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3F5F8] text-[#202B3A]">
        <div className="flex items-center gap-2.5 text-[15px] font-medium">
          <Loader2 className="w-4 h-4 animate-spin text-[#344B68]" />
          <span>Loading FlowPilot AI...</span>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <DataProvider>
      <Routes>
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="/register" element={<Navigate to="/" replace />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route element={<AppShell darkMode={darkMode} toggleDarkMode={toggleDarkMode} />}>
          <Route index element={<OverviewPage />} />
          <Route path="/requests" element={<RequestCentrePage />} />
          <Route path="/workflows" element={<WorkflowCentrePage />} />
          <Route path="/workflows/:workflowId" element={<WorkflowCentrePage />} />
          <Route path="/my-tasks" element={<MyTasksPage />} />
          <Route
            path="/approvals"
            element={
              <RequireRole roles={ALL_NAV_ROLES['/approvals']}>
                <ApprovalCentrePage />
              </RequireRole>
            }
          />
          <Route
            path="/departments"
            element={
              <RequireRole roles={ALL_NAV_ROLES['/departments']}>
                <DepartmentOpsPage />
              </RequireRole>
            }
          />
          <Route
            path="/ai-intelligence"
            element={
              <RequireRole roles={ALL_NAV_ROLES['/ai-intelligence']}>
                <AiIntelligencePage />
              </RequireRole>
            }
          />
          <Route
            path="/policies"
            element={
              <RequireRole roles={ALL_NAV_ROLES['/policies']}>
                <PolicyCentrePage />
              </RequireRole>
            }
          />
          <Route
            path="/vendors"
            element={
              <RequireRole roles={ALL_NAV_ROLES['/vendors']}>
                <VendorManagementPage />
              </RequireRole>
            }
          />
          <Route path="/history" element={<ExecutionHistoryPage />} />
          <Route
            path="/intelligence"
            element={
              <RequireRole roles={ALL_NAV_ROLES['/intelligence']}>
                <ProcessIntelligencePage />
              </RequireRole>
            }
          />
          <Route
            path="/reports"
            element={
              <RequireRole roles={ALL_NAV_ROLES['/reports']}>
                <ReportsAnalyticsPage />
              </RequireRole>
            }
          />
          <Route
            path="/users"
            element={
              <RequireRole roles={ALL_NAV_ROLES['/users']}>
                <UserManagementPage />
              </RequireRole>
            }
          />
          <Route
            path="/settings"
            element={
              <RequireRole roles={ALL_NAV_ROLES['/settings']}>
                <SystemSettingsPage darkMode={darkMode} toggleDarkMode={toggleDarkMode} />
              </RequireRole>
            }
          />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </DataProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}

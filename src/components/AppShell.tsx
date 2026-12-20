import React, { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileText,
  FlaskConical,
  GitBranch,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Sun,
  UserCheck,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useWorkspace } from '../context/DataContext.tsx';
import { ROLE_LABELS, type UserRole } from '../types/domain.ts';
import { Modal } from './ui/Primitives.tsx';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  roles?: UserRole[];
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

export const ALL_NAV_ROLES: Record<string, UserRole[]> = {
  '/approvals': ['department_manager', 'finance_manager', 'procurement_officer', 'director', 'administrator'],
  '/departments': ['department_manager', 'finance_manager', 'procurement_officer', 'director', 'administrator'],
  '/ai-intelligence': ['employee', 'department_manager', 'finance_manager', 'procurement_officer', 'director', 'administrator'],
  '/policies': ['finance_manager', 'procurement_officer', 'director', 'administrator'],
  '/vendors': ['procurement_officer', 'finance_manager', 'director', 'administrator'],
  '/intelligence': ['department_manager', 'finance_manager', 'director', 'administrator'],
  '/reports': ['department_manager', 'finance_manager', 'procurement_officer', 'director', 'administrator'],
  '/users': ['administrator'],
  '/settings': ['administrator'],
};

export function AppShell({
  darkMode,
  toggleDarkMode,
}: {
  darkMode: boolean;
  toggleDarkMode: () => void;
}) {
  const {
    profile,
    activeRole,
    isDemoMode,
    hasRealBackup,
    enterOrSwitchDemoMode,
    exitDemoMode,
    logout,
  } = useAuth();
  const { data, selectedOrg, setSelectedOrg, markNotificationRead, markAllNotificationsRead } = useWorkspace();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const navigate = useNavigate();
  const location = useLocation();

  const pendingApprovalsCount = data.approvals.filter((a) => a.status === 'pending').length;
  const unreadNotifs = data.notifications.filter((n) => !n.read);

  const navGroups: NavGroup[] = [
    {
      label: 'Operations',
      items: [
        { to: '/', label: 'Overview', icon: LayoutDashboard },
        { to: '/requests', label: 'Request Centre', icon: FileText },
        { to: '/workflows', label: 'Workflow Centre', icon: GitBranch },
        { to: '/my-tasks', label: 'My Tasks', icon: CheckSquare },
        { to: '/approvals', label: 'Approval Centre', icon: UserCheck, badge: pendingApprovalsCount, roles: ALL_NAV_ROLES['/approvals'] },
        { to: '/departments', label: 'Department Operations', icon: Building2, roles: ALL_NAV_ROLES['/departments'] },
      ],
    },
    {
      label: 'Intelligence & Governance',
      items: [
        { to: '/ai-intelligence', label: 'AI Intelligence Centre', icon: Cpu, roles: ALL_NAV_ROLES['/ai-intelligence'] },
        { to: '/policies', label: 'Policy Centre', icon: ShieldCheck, roles: ALL_NAV_ROLES['/policies'] },
        { to: '/vendors', label: 'Vendor Management', icon: Store, roles: ALL_NAV_ROLES['/vendors'] },
        { to: '/history', label: 'Execution History', icon: History },
        { to: '/intelligence', label: 'Process Intelligence', icon: Activity, roles: ALL_NAV_ROLES['/intelligence'] },
        { to: '/reports', label: 'Reports & Analytics', icon: BarChart3, roles: ALL_NAV_ROLES['/reports'] },
      ],
    },
    {
      label: 'Administration',
      items: [
        { to: '/users', label: 'User Management', icon: Users, roles: ALL_NAV_ROLES['/users'] },
        { to: '/settings', label: 'System Settings', icon: Settings, roles: ALL_NAV_ROLES['/settings'] },
      ],
    },
  ];

  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.roles || item.roles.includes(activeRole)),
    }))
    .filter((group) => group.items.length > 0);

  const allVisibleItems = visibleGroups.flatMap((g) => g.items);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { requests: [], policies: [], vendors: [] };
    return {
      requests: data.requests
        .filter((r) => r.requestNumber.toLowerCase().includes(q) || r.title.toLowerCase().includes(q) || (r.departmentName || '').toLowerCase().includes(q))
        .slice(0, 5),
      policies: data.policies
        .filter((p) => p.code.toLowerCase().includes(q) || p.title.toLowerCase().includes(q))
        .slice(0, 4),
      vendors: data.vendors
        .filter((v) => v.name.toLowerCase().includes(q) || v.code.toLowerCase().includes(q))
        .slice(0, 4),
    };
  }, [searchQuery, data.requests, data.policies, data.vendors]);

  const currentNavLabel =
    allVisibleItems.find((n) => (n.to === '/' ? location.pathname === '/' : location.pathname.startsWith(n.to)))?.label ||
    (location.pathname.startsWith('/profile') ? 'My Profile' : 'Overview');

  const handleDemoSwitch = async (role: UserRole) => {
    setDemoBusy(true);
    try {
      await enterOrSwitchDemoMode(role);
      setDemoMenuOpen(false);
    } finally {
      setDemoBusy(false);
    }
  };

  const handleExitDemo = async () => {
    await exitDemoMode();
    setDemoMenuOpen(false);
    if (!hasRealBackup) navigate('/login', { replace: true });
  };

  const userInitials = (profile?.displayName || 'FP')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const renderSidebarLinks = (isCollapsedView: boolean, onNavigate?: () => void) => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Primary navigation">
      {visibleGroups.map((group) => (
        <div key={group.label}>
          {!isCollapsedView && (
            <p className="px-2.5 mb-1.5 text-[12px] font-semibold tracking-[0.04em] uppercase text-[#93A4BA]">
              {group.label}
            </p>
          )}
          <div className="space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={onNavigate}
                  title={isCollapsedView ? item.label : undefined}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-md text-[15px] transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#344B68] text-[#FFFFFF] font-semibold'
                        : 'text-[#DCE5F0] font-medium hover:bg-[#1E304B] hover:text-[#FFFFFF]'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={`w-[18px] h-[18px] shrink-0 ${
                          isActive ? 'text-[#FFFFFF]' : 'text-[#9FB1C8]'
                        }`}
                      />
                      {!isCollapsedView && <span className="truncate flex-1">{item.label}</span>}
                      {!isCollapsedView && item.badge && item.badge > 0 ? (
                        <span
                          className={`font-mono tabular-nums text-[12px] font-semibold px-1.5 py-0.5 rounded ${
                            isActive
                              ? 'bg-[#17263C] text-[#FFFFFF]'
                              : 'bg-[#243754] text-[#E5EAF0]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      ) : null}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F3F5F8] text-[#202B3A]">
      {/* Desktop Deep Navy Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-[#111C2D] border-r border-[#1F314A] sticky top-0 h-screen transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[268px]'
        }`}
      >
        {/* Brand Header */}
        <div className="h-[68px] flex items-center justify-between px-4 bg-[#111C2D] border-b border-[#1F314A] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-md bg-[#344B68] flex items-center justify-center shrink-0">
              <GitBranch className="w-[19px] h-[19px] text-[#FFFFFF]" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <span className="block text-[16px] font-bold tracking-[-0.01em] text-[#FFFFFF] whitespace-nowrap truncate leading-tight">
                  FlowPilot AI
                </span>
                <span className="block text-[13px] text-[#9FB1C8] truncate leading-tight mt-0.5">
                  {selectedOrg}
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-md text-[#9FB1C8] hover:text-[#FFFFFF] hover:bg-[#1E304B] transition-colors cursor-pointer shrink-0"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {renderSidebarLinks(collapsed)}

        {/* Sidebar Account Footer */}
        <div className="border-t border-[#1F314A] p-3 shrink-0 bg-[#111C2D]">
          {!collapsed ? (
            <div className="flex items-center justify-between gap-2">
              <Link
                to="/profile"
                className="flex items-center gap-2.5 min-w-0 flex-1 rounded-md hover:bg-[#1E304B] px-1.5 py-1.5 transition-colors"
              >
                <div className="w-9 h-9 rounded-md bg-[#344B68] text-[#FFFFFF] text-[14px] font-semibold flex items-center justify-center shrink-0">
                  {userInitials}
                </div>
                <div className="min-w-0">
                  <p className="text-[14px] font-medium text-[#FFFFFF] truncate">
                    {profile?.displayName}
                  </p>
                  <p className="text-[13px] text-[#9FB1C8] truncate">
                    {ROLE_LABELS[activeRole]}
                    {isDemoMode ? ' (Demo)' : ''}
                  </p>
                </div>
              </Link>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/login', { replace: true });
                }}
                className="p-2 rounded-md text-[#9FB1C8] hover:text-[#FFFFFF] hover:bg-[#1E304B] shrink-0 transition-colors cursor-pointer"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/login', { replace: true });
              }}
              className="w-full flex justify-center p-2 rounded-md text-[#9FB1C8] hover:text-[#FFFFFF] hover:bg-[#1E304B] transition-colors cursor-pointer"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="absolute inset-0 bg-[#111C2D]/50" onClick={() => setMobileOpen(false)} />
          <div className="relative w-[276px] max-w-[84vw] bg-[#111C2D] h-full flex flex-col border-r border-[#1F314A]">
            <div className="h-[64px] flex items-center justify-between px-4 bg-[#111C2D] border-b border-[#1F314A]">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-md bg-[#344B68] flex items-center justify-center">
                  <GitBranch className="w-[17px] h-[17px] text-[#FFFFFF]" />
                </div>
                <div>
                  <span className="block text-[16px] font-bold text-[#FFFFFF]">FlowPilot AI</span>
                  <span className="block text-[13px] text-[#9FB1C8]">{selectedOrg}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-md text-[#9FB1C8] hover:text-[#FFFFFF] hover:bg-[#1E304B]"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderSidebarLinks(false, () => setMobileOpen(false))}
            <div className="p-3 border-t border-[#1F314A]">
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/login', { replace: true });
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-[14px] font-medium text-[#DCE5F0] hover:bg-[#1E304B] hover:text-[#FFFFFF] rounded-md cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-[#9FB1C8]" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Pane */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Demo Mode Banner */}
        {isDemoMode && (
          <div className="bg-[#E5EAF0] border-b border-[#DCE2E9]">
            <div className="max-w-[1360px] w-full mx-auto px-5 sm:px-8 py-2 flex items-center justify-between gap-3 text-[13px] text-[#17263C]">
              <div className="flex items-center gap-2 min-w-0">
                <FlaskConical className="w-4 h-4 text-[#344B68] shrink-0" />
                <span className="truncate">
                  <strong>Demo Mode simulation</strong> — Viewing as {profile?.displayName} ({ROLE_LABELS[activeRole]}). Real account permissions are unchanged.
                </span>
              </div>
              <button
                type="button"
                onClick={handleExitDemo}
                className="shrink-0 font-semibold text-[#344B68] hover:text-[#17263C] underline cursor-pointer whitespace-nowrap"
              >
                {hasRealBackup ? 'Return to my account' : 'Exit Demo'}
              </button>
            </div>
          </div>
        )}

        {/* Top Bar */}
        <header className="h-[64px] sticky top-0 z-30 border-b border-[#DCE2E9] bg-[#FFFFFF]">
          <div className="h-full max-w-[1360px] w-full mx-auto px-5 sm:px-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 -ml-2 rounded-md text-[#596779] hover:text-[#17263C] hover:bg-[#EDF1F5]"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="hidden sm:flex items-center gap-2 text-[15px] text-[#596779] whitespace-nowrap min-w-0">
                <select
                  value={selectedOrg}
                  onChange={(e) => setSelectedOrg(e.target.value)}
                  aria-label="Organisation selector"
                  className="bg-transparent font-semibold text-[#17263C] focus:outline-none cursor-pointer"
                >
                  <option value="TechNova Solutions">TechNova Solutions</option>
                  <option value="TechNova Global Ops">TechNova Global Ops</option>
                </select>
                <span aria-hidden="true" className="text-[#9BA8B8]">/</span>
                <span className="text-[#596779] font-medium truncate">
                  {currentNavLabel}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Global Search Trigger */}
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-[#DCE2E9] bg-[#F3F5F8] text-[14px] text-[#596779] hover:text-[#17263C] hover:bg-[#EDF1F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-4 h-4 text-[#526780]" />
                <span className="hidden md:inline">Search workspace</span>
              </button>

              {/* Demo Mode Switcher */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setDemoMenuOpen((o) => !o);
                    setNotifOpen(false);
                    setProfileMenuOpen(false);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isDemoMode
                      ? 'border-[#344B68] bg-[#E5EAF0] text-[#17263C]'
                      : 'border-[#DCE2E9] bg-[#FFFFFF] text-[#596779] hover:bg-[#EDF1F5] hover:text-[#17263C]'
                  }`}
                  title="Preview workspace as another role without changing real permissions"
                >
                  <FlaskConical className="w-4 h-4" />
                  <span className="hidden sm:inline">Demo Mode</span>
                </button>

                {demoMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setDemoMenuOpen(false)} />
                    <div className="absolute right-0 mt-2 w-72 z-40 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] shadow-lg p-2">
                      <div className="px-2.5 py-2 border-b border-[#DCE2E9] mb-1">
                        <p className="text-[14px] font-semibold text-[#17263C]">Demo Role Simulation</p>
                        <p className="text-[13px] text-[#596779] mt-0.5 leading-snug">
                          Switches to isolated demo accounts. Real permissions are unchanged.
                        </p>
                      </div>
                      <div className="space-y-0.5">
                        {(Object.keys(ROLE_LABELS) as UserRole[]).map((role) => {
                          const isCurrentDemo = isDemoMode && activeRole === role;
                          return (
                            <button
                              key={role}
                              type="button"
                              disabled={demoBusy}
                              onClick={() => handleDemoSwitch(role)}
                              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[14px] text-left transition-colors cursor-pointer ${
                                isCurrentDemo
                                  ? 'bg-[#E5EAF0] text-[#17263C] font-semibold'
                                  : 'text-[#202B3A] hover:bg-[#EDF1F5]'
                              }`}
                            >
                              <span>{ROLE_LABELS[role]}</span>
                              {isCurrentDemo && <span className="text-[12px] text-[#344B68]">Active</span>}
                            </button>
                          );
                        })}
                      </div>
                      {isDemoMode && (
                        <div className="pt-1.5 mt-1.5 border-t border-[#DCE2E9]">
                          <button
                            type="button"
                            onClick={handleExitDemo}
                            className="w-full px-2.5 py-2 rounded-md text-[14px] font-medium text-[#344B68] hover:bg-[#EDF1F5] text-left cursor-pointer"
                          >
                            {hasRealBackup ? 'Exit Demo & restore real account' : 'Exit Demo Mode'}
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Theme Toggle */}
              <button
                type="button"
                onClick={toggleDarkMode}
                className="p-2 rounded-md text-[#596779] hover:bg-[#EDF1F5] hover:text-[#17263C] transition-colors cursor-pointer"
                aria-label="Toggle theme"
                title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {darkMode ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
              </button>

              {/* Notifications */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((o) => !o);
                    setDemoMenuOpen(false);
                    setProfileMenuOpen(false);
                  }}
                  className="relative p-2 rounded-md text-[#596779] hover:bg-[#EDF1F5] hover:text-[#17263C] transition-colors cursor-pointer"
                  aria-label="Notifications"
                >
                  <Bell className="w-[18px] h-[18px]" />
                  {unreadNotifs.length > 0 && (
                    <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#344B68] text-[#FFFFFF] text-[11px] font-semibold flex items-center justify-center tabular-nums">
                      {unreadNotifs.length > 9 ? '9+' : unreadNotifs.length}
                    </span>
                  )}
                </button>
                {notifOpen && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setNotifOpen(false)} />
                    <div className="absolute right-0 mt-2 w-80 sm:w-96 z-40 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] shadow-lg overflow-hidden">
                      <div className="flex items-center justify-between px-4 py-3 border-b border-[#DCE2E9]">
                        <span className="text-[15px] font-semibold text-[#17263C]">Notifications</span>
                        {unreadNotifs.length > 0 && (
                          <button
                            type="button"
                            onClick={markAllNotificationsRead}
                            className="text-[13px] font-medium text-[#344B68] hover:text-[#17263C] hover:underline cursor-pointer"
                          >
                            Mark all read
                          </button>
                        )}
                      </div>
                      <div className="max-h-80 overflow-y-auto divide-y divide-[#DCE2E9]">
                        {data.notifications.length === 0 ? (
                          <p className="text-[14px] text-[#748194] text-center py-8">
                            No notifications right now.
                          </p>
                        ) : (
                          data.notifications.slice(0, 12).map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                markNotificationRead(n.id);
                                setNotifOpen(false);
                                if (n.workflowId) navigate(`/workflows/${n.workflowId}`);
                                else if (n.requestId) navigate('/requests');
                              }}
                              className={`w-full text-left px-4 py-3 hover:bg-[#EDF1F5] transition-colors cursor-pointer ${
                                !n.read ? 'bg-[#F3F5F8]' : 'bg-[#FFFFFF]'
                              }`}
                            >
                              <p className="text-[14px] font-semibold text-[#17263C]">{n.title}</p>
                              <p className="text-[13px] text-[#596779] mt-0.5 line-clamp-2">{n.message}</p>
                              <p className="text-[12px] font-mono tabular-nums text-[#748194] mt-1">
                                {new Date(n.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                              </p>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Account Profile Menu */}
              <div className="relative pl-2 border-l border-[#DCE2E9]">
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen((o) => !o);
                    setNotifOpen(false);
                    setDemoMenuOpen(false);
                  }}
                  className="flex items-center gap-2.5 px-2 py-1 rounded-md hover:bg-[#EDF1F5] transition-colors cursor-pointer"
                  aria-label="Account menu"
                >
                  <div className="w-8 h-8 rounded-md bg-[#17263C] text-[#FFFFFF] text-[13px] font-semibold flex items-center justify-center shrink-0">
                    {userInitials}
                  </div>
                  <div className="hidden md:block text-left leading-tight">
                    <span className="block text-[14px] font-semibold text-[#17263C] max-w-[150px] truncate">
                      {profile?.displayName}
                    </span>
                    <span className="block text-[13px] text-[#596779] max-w-[150px] truncate">
                      {ROLE_LABELS[activeRole]}
                    </span>
                  </div>
                  <ChevronDown className="hidden md:block w-4 h-4 text-[#748194]" />
                </button>

                {profileMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setProfileMenuOpen(false)} />
                    <div className="absolute right-0 mt-2 w-60 z-40 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] shadow-lg overflow-hidden">
                      <div className="px-4 py-3 border-b border-[#DCE2E9]">
                        <p className="text-[15px] font-semibold text-[#17263C] truncate">
                          {profile?.displayName}
                        </p>
                        <p className="text-[13px] text-[#596779] truncate mt-0.5">
                          {profile?.email}
                        </p>
                        <p className="text-[13px] font-medium text-[#344B68] mt-1">
                          {ROLE_LABELS[activeRole]}{isDemoMode ? ' (Demo)' : ''}
                        </p>
                      </div>
                      <div className="p-1.5 space-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            navigate('/profile');
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-[14px] font-medium text-[#202B3A] hover:bg-[#EDF1F5] cursor-pointer"
                        >
                          <UserCircle className="w-4 h-4 text-[#526780]" />
                          Profile & Security
                        </button>
                        {activeRole === 'administrator' && (
                          <button
                            type="button"
                            onClick={() => {
                              setProfileMenuOpen(false);
                              navigate('/settings');
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-[14px] font-medium text-[#202B3A] hover:bg-[#EDF1F5] cursor-pointer"
                          >
                            <Settings className="w-4 h-4 text-[#526780]" />
                            System Settings
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={toggleDarkMode}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-[14px] font-medium text-[#202B3A] hover:bg-[#EDF1F5] cursor-pointer"
                        >
                          {darkMode ? <Sun className="w-4 h-4 text-[#526780]" /> : <Moon className="w-4 h-4 text-[#526780]" />}
                          {darkMode ? 'Light appearance' : 'Dark appearance'}
                        </button>
                      </div>
                      <div className="p-1.5 border-t border-[#DCE2E9]">
                        <button
                          type="button"
                          onClick={async () => {
                            setProfileMenuOpen(false);
                            await logout();
                            navigate('/login', { replace: true });
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-[14px] font-medium text-[#9B2C2C] hover:bg-[#FDF2F2] cursor-pointer"
                        >
                          <LogOut className="w-4 h-4" />
                          Sign out
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Main Viewport Container */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-5 sm:px-8 py-7">
          <Outlet />
        </main>
      </div>

      {/* Global Search Modal */}
      <Modal
        open={searchOpen}
        onClose={() => {
          setSearchOpen(false);
          setSearchQuery('');
        }}
        title="Global Search"
        description="Search business requests, workflows, policies, and registered vendors."
        size="md"
      >
        <div className="relative mb-4">
          <Search className="w-4 h-4 text-[#748194] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Try 'laptop', 'REQ-2026', 'POL-003', or 'Apex'..."
            className="w-full pl-9 pr-3 py-2.5 text-[15px] rounded-md border border-[#DCE2E9] bg-[#FFFFFF] text-[#202B3A] placeholder:text-[#748194] focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0]"
          />
        </div>

        {!searchQuery.trim() ? (
          <p className="text-[15px] text-[#596779] py-6 text-center">
            Type to search across {data.requests.length} requests, {data.policies.length} policies, and {data.vendors.length} vendors.
          </p>
        ) : (
          <div className="space-y-5">
            {searchResults.requests.length > 0 && (
              <div>
                <p className="text-[13px] font-semibold text-[#596779] mb-2">Requests</p>
                <div className="divide-y divide-[#DCE2E9] border border-[#DCE2E9] rounded-md overflow-hidden">
                  {searchResults.requests.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery('');
                        navigate(r.workflowId ? `/workflows/${r.workflowId}` : '/requests');
                      }}
                      className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[#EDF1F5] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#17263C] truncate">{r.title}</p>
                        <p className="text-[13px] text-[#596779] font-mono">{r.requestNumber} · {r.departmentName}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {searchResults.policies.length > 0 && (
              <div>
                <p className="text-[13px] font-semibold text-[#596779] mb-2">Policies</p>
                <div className="divide-y divide-[#DCE2E9] border border-[#DCE2E9] rounded-md overflow-hidden">
                  {searchResults.policies.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery('');
                        navigate('/policies');
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-[#EDF1F5] cursor-pointer"
                    >
                      <p className="text-[15px] font-medium text-[#17263C]">{p.code} — {p.title}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {searchResults.vendors.length > 0 && (
              <div>
                <p className="text-[13px] font-semibold text-[#596779] mb-2">Vendors</p>
                <div className="divide-y divide-[#DCE2E9] border border-[#DCE2E9] rounded-md overflow-hidden">
                  {searchResults.vendors.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery('');
                        navigate('/vendors');
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-[#EDF1F5] cursor-pointer"
                    >
                      <p className="text-[15px] font-medium text-[#17263C]">{v.name}</p>
                      <p className="text-[13px] text-[#596779] font-mono">{v.code} · {v.category}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {searchResults.requests.length === 0 && searchResults.policies.length === 0 && searchResults.vendors.length === 0 && (
              <p className="text-[15px] text-[#596779] text-center py-6">No matching records found for “{searchQuery}”.</p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

import React from 'react';
import { useReLoop } from '../store/ReLoopContext';
import { AppView } from '../types';

interface AppHeaderProps {
  activeNav?: 'browse' | 'clearance' | 'my-listings' | 'requests' | 'dashboard';
}

export const AppHeader: React.FC<AppHeaderProps> = ({ activeNav }) => {
  const {
    currentView,
    navigate,
    notifications,
    currentStudent,
    browseClearanceFilter,
  } = useReLoop();

  const unreadCount = notifications.filter((n) => n.unread).length;

  const isVerified = currentStudent.verificationStatus === 'Verified';
  const isPending = currentStudent.verificationStatus === 'Pending';

  const navItems: {
    key: 'browse' | 'clearance' | 'my-listings' | 'requests' | 'dashboard';
    label: string;
    onClick: () => void;
    active: boolean;
  }[] = [
    {
      key: 'browse',
      label: 'Browse',
      onClick: () => navigate('browse', { clearanceOnly: false }),
      active:
        activeNav === 'browse' ||
        (currentView === 'browse' && !browseClearanceFilter),
    },
    {
      key: 'clearance',
      label: 'Clearance',
      onClick: () => navigate('browse', { clearanceOnly: true }),
      active:
        activeNav === 'clearance' ||
        (currentView === 'browse' && browseClearanceFilter),
    },
    {
      key: 'my-listings',
      label: 'My Listings',
      onClick: () => navigate('dashboard'),
      active: activeNav === 'my-listings',
    },
    {
      key: 'requests',
      label: 'My Requests',
      onClick: () => navigate('requests'),
      active: activeNav === 'requests' || currentView === 'requests',
    },
    {
      key: 'dashboard',
      label: 'Dashboard',
      onClick: () => navigate('dashboard'),
      active: activeNav === 'dashboard' || currentView === 'dashboard',
    },
  ];

  const renderVerificationPill = () => {
    if (isVerified) {
      return (
        <button
          type="button"
          onClick={() => navigate('auth')}
          title="View Student Verification Status"
          className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded bg-success-container text-on-success-container shrink-0 hover:opacity-90 transition-opacity duration-state-change whitespace-nowrap"
        >
          <span
            className="material-symbols-outlined material-icon-filled text-[16px]"
            aria-hidden="true"
          >
            verified
          </span>
          <span className="font-label text-label-sm whitespace-nowrap">Verified</span>
        </button>
      );
    }
    if (isPending) {
      return (
        <button
          type="button"
          onClick={() => navigate('auth')}
          className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded bg-warning-container text-on-warning-container shrink-0 hover:opacity-90 transition-opacity duration-state-change whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            pending
          </span>
          <span className="font-label text-label-sm whitespace-nowrap">Pending ID</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => navigate('auth')}
        className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-error-container text-light-on-error-container shrink-0 hover:opacity-90 transition-opacity duration-state-change whitespace-nowrap"
      >
        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
          badge
        </span>
        <span className="font-label text-label-sm whitespace-nowrap">Verify ID</span>
      </button>
    );
  };

  return (
    <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant">
      <div className="max-w-[1280px] mx-auto px-page-margin h-16 flex items-center justify-between gap-gutter-md">
        {/* Brand Mark & Campus Pilot Badge */}
        <div className="flex items-center gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={() => navigate('browse', { clearanceOnly: false })}
            className="flex items-center gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded text-left"
          >
            <span className="inline-flex items-center justify-center w-8 h-8 rounded bg-light-primary text-light-on-primary">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                recycling
              </span>
            </span>
            <span className="font-headline text-title-lg text-light-on-surface whitespace-nowrap shrink-0">
              ReLoop
            </span>
          </button>
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-light-surface-container border border-light-outline-variant text-light-on-surface-variant shrink-0">
            <span className="material-symbols-outlined text-[14px] text-light-primary" aria-hidden="true">
              apartment
            </span>
            <span className="font-label text-label-sm whitespace-nowrap">MET IOM</span>
          </span>
        </div>

        {/* Primary Navigation */}
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-gutter-md">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              className={`py-5 border-b-2 transition-colors duration-state-change shrink-0 whitespace-nowrap ${
                item.active
                  ? 'border-light-primary text-light-primary'
                  : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <span className="font-label text-label-lg whitespace-nowrap">{item.label}</span>
            </button>
          ))}
        </nav>

        {/* Global Actions */}
        <div className="flex items-center gap-gutter-sm shrink-0">
          {renderVerificationPill()}

          <button
            type="button"
            onClick={() => navigate('dashboard')}
            aria-label={`Notifications (${unreadCount} unread)`}
            className="relative inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:border-light-primary hover:text-light-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              notifications
            </span>
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-light-secondary text-light-on-secondary flex items-center justify-center">
                <span className="font-label text-label-sm tabular-nums">{unreadCount}</span>
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate(isVerified ? 'post' : 'auth')}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change shrink-0 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              add_circle
            </span>
            <span className="font-label text-label-lg whitespace-nowrap">Post Listing</span>
          </button>
        </div>
      </div>

      {/* Responsive Compact Nav Row for Tablet/Mobile */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden border-t border-light-outline-variant bg-light-surface-container-lowest px-page-margin overflow-x-auto flex items-center gap-gutter-md"
      >
        {(
          [
            { label: 'Browse', view: 'browse' as AppView, clearance: false },
            { label: 'Clearance', view: 'browse' as AppView, clearance: true },
            { label: 'My Requests', view: 'requests' as AppView },
            { label: 'Dashboard', view: 'dashboard' as AppView },
            { label: 'Verification', view: 'auth' as AppView },
            { label: 'Admin', view: 'admin' as AppView },
          ] as { label: string; view: AppView; clearance?: boolean }[]
        ).map((m) => {
          const isActive =
            m.view === 'browse'
              ? currentView === 'browse' && Boolean(m.clearance) === browseClearanceFilter
              : currentView === m.view;
          return (
            <button
              key={m.label}
              type="button"
              onClick={() => navigate(m.view, { clearanceOnly: m.clearance })}
              className={`py-2.5 border-b-2 text-label-md font-label whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-light-primary text-light-primary'
                  : 'border-transparent text-light-on-surface-variant'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
};

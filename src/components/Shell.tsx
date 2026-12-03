import { useState } from 'react';
import type { PublicUser } from '../types/reloop';

export type AppView =
  | 'browse'
  | 'detail'
  | 'auth'
  | 'post'
  | 'my-listings'
  | 'my-requests'
  | 'dashboard'
  | 'admin';

interface ShellProps {
  activeView: AppView;
  clearanceMode?: boolean;
  onNavigate: (view: AppView, opts?: { clearance?: boolean; listingId?: string }) => void;
  role: 'public' | 'student' | 'admin';
  user: PublicUser | { id: string; fullName: string; role: 'admin' } | null;
  unreadNotifications: number;
  instituteShortName: string;
  instituteName: string;
  onLogout: () => void;
  onOpenSafety: () => void;
  children: React.ReactNode;
}

export function Shell({
  activeView,
  clearanceMode = false,
  onNavigate,
  role,
  user,
  unreadNotifications,
  instituteShortName,
  instituteName,
  onLogout,
  onOpenSafety,
  children,
}: ShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const studentUser = role === 'student' && user && 'verificationStatus' in user ? user : null;

  const navLinkClass = (isActive: boolean) =>
    `py-5 border-b-2 transition-colors duration-state-change whitespace-nowrap shrink-0 font-label text-label-lg ${
      isActive
        ? 'border-light-primary text-light-primary'
        : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
    }`;

  if (role === 'admin' && activeView === 'admin') {
    return (
      <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
        <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant">
          <div className="max-w-[1280px] mx-auto px-page-margin h-16 flex items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="flex items-center gap-gutter-sm rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <span className="inline-flex items-center justify-center w-8 h-8 rounded bg-light-primary text-light-on-primary">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    admin_panel_settings
                  </span>
                </span>
                <span className="font-headline text-title-lg text-light-on-surface whitespace-nowrap">
                  ReLoop Admin
                </span>
              </button>
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-sm bg-light-surface-container border border-light-outline-variant text-light-on-surface-variant font-label text-label-sm whitespace-nowrap">
                {instituteShortName}
              </span>
            </div>

            <div className="flex items-center gap-gutter-sm shrink-0">
              <span className="hidden md:inline font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                Operator: {user?.fullName || 'MET IOM Admin'}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('browse')}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary font-label text-label-md whitespace-nowrap"
              >
                Browse Public
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-error hover:border-light-error font-label text-label-md whitespace-nowrap"
              >
                Sign Out
              </button>
            </div>
          </div>
        </header>
        <div className="flex-1">{children}</div>
        <footer className="bg-light-surface-container-lowest border-t border-light-outline-variant">
          <div className="max-w-[1280px] mx-auto px-page-margin py-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="font-label text-label-md text-light-on-surface">
                ReLoop · {instituteName}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                In-person campus handovers only · No online payments
              </span>
            </div>
            <div className="flex items-center gap-gutter-md">
              <button
                type="button"
                onClick={onOpenSafety}
                className="font-label text-label-md text-light-primary hover:underline"
              >
                Safety Guidance
              </button>
            </div>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant">
        <div className="max-w-[1280px] mx-auto px-page-margin h-16 flex items-center justify-between gap-gutter-md">
          {/* Brand */}
          <div className="flex items-center gap-gutter-sm shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('browse', { clearance: false })}
              className="flex items-center gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
            >
              <span className="inline-flex items-center justify-center w-8 h-8 rounded bg-light-primary text-light-on-primary">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  recycling
                </span>
              </span>
              <span className="font-headline text-title-lg text-light-on-surface whitespace-nowrap">
                ReLoop
              </span>
            </button>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-light-surface-container border border-light-outline-variant text-light-on-surface-variant shrink-0 whitespace-nowrap">
              <span className="material-symbols-outlined text-[14px] text-light-primary" aria-hidden="true">
                apartment
              </span>
              <span className="font-label text-label-sm">{instituteShortName}</span>
            </span>
          </div>

          {/* Primary Navigation (Desktop) */}
          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-gutter-md">
            <button
              type="button"
              onClick={() => onNavigate('browse', { clearance: false })}
              className={navLinkClass(activeView === 'browse' && !clearanceMode)}
            >
              Browse
            </button>
            <button
              type="button"
              onClick={() => onNavigate('browse', { clearance: true })}
              className={navLinkClass(activeView === 'browse' && clearanceMode)}
            >
              Clearance
            </button>
            <button
              type="button"
              onClick={() => onNavigate('my-listings')}
              className={navLinkClass(activeView === 'my-listings')}
            >
              My Listings
            </button>
            <button
              type="button"
              onClick={() => onNavigate('my-requests')}
              className={navLinkClass(activeView === 'my-requests')}
            >
              My Requests
            </button>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className={navLinkClass(activeView === 'dashboard')}
            >
              Dashboard
            </button>
          </nav>

          {/* Global Actions */}
          <div className="flex items-center gap-gutter-sm shrink-0">
            {studentUser && (
              <button
                type="button"
                onClick={() => onNavigate('auth')}
                className={`hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded shrink-0 whitespace-nowrap font-label text-label-sm ${
                  studentUser.isBlocked
                    ? 'bg-light-error-container text-light-on-error-container'
                    : studentUser.verificationStatus === 'Verified'
                    ? 'bg-success-container text-on-success-container'
                    : studentUser.verificationStatus === 'Pending'
                    ? 'bg-warning-container text-on-warning-container'
                    : 'bg-light-error-container text-light-on-error-container'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  {studentUser.isBlocked
                    ? 'block'
                    : studentUser.verificationStatus === 'Verified'
                    ? 'verified'
                    : studentUser.verificationStatus === 'Pending'
                    ? 'pending'
                    : 'badge'}
                </span>
                <span>
                  {studentUser.isBlocked ? 'Blocked' : studentUser.verificationStatus}
                </span>
              </button>
            )}

            {role === 'student' && (
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                aria-label={`Notifications (${unreadNotifications} unread)`}
                className="relative inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:border-light-primary hover:text-light-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  notifications
                </span>
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-light-secondary text-light-on-secondary flex items-center justify-center font-label text-label-sm tabular-nums">
                    {unreadNotifications}
                  </span>
                )}
              </button>
            )}

            {role === 'public' ? (
              <button
                type="button"
                onClick={() => onNavigate('auth')}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change shrink-0 whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  login
                </span>
                <span className="font-label text-label-lg">Sign In</span>
              </button>
            ) : role === 'admin' ? (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container transition-colors duration-state-change shrink-0 whitespace-nowrap font-label text-label-lg"
              >
                Admin Console
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('post')}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change shrink-0 whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  add_circle
                </span>
                <span className="font-label text-label-lg">Post Listing</span>
              </button>
            )}

            {role !== 'public' && (
              <button
                type="button"
                onClick={() => onNavigate('auth')}
                title="Account & Verification"
                aria-label="Account and Verification"
                className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors duration-state-change"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  person
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                {mobileMenuOpen ? 'close' : 'menu'}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-light-outline-variant bg-light-surface-container-lowest px-page-margin py-gutter-md flex flex-col gap-gutter-sm">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('browse', { clearance: false });
              }}
              className="text-left py-2 font-label text-label-lg text-light-on-surface"
            >
              Browse Approved
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('browse', { clearance: true });
              }}
              className="text-left py-2 font-label text-label-lg text-light-secondary"
            >
              Graduation Clearance
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('my-listings');
              }}
              className="text-left py-2 font-label text-label-lg text-light-on-surface"
            >
              My Listings
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('my-requests');
              }}
              className="text-left py-2 font-label text-label-lg text-light-on-surface"
            >
              My Requests & Handovers
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('dashboard');
              }}
              className="text-left py-2 font-label text-label-lg text-light-on-surface"
            >
              Dashboard & Notifications
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('auth');
              }}
              className="text-left py-2 font-label text-label-lg text-light-primary"
            >
              {role === 'public' ? 'Sign In / Verify Student ID' : 'Verification & Account'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('admin');
              }}
              className="text-left py-2 font-label text-label-lg text-light-on-surface-variant"
            >
              Admin Console
            </button>
          </div>
        )}
      </header>

      <div className="flex-1">{children}</div>

      <footer className="bg-light-surface-container-lowest border-t border-light-outline-variant">
        <div className="max-w-[1280px] mx-auto px-page-margin py-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface">
              ReLoop · {instituteName}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              In-person campus handovers only · No online payments
            </span>
          </div>
          <div className="flex items-center gap-gutter-md">
            <button
              type="button"
              onClick={onOpenSafety}
              className="font-label text-label-md text-light-primary hover:underline"
            >
              Safety Guidance
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
            >
              Admin Console
            </button>
            {role !== 'public' && (
              <button
                type="button"
                onClick={onLogout}
                className="font-label text-label-md text-light-error hover:underline"
              >
                Sign Out
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}

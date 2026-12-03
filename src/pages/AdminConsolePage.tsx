import { useCallback, useEffect, useState } from 'react';
import {
  apiFetch,
  fetchAuthorizedBlobUrl,
  formatCampusTime,
  formatRelativeTime,
  setAuthToken,
  type AdminOverviewResponse,
} from '../lib/api';
import { ImageWithFallback } from '../components/ImageWithFallback';

interface AdminConsolePageProps {
  role: 'public' | 'student' | 'admin';
  onAuthChanged: () => Promise<void>;
  onExitAdmin: () => void;
}

type AdminTab = 'queues' | 'students' | 'reports' | 'ledger' | 'reviews' | 'audit';

export function AdminConsolePage({ role, onAuthChanged, onExitAdmin }: AdminConsolePageProps) {
  const [adminStatus, setAdminStatus] = useState<{
    needsClaim: boolean;
    hasEnvPasscode: boolean;
  } | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('queues');
  const [includeDemo, setIncludeDemo] = useState(true);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reason prompt modal
  const [reasonModal, setReasonModal] = useState<{
    title: string;
    label: string;
    submitLabel: string;
    onSubmit: (reason: string) => Promise<void>;
  } | null>(null);
  const [reasonInput, setReasonInput] = useState('');

  // ID Evidence inspection modal
  const [evidenceModal, setEvidenceModal] = useState<{
    studentName: string;
    enrolmentNumber: string;
    imageUrl: string | null;
    loading: boolean;
  } | null>(null);

  // Category creation
  const [newCategoryName, setNewCategoryName] = useState('');

  useEffect(() => {
    if (role !== 'admin') {
      apiFetch<{ needsClaim: boolean; hasEnvPasscode: boolean }>('/api/auth/admin/status')
        .then(setAdminStatus)
        .catch(() => {});
    }
  }, [role]);

  const loadOverview = useCallback(async () => {
    if (role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AdminOverviewResponse>(
        `/api/admin/overview?includeDemo=${includeDemo ? 'true' : 'false'}`
      );
      setOverview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [role, includeDemo]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const endpoint = adminStatus?.needsClaim ? '/api/auth/admin/claim' : '/api/auth/admin/login';
      const res = await apiFetch<{ token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ password: passcodeInput }),
      });
      setAuthToken(res.token);
      setPasscodeInput('');
      await onAuthChanged();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  if (role !== 'admin') {
    return (
      <main className="flex-1 max-w-[540px] w-full mx-auto px-page-margin py-gutter-xl">
        <section className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-xl flex flex-col gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-primary text-light-on-primary">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                admin_panel_settings
              </span>
            </span>
            <div>
              <h1 className="font-headline text-headline-md text-light-on-surface">
                {adminStatus?.needsClaim
                  ? 'First-Run Admin Setup'
                  : 'ReLoop Admin Moderation Sign In'}
              </h1>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                MET Institute of Management · Restricted Operations Access
              </p>
            </div>
          </div>

          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            {adminStatus?.needsClaim
              ? 'No administrator password has been claimed yet. Choose a strong password (minimum 8 characters) to lock and initialize the Admin Moderation Console.'
              : 'Enter the administrator passcode to access student verification, listing moderation, reports, handover ledger, and audit logs.'}
          </p>

          <form onSubmit={handleAdminAuth} className="flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="admin-pass" className="font-label text-label-md text-light-on-surface">
                {adminStatus?.needsClaim ? 'Set Administrator Password' : 'Administrator Passcode'}
              </label>
              <input
                id="admin-pass"
                type="password"
                required
                minLength={adminStatus?.needsClaim ? 8 : 1}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder={adminStatus?.needsClaim ? 'Minimum 8 characters' : 'Enter admin passcode'}
                className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
              />
            </div>

            {authError && (
              <div className="p-gutter-sm rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                {authError}
              </div>
            )}

            <div className="flex items-center justify-between gap-gutter-sm">
              <button
                type="button"
                onClick={onExitAdmin}
                className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
              >
                Back to Marketplace
              </button>
              <button
                type="submit"
                disabled={authBusy}
                className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60"
              >
                {authBusy
                  ? 'Verifying...'
                  : adminStatus?.needsClaim
                  ? 'Claim Admin Access'
                  : 'Open Admin Console'}
              </button>
            </div>
          </form>
        </section>
      </main>
    );
  }

  const openEvidence = async (verId: string, studentName: string, enrolmentNumber: string) => {
    setEvidenceModal({ studentName, enrolmentNumber, imageUrl: null, loading: true });
    try {
      const blobUrl = await fetchAuthorizedBlobUrl(`/api/admin/verifications/${verId}/evidence`);
      setEvidenceModal({ studentName, enrolmentNumber, imageUrl: blobUrl, loading: false });
      await loadOverview();
    } catch {
      setEvidenceModal({ studentName, enrolmentNumber, imageUrl: null, loading: false });
    }
  };

  const approveVerification = async (id: string) => {
    await apiFetch(`/api/admin/verifications/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'Verified', reason: 'ID card matched MET IOM enrolment.' }),
    });
    await loadOverview();
  };

  const rejectVerification = (id: string) => {
    setReasonInput('');
    setReasonModal({
      title: 'Reject Student Verification',
      label: 'Reason shown to student (required)',
      submitLabel: 'Confirm Rejection',
      onSubmit: async (reason) => {
        await apiFetch(`/api/admin/verifications/${id}/decision`, {
          method: 'POST',
          body: JSON.stringify({ decision: 'Rejected', reason }),
        });
        await loadOverview();
      },
    });
  };

  const approveListing = async (id: string) => {
    await apiFetch(`/api/admin/listings/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'Approved', reason: 'Approved for campus discovery.' }),
    });
    await loadOverview();
  };

  const rejectListing = (id: string) => {
    setReasonInput('');
    setReasonModal({
      title: 'Reject Listing / Bundle',
      label: 'Moderation reason (required)',
      submitLabel: 'Reject Listing',
      onSubmit: async (reason) => {
        await apiFetch(`/api/admin/listings/${id}/decision`, {
          method: 'POST',
          body: JSON.stringify({ decision: 'Rejected', reason }),
        });
        await loadOverview();
      },
    });
  };

  const toggleStudentBlock = (studentId: string, currentlyBlocked: boolean, name: string) => {
    setReasonInput('');
    setReasonModal({
      title: currentlyBlocked ? `Unblock ${name}` : `Block ${name}`,
      label: 'Auditable reason (required)',
      submitLabel: currentlyBlocked ? 'Unblock Student' : 'Block Student',
      onSubmit: async (reason) => {
        await apiFetch(`/api/admin/students/${studentId}/block`, {
          method: 'POST',
          body: JSON.stringify({ isBlocked: !currentlyBlocked, reason }),
        });
        await loadOverview();
      },
    });
  };

  const resolveReport = (reportId: string, status: 'Resolved' | 'Dismissed', canRemoveListing: boolean) => {
    setReasonInput('');
    setReasonModal({
      title: `${status} Report`,
      label: 'Resolution note (required)',
      submitLabel: `Mark ${status}`,
      onSubmit: async (reason) => {
        await apiFetch(`/api/admin/reports/${reportId}/resolve`, {
          method: 'POST',
          body: JSON.stringify({
            status,
            resolutionNote: reason,
            removeTargetListing: canRemoveListing && status === 'Resolved',
          }),
        });
        await loadOverview();
      },
    });
  };

  const forceHandoverAction = (hoId: string, action: 'force_complete' | 'reopen_listing') => {
    setReasonInput('');
    setReasonModal({
      title: action === 'force_complete' ? 'Admin Force-Complete Handover' : 'Re-open Listing & Cancel Handover',
      label: 'Documented escalation reason (required)',
      submitLabel: action === 'force_complete' ? 'Force Complete' : 'Re-open Listing',
      onSubmit: async (reason) => {
        await apiFetch(`/api/admin/handovers/${hoId}/force-action`, {
          method: 'POST',
          body: JSON.stringify({ action, reason }),
        });
        await loadOverview();
      },
    });
  };

  const toggleReviewModeration = (revId: string, currentlyHidden: boolean) => {
    setReasonInput('');
    setReasonModal({
      title: currentlyHidden ? 'Restore Review Visibility' : 'Hide Review',
      label: 'Moderation reason (required)',
      submitLabel: currentlyHidden ? 'Restore Review' : 'Hide Review',
      onSubmit: async (reason) => {
        await apiFetch(`/api/admin/reviews/${revId}/moderate`, {
          method: 'POST',
          body: JSON.stringify({ isHidden: !currentlyHidden, reason }),
        });
        await loadOverview();
      },
    });
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    await apiFetch('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify({ name: newCategoryName.trim() }),
    });
    setNewCategoryName('');
    await loadOverview();
  };

  const handleToggleCategory = async (id: string, isActive: boolean) => {
    await apiFetch(`/api/admin/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !isActive }),
    });
    await loadOverview();
  };

  const stats = overview?.stats;
  const pendingVerifications = overview?.verifications.filter((v) => v.status === 'Pending') || [];
  const pendingListings = overview?.listings.filter((l) => l.moderationStatus === 'Pending') || [];

  const subNavBtn = (t: AdminTab, label: string) => (
    <button
      key={t}
      type="button"
      onClick={() => setTab(t)}
      className={`px-3 py-2 rounded border font-label text-label-md whitespace-nowrap transition-colors duration-state-change ${
        tab === t
          ? 'bg-light-primary text-light-on-primary border-light-primary'
          : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant hover:border-light-primary'
      }`}
    >
      {label}
    </button>
  );

  return (
    <main className="flex-1 max-w-[1280px] w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
      {/* Persisted Operational Metrics + Demo Data Isolation Toggle */}
      <div className="flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Operational KPIs computed live from persisted records
          </span>
          <label className="inline-flex items-center gap-2 font-label text-label-md text-light-on-surface cursor-pointer">
            <input
              type="checkbox"
              checked={includeDemo}
              onChange={(e) => setIncludeDemo(e.target.checked)}
              className="rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
            />
            <span>Include Demo Pilot Fixtures in KPIs</span>
          </label>
        </div>

        <section
          aria-label="Operational metrics"
          className="grid grid-cols-2 lg:grid-cols-4 border border-light-outline-variant rounded bg-light-surface-container-lowest divide-y lg:divide-y-0 lg:divide-x divide-light-outline-variant"
        >
          <div className="p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
              Pending Verifications
            </span>
            <span className="font-headline text-headline-lg text-warning tabular-nums">
              {stats?.pendingVerifications ?? 0}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              {stats?.oldestVerificationHours !== null && stats?.oldestVerificationHours !== undefined
                ? `Oldest: ${stats.oldestVerificationHours}h ago`
                : 'Queue clear'}
            </span>
          </div>
          <div className="p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
              Pending Listings
            </span>
            <span className="font-headline text-headline-lg text-light-primary tabular-nums">
              {stats?.pendingListings ?? 0}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {stats?.pendingSingleListings ?? 0} single · {stats?.pendingBundles ?? 0} bundles
            </span>
          </div>
          <div className="p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
              Open Reports
            </span>
            <span className="font-headline text-headline-lg text-light-secondary tabular-nums">
              {stats?.openReports ?? 0}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {stats?.totalVerifiedStudents ?? 0} verified students
            </span>
          </div>
          <div className="p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
              Dual-Confirmed
            </span>
            <span className="font-headline text-headline-lg text-success tabular-nums">
              {stats?.dualConfirmedHandovers ?? 0}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {stats?.dualConfirmationRate ?? 0}% completion rate
            </span>
          </div>
        </section>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-gutter-xs border-b border-light-outline-variant pb-gutter-md">
        {subNavBtn('queues', 'Moderation Queues')}
        {subNavBtn('students', `Students (${overview?.students.length ?? 0})`)}
        {subNavBtn('reports', `Reports (${overview?.reports.length ?? 0})`)}
        {subNavBtn('ledger', `Handover Ledger (${overview?.handovers.length ?? 0})`)}
        {subNavBtn('reviews', 'Reviews & Categories')}
        {subNavBtn('audit', 'Audit Logs')}
      </div>

      {error && (
        <div className="p-gutter-md rounded bg-light-error-container text-light-on-error-container font-body text-body-md">
          {error}
        </div>
      )}

      {loading && !overview ? (
        <div className="h-64 rounded border border-light-outline-variant bg-light-surface-container-low animate-pulse" />
      ) : (
        <>
          {/* QUEUES */}
          {tab === 'queues' && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
              {/* Student Verification Queue */}
              <div className="lg:col-span-6 border border-light-outline-variant rounded bg-light-surface-container-lowest flex flex-col">
                <div className="p-gutter-md border-b border-light-outline-variant flex items-center justify-between">
                  <div>
                    <h2 className="font-headline text-title-lg text-light-on-surface">
                      Student Verification Queue
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Private ID evidence · Audited decisions
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-sm bg-warning-container text-on-warning-container font-mono text-mono-sm tabular-nums">
                    {pendingVerifications.length} Pending
                  </span>
                </div>

                {pendingVerifications.length === 0 ? (
                  <div className="p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant">
                    No pending verification submissions.
                  </div>
                ) : (
                  <div className="divide-y divide-light-outline-variant">
                    {pendingVerifications.map((ver) => (
                      <article key={ver.id} className="p-gutter-md flex flex-col gap-gutter-md">
                        <div className="flex items-start justify-between gap-gutter-sm">
                          <div>
                            <h3 className="font-title text-title-md text-light-on-surface">
                              {ver.studentName}
                            </h3>
                            <p className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                              Enrolment: {ver.enrolmentNumber}
                            </p>
                          </div>
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            Submitted {formatRelativeTime(ver.submittedAt)}
                          </span>
                        </div>

                        <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-md">
                          <div className="flex items-center gap-gutter-sm">
                            <span className="material-symbols-outlined text-[24px] text-light-primary" aria-hidden="true">
                              badge
                            </span>
                            <div>
                              <span className="font-label text-label-md text-light-on-surface block">
                                College ID Card Image (Private)
                              </span>
                              <span className="font-body text-body-sm text-light-on-surface-variant">
                                Authorized admin access only
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openEvidence(ver.id, ver.studentName, ver.enrolmentNumber)}
                            className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-sm"
                          >
                            Inspect ID
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-gutter-sm">
                          <button
                            type="button"
                            onClick={() => rejectVerification(ver.id)}
                            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-error hover:border-light-error font-label text-label-md"
                          >
                            Reject with Reason
                          </button>
                          <button
                            type="button"
                            onClick={() => approveVerification(ver.id)}
                            className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container font-label text-label-md"
                          >
                            Approve Verification
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              {/* Listing & Bundle Moderation Queue */}
              <div className="lg:col-span-6 border border-light-outline-variant rounded bg-light-surface-container-lowest flex flex-col">
                <div className="p-gutter-md border-b border-light-outline-variant flex items-center justify-between">
                  <div>
                    <h2 className="font-headline text-title-lg text-light-on-surface">
                      Listing & Bundle Moderation
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Non-discoverable until approved
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-sm bg-light-surface-container text-light-primary font-mono text-mono-sm tabular-nums">
                    {pendingListings.length} Pending
                  </span>
                </div>

                {pendingListings.length === 0 ? (
                  <div className="p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant">
                    All submitted listings and bundles have been moderated.
                  </div>
                ) : (
                  <div className="divide-y divide-light-outline-variant">
                    {pendingListings.map((lst) => (
                      <article key={lst.id} className="p-gutter-md flex flex-col gap-gutter-md">
                        <div className="flex items-start gap-gutter-md">
                          <ImageWithFallback
                            src={lst.images[0]}
                            alt={lst.title}
                            className="w-16 h-16 rounded object-cover border border-light-outline-variant shrink-0"
                          />
                          <div className="flex-1 flex flex-col gap-0.5">
                            <div className="flex items-center justify-between gap-gutter-sm">
                              <h3 className="font-title text-title-md text-light-on-surface">
                                {lst.title}
                              </h3>
                              <span className="font-mono text-mono-md text-light-primary tabular-nums">
                                {lst.type === 'Sell' ? `₹${lst.priceInr}` : lst.type}
                              </span>
                            </div>
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              {lst.format === 'bundle' ? `Bundle (${lst.bundleItems.length} items)` : lst.type} ·{' '}
                              {lst.condition} · Seller: {lst.ownerName}
                              {lst.isClearance ? ' · Clearance' : ''}
                            </p>
                            <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2">
                              {lst.description}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-gutter-sm">
                          <button
                            type="button"
                            onClick={() => rejectListing(lst.id)}
                            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-error hover:border-light-error font-label text-label-md"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => approveListing(lst.id)}
                            className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container font-label text-label-md"
                          >
                            Approve & Publish
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* STUDENTS */}
          {tab === 'students' && overview && (
            <section className="border border-light-outline-variant rounded bg-light-surface-container-lowest overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface-variant uppercase">
                    <th className="p-3">Student</th>
                    <th className="p-3">Enrolment</th>
                    <th className="p-3">Verification</th>
                    <th className="p-3">Access</th>
                    <th className="p-3">Completed</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-md">
                  {overview.students.map((st) => (
                    <tr key={st.id}>
                      <td className="p-3">
                        <div className="font-title text-title-md text-light-on-surface">
                          {st.fullName} {st.isDemo ? <span className="font-label text-label-sm text-light-on-surface-variant">(Demo)</span> : null}
                        </div>
                        <div className="font-body text-body-sm text-light-on-surface-variant">{st.email}</div>
                      </td>
                      <td className="p-3 font-mono text-mono-sm tabular-nums">{st.enrolmentNumber}</td>
                      <td className="p-3">{st.verificationStatus}</td>
                      <td className="p-3">
                        {st.isBlocked ? (
                          <span className="px-2 py-0.5 rounded-sm bg-light-error-container text-light-on-error-container font-label text-label-sm">
                            Blocked
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-sm bg-success-container text-on-success-container font-label text-label-sm">
                            Active
                          </span>
                        )}
                      </td>
                      <td className="p-3 font-mono text-mono-sm tabular-nums">{st.completedHandoversCount}</td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleStudentBlock(st.id, st.isBlocked, st.fullName)}
                          className={`px-3 py-1 rounded border font-label text-label-sm ${
                            st.isBlocked
                              ? 'border-light-primary text-light-primary'
                              : 'border-light-error text-light-error'
                          }`}
                        >
                          {st.isBlocked ? 'Unblock' : 'Block'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* REPORTS */}
          {tab === 'reports' && overview && (
            <section className="flex flex-col gap-gutter-md">
              {overview.reports.length === 0 ? (
                <div className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-xl text-center">
                  No reports filed.
                </div>
              ) : (
                overview.reports.map((rep) => (
                  <article
                    key={rep.id}
                    className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md"
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-gutter-sm">
                        <span className="font-label text-label-sm uppercase text-light-secondary">
                          {rep.targetType} · {rep.reasonCategory}
                        </span>
                        <span className="px-2 py-0.5 rounded-sm bg-light-surface-container font-label text-label-sm">
                          {rep.status}
                        </span>
                      </div>
                      <h3 className="font-title text-title-md text-light-on-surface">{rep.targetLabel}</h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Reported by {rep.reporterName} · {formatRelativeTime(rep.createdAt)} — {rep.details}
                      </p>
                      {rep.resolutionNote && (
                        <p className="font-body text-body-sm text-success">
                          Resolution: {rep.resolutionNote}
                        </p>
                      )}
                    </div>
                    {rep.status === 'Open' && (
                      <div className="flex items-center gap-gutter-sm shrink-0">
                        <button
                          type="button"
                          onClick={() => resolveReport(rep.id, 'Dismissed', false)}
                          className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md"
                        >
                          Dismiss
                        </button>
                        {rep.targetType === 'listing' && (
                          <button
                            type="button"
                            onClick={() => resolveReport(rep.id, 'Resolved', true)}
                            className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md"
                          >
                            Resolve & Remove Listing
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                ))
              )}
            </section>
          )}

          {/* HANDOVER LEDGER */}
          {tab === 'ledger' && overview && (
            <section className="border border-light-outline-variant rounded bg-light-surface-container-lowest overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface-variant uppercase">
                    <th className="p-3">Code</th>
                    <th className="p-3">Listing</th>
                    <th className="p-3">Parties</th>
                    <th className="p-3">Confirmations</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Escalation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-sm">
                  {overview.handovers.map((ho) => (
                    <tr key={ho.id}>
                      <td className="p-3 font-mono text-mono-sm tabular-nums">{ho.code}</td>
                      <td className="p-3">
                        <div className="font-title text-title-md text-light-on-surface">{ho.listingTitle}</div>
                        <div className="text-light-on-surface-variant">
                          {ho.listingType} · {ho.campusLocation}
                        </div>
                      </td>
                      <td className="p-3">
                        <div>Seller: {ho.sellerName}</div>
                        <div>Buyer: {ho.buyerName}</div>
                      </td>
                      <td className="p-3">
                        <div>Seller: {ho.sellerConfirmedAt ? 'Yes' : 'Pending'}</div>
                        <div>Buyer: {ho.buyerConfirmedAt ? 'Yes' : 'Pending'}</div>
                      </td>
                      <td className="p-3 font-label text-label-sm">{ho.status}</td>
                      <td className="p-3 text-right">
                        {ho.status !== 'Completed' && (
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => forceHandoverAction(ho.id, 'force_complete')}
                              className="px-2 py-1 rounded border border-light-primary text-light-primary font-label text-label-sm"
                            >
                              Force Complete
                            </button>
                            <button
                              type="button"
                              onClick={() => forceHandoverAction(ho.id, 'reopen_listing')}
                              className="px-2 py-1 rounded border border-light-outline-variant text-light-on-surface font-label text-label-sm"
                            >
                              Re-open
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* REVIEWS & CATEGORIES */}
          {tab === 'reviews' && overview && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
              <div className="lg:col-span-7 border border-light-outline-variant rounded bg-light-surface-container-lowest flex flex-col">
                <div className="p-gutter-md border-b border-light-outline-variant">
                  <h2 className="font-headline text-title-lg text-light-on-surface">
                    Review Moderation ({overview.reviews.length})
                  </h2>
                </div>
                <div className="divide-y divide-light-outline-variant">
                  {overview.reviews.map((rev) => (
                    <div key={rev.id} className="p-gutter-md flex items-start justify-between gap-gutter-md">
                      <div>
                        <div className="font-title text-title-md text-light-on-surface">
                          {rev.reviewerName} → {rev.targetUserName} ({rev.rating} ★)
                        </div>
                        <p className="font-body text-body-sm text-light-on-surface-variant">{rev.comment}</p>
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          {rev.listingTitle} · {rev.isHidden ? 'Hidden by Admin' : 'Visible'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleReviewModeration(rev.id, rev.isHidden)}
                        className="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm shrink-0"
                      >
                        {rev.isHidden ? 'Restore' : 'Hide'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-md flex flex-col gap-gutter-md">
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  Category Management
                </h2>
                <form onSubmit={handleAddCategory} className="flex gap-gutter-sm">
                  <input
                    type="text"
                    required
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="New category name..."
                    className="flex-1 rounded border border-light-outline-variant px-3 py-1.5 font-body text-body-md"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md"
                  >
                    Add
                  </button>
                </form>
                <div className="divide-y divide-light-outline-variant">
                  {overview.categories.map((c) => (
                    <div key={c.id} className="py-2.5 flex items-center justify-between">
                      <span className="font-body text-body-md text-light-on-surface">{c.name}</span>
                      <button
                        type="button"
                        onClick={() => handleToggleCategory(c.id, c.isActive)}
                        className={`px-2.5 py-1 rounded font-label text-label-sm border ${
                          c.isActive
                            ? 'bg-success-container text-on-success-container border-success'
                            : 'bg-light-surface-container text-light-on-surface-variant border-light-outline-variant'
                        }`}
                      >
                        {c.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* AUDIT LOGS */}
          {tab === 'audit' && overview && (
            <section className="border border-light-outline-variant rounded bg-light-surface-container-lowest overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface-variant uppercase">
                    <th className="p-3">Timestamp (IST)</th>
                    <th className="p-3">Actor</th>
                    <th className="p-3">Action</th>
                    <th className="p-3">Target</th>
                    <th className="p-3">Transition</th>
                    <th className="p-3">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-sm">
                  {overview.auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="p-3 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {formatCampusTime(log.timestamp)}
                      </td>
                      <td className="p-3">{log.actorName}</td>
                      <td className="p-3 font-mono text-mono-sm">{log.action}</td>
                      <td className="p-3 font-mono text-mono-sm">
                        {log.targetType}:{log.targetId}
                      </td>
                      <td className="p-3">
                        {log.previousState ? `${log.previousState} → ${log.newState}` : log.newState || '—'}
                      </td>
                      <td className="p-3 text-light-on-surface-variant">{log.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}

      {/* Auditable Reason Modal */}
      {reasonModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await reasonModal.onSubmit(reasonInput);
              setReasonModal(null);
            }}
            className="w-full max-w-md rounded border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md"
          >
            <h2 className="font-headline text-title-lg text-light-on-surface">{reasonModal.title}</h2>
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">{reasonModal.label}</label>
              <textarea
                required
                minLength={4}
                rows={3}
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder="Enter clear reason for audit trail..."
                className="w-full rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
              />
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setReasonModal(null)}
                className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md"
              >
                {reasonModal.submitLabel}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Private ID Evidence Modal */}
      {evidenceModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  Private ID Evidence
                </h2>
                <p className="font-mono text-mono-sm text-light-on-surface-variant">
                  {evidenceModal.studentName} · {evidenceModal.enrolmentNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEvidenceModal(null)}
                className="text-light-on-surface-variant hover:text-light-on-surface"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center min-h-[180px]">
              {evidenceModal.loading ? (
                <span className="font-body text-body-md text-light-on-surface-variant">
                  Loading protected ID evidence...
                </span>
              ) : evidenceModal.imageUrl ? (
                <img
                  src={evidenceModal.imageUrl}
                  alt={`Private ID card for ${evidenceModal.studentName}`}
                  className="max-h-64 rounded border border-light-outline-variant"
                />
              ) : (
                <span className="font-body text-body-md text-light-error">
                  Unable to load private ID image.
                </span>
              )}
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              This access was logged in the ReLoop Audit Trail.
            </p>
          </div>
        </div>
      )}
    </main>
  );
}

import { useEffect, useState } from 'react';
import {
  apiFetch,
  fileToBase64DataUrl,
  formatCampusTime,
  fetchAuthorizedBlobUrl,
  setAuthToken,
  type DemoAccountSummary,
} from '../lib/api';
import type { PublicUser } from '../types/reloop';

interface AuthVerificationPageProps {
  role: 'public' | 'student' | 'admin';
  currentUser: PublicUser | null;
  onAuthChanged: () => Promise<void>;
  onNavigateBrowse: () => void;
  onNavigatePost: () => void;
}

type JourneyTab = 'signin' | 'submit' | 'pending' | 'rejected' | 'verified';

export function AuthVerificationPage({
  role,
  currentUser,
  onAuthChanged,
  onNavigateBrowse,
  onNavigatePost,
}: AuthVerificationPageProps) {
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountSummary[]>([]);

  // Register form
  const [fullName, setFullName] = useState('');
  const [enrolmentNumber, setEnrolmentNumber] = useState('');
  const [programBatch, setProgramBatch] = useState('MBA Batch 2026–2028');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Verification submit form
  const [verEnrolment, setVerEnrolment] = useState('');
  const [verBatch, setVerBatch] = useState('MBA Batch 2026–2028');
  const [idPreviewUrl, setIdPreviewUrl] = useState<string | null>(null);
  const [idDataUrl, setIdDataUrl] = useState<string | null>(null);
  const [myEvidenceUrl, setMyEvidenceUrl] = useState<string | null>(null);

  const [verDetails, setVerDetails] = useState<{
    verificationStatus: string;
    latestSubmission: {
      id: string;
      status: string;
      submittedAt: string;
      rejectionReason: string | null;
      hasIdImage: boolean;
    } | null;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const resolveDefaultTab = (): JourneyTab => {
    if (role !== 'student' || !currentUser) return 'signin';
    if (currentUser.verificationStatus === 'Verified') return 'verified';
    if (currentUser.verificationStatus === 'Pending') return 'pending';
    if (currentUser.verificationStatus === 'Rejected') return 'rejected';
    return 'submit';
  };

  const [activeTab, setActiveTab] = useState<JourneyTab>(resolveDefaultTab);

  useEffect(() => {
    setActiveTab(resolveDefaultTab());
    if (currentUser) {
      setVerEnrolment(currentUser.enrolmentNumber);
      setVerBatch(currentUser.programBatch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, currentUser?.id, currentUser?.verificationStatus]);

  useEffect(() => {
    apiFetch<{ accounts: DemoAccountSummary[] }>('/api/auth/demo-accounts')
      .then((res) => setDemoAccounts(res.accounts))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (role === 'student' && currentUser) {
      apiFetch<typeof verDetails>('/api/verification/status')
        .then((res) => {
          setVerDetails(res);
          if (res?.latestSubmission?.hasIdImage) {
            fetchAuthorizedBlobUrl('/api/verification/my-evidence')
              .then(setMyEvidenceUrl)
              .catch(() => {});
          }
        })
        .catch(() => {});
    }
  }, [role, currentUser]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ fullName, enrolmentNumber, email, programBatch, password }),
      });
      setAuthToken(res.token);
      await onAuthChanged();
      setActiveTab('submit');
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'fieldErrors' in err && err.fieldErrors) {
        setFieldErrors(err.fieldErrors as Record<string, string>);
      }
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      setAuthToken(res.token);
      await onAuthChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoLogin = async (userId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ token: string; user: PublicUser }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      setAuthToken(res.token);
      await onAuthChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not switch demo persona.');
    } finally {
      setBusy(false);
    }
  };

  const handleIdFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('ID card image must be under 5 MB.');
      return;
    }
    try {
      const dataUrl = await fileToBase64DataUrl(file);
      setIdDataUrl(dataUrl);
      setIdPreviewUrl(dataUrl);
      setError(null);
    } catch {
      setError('Could not read selected image file.');
    }
  };

  const handleVerificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idDataUrl) {
      setError('Please select a JPG, PNG, or WEBP photo of your MET IOM student ID card.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/verification/submit', {
        method: 'POST',
        body: JSON.stringify({
          enrolmentNumber: verEnrolment,
          programBatch: verBatch,
          idCardImage: idDataUrl,
        }),
      });
      await onAuthChanged();
      setActiveTab('pending');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification submission failed.');
    } finally {
      setBusy(false);
    }
  };

  const tabButtonClass = (tab: JourneyTab) =>
    `px-3 py-1.5 rounded border font-label text-label-md transition-colors duration-state-change whitespace-nowrap ${
      activeTab === tab
        ? 'bg-light-primary text-light-on-primary border-light-primary'
        : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant hover:border-light-primary'
    }`;

  return (
    <main className="flex-1 max-w-[1040px] w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      {/* Header & Journey State Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Student Access & Verification
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Only verified MET IOM students can post listings or submit handover requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-xs" role="tablist" aria-label="Verification journey states">
          <button type="button" role="tab" aria-selected={activeTab === 'signin'} onClick={() => setActiveTab('signin')} className={tabButtonClass('signin')}>
            1. Register / Sign In
          </button>
          <button
            type="button"
            role="tab"
            disabled={role !== 'student'}
            aria-selected={activeTab === 'submit'}
            onClick={() => setActiveTab('submit')}
            className={`${tabButtonClass('submit')} disabled:opacity-50`}
          >
            2. Submit ID
          </button>
          <button
            type="button"
            role="tab"
            disabled={role !== 'student'}
            aria-selected={activeTab === 'pending'}
            onClick={() => setActiveTab('pending')}
            className={`${tabButtonClass('pending')} disabled:opacity-50`}
          >
            3. Pending
          </button>
          <button
            type="button"
            role="tab"
            disabled={role !== 'student'}
            aria-selected={activeTab === 'rejected'}
            onClick={() => setActiveTab('rejected')}
            className={`${tabButtonClass('rejected')} disabled:opacity-50`}
          >
            4. Rejected
          </button>
        </div>
      </div>

      {error && (
        <div className="p-gutter-md rounded bg-light-error-container text-light-on-error-container font-body text-body-md">
          {error}
        </div>
      )}

      {/* TAB 1: Register / Sign In + Pilot Persona Switcher */}
      {activeTab === 'signin' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          <div className="lg:col-span-7 border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                {authMode === 'register' ? 'Create MET IOM Account' : 'Sign In to ReLoop'}
              </h2>
              <div className="flex items-center gap-1 p-1 rounded bg-light-surface-container-low border border-light-outline-variant">
                <button
                  type="button"
                  onClick={() => setAuthMode('register')}
                  className={`px-3 py-1 rounded-sm font-label text-label-md ${
                    authMode === 'register'
                      ? 'bg-light-surface-container-lowest text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  Register
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('login')}
                  className={`px-3 py-1 rounded-sm font-label text-label-md ${
                    authMode === 'login'
                      ? 'bg-light-surface-container-lowest text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  Sign In
                </button>
              </div>
            </div>

            {authMode === 'register' ? (
              <form onSubmit={handleRegister} className="flex flex-col gap-gutter-md">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <label htmlFor="reg-name" className="font-label text-label-md text-light-on-surface">
                      Full Name
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Riya Sharma"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                    />
                    {fieldErrors.fullName && (
                      <span className="font-body text-body-sm text-light-error">{fieldErrors.fullName}</span>
                    )}
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <label htmlFor="reg-enrol" className="font-label text-label-md text-light-on-surface">
                      Enrolment Number
                    </label>
                    <input
                      id="reg-enrol"
                      type="text"
                      required
                      value={enrolmentNumber}
                      onChange={(e) => setEnrolmentNumber(e.target.value)}
                      placeholder="MET-2026-MBA-0214"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-mono-md"
                    />
                    {fieldErrors.enrolmentNumber && (
                      <span className="font-body text-body-sm text-light-error">{fieldErrors.enrolmentNumber}</span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <label htmlFor="reg-email" className="font-label text-label-md text-light-on-surface">
                      College Email
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="riya.sharma@met.edu"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                    />
                    {fieldErrors.email && (
                      <span className="font-body text-body-sm text-light-error">{fieldErrors.email}</span>
                    )}
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <label htmlFor="reg-batch" className="font-label text-label-md text-light-on-surface">
                      Program & Batch
                    </label>
                    <input
                      id="reg-batch"
                      type="text"
                      required
                      value={programBatch}
                      onChange={(e) => setProgramBatch(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-gutter-xs">
                  <label htmlFor="reg-pass" className="font-label text-label-md text-light-on-surface">
                    Password
                  </label>
                  <input
                    id="reg-pass"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                  />
                  {fieldErrors.password && (
                    <span className="font-body text-body-sm text-light-error">{fieldErrors.password}</span>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg disabled:opacity-60"
                >
                  {busy ? 'Creating Account...' : 'Register & Continue to Verification'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="flex flex-col gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <label htmlFor="login-email" className="font-label text-label-md text-light-on-surface">
                    College Email
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="student@met.edu"
                    className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                  />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label htmlFor="login-pass" className="font-label text-label-md text-light-on-surface">
                    Password
                  </label>
                  <input
                    id="login-pass"
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg disabled:opacity-60"
                >
                  {busy ? 'Signing In...' : 'Sign In'}
                </button>
              </form>
            )}
          </div>

          <aside className="lg:col-span-5 flex flex-col gap-gutter-md">
            <div className="border border-light-outline-variant rounded bg-light-surface-container-low p-gutter-lg flex flex-col gap-gutter-md">
              <h3 className="font-headline text-title-lg text-light-on-surface">
                Why verification is required
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                ReLoop is restricted to current MET Institute of Management students. An administrator manually checks your college ID card before unlocking listing and request actions.
              </p>
              <div className="p-gutter-md rounded bg-light-surface-container-lowest border border-light-outline-variant flex items-start gap-gutter-sm">
                <span className="material-symbols-outlined text-[20px] text-light-primary shrink-0" aria-hidden="true">
                  lock
                </span>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Your ID-card photo is stored privately and never shown on public listings or seller profiles.
                </p>
              </div>
            </div>

            {/* Pilot Test Persona Quick Switcher (clearly labelled demo fixtures) */}
            <div className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-md flex flex-col gap-gutter-sm">
              <div>
                <h3 className="font-title text-title-md text-light-on-surface">
                  Pilot Demo Student Switcher
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Test Verified, Pending, and Rejected workflows with labelled demo accounts.
                </p>
              </div>
              <div className="flex flex-col gap-gutter-xs max-h-60 overflow-y-auto">
                {demoAccounts
                  .filter((a) =>
                    ['usr-karan', 'usr-aarav', 'usr-priya', 'usr-tanvi', 'usr-riya'].includes(a.id)
                  )
                  .map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      disabled={busy}
                      onClick={() => handleDemoLogin(acc.id)}
                      className={`p-2.5 rounded border text-left flex items-center justify-between gap-2 transition-colors duration-state-change ${
                        currentUser?.id === acc.id
                          ? 'border-light-primary bg-light-surface-container-low'
                          : 'border-light-outline-variant hover:border-light-primary'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-label text-label-md text-light-on-surface block truncate">
                          {acc.fullName}
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant block truncate">
                          {acc.enrolmentNumber}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-sm font-label text-label-sm shrink-0 ${
                          acc.verificationStatus === 'Verified'
                            ? 'bg-success-container text-on-success-container'
                            : acc.verificationStatus === 'Pending'
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-light-error-container text-light-on-error-container'
                        }`}
                      >
                        {acc.verificationStatus}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          </aside>
        </section>
      )}

      {/* TAB 2: Submit Verification */}
      {activeTab === 'submit' && currentUser && (
        <form
          onSubmit={handleVerificationSubmit}
          className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-lg max-w-2xl flex flex-col gap-gutter-md"
        >
          <h2 className="font-headline text-headline-md text-light-on-surface">
            Submit College ID Verification
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Upload a clear photo of your valid MET IOM student ID card matching your enrolment details.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="ver-enrol" className="font-label text-label-sm text-light-on-surface-variant">
                Enrolment ID
              </label>
              <input
                id="ver-enrol"
                type="text"
                required
                value={verEnrolment}
                onChange={(e) => setVerEnrolment(e.target.value)}
                className="w-full rounded border border-light-outline-variant bg-light-surface-container-low px-3 py-2 font-mono text-mono-md text-light-on-surface"
              />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="ver-batch" className="font-label text-label-sm text-light-on-surface-variant">
                Program / Batch
              </label>
              <input
                id="ver-batch"
                type="text"
                required
                value={verBatch}
                onChange={(e) => setVerBatch(e.target.value)}
                className="w-full rounded border border-light-outline-variant bg-light-surface-container-low px-3 py-2 font-body text-body-md text-light-on-surface"
              />
            </div>
          </div>

          <label className="border border-dashed border-light-outline rounded bg-light-surface-container-low p-gutter-xl text-center flex flex-col items-center gap-gutter-xs cursor-pointer hover:border-light-primary">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleIdFileChange}
              className="sr-only"
            />
            {idPreviewUrl ? (
              <img src={idPreviewUrl} alt="College ID preview" className="max-h-44 rounded border border-light-outline-variant mb-2" />
            ) : (
              <span className="material-symbols-outlined text-[32px] text-light-primary" aria-hidden="true">
                badge
              </span>
            )}
            <span className="font-label text-label-md text-light-on-surface">
              {idPreviewUrl ? 'Change College ID Photo' : 'Upload College ID Card (JPG/PNG/WEBP, max 5 MB)'}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Private storage · Visible only to authorized MET IOM admins
            </span>
          </label>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg disabled:opacity-60"
          >
            {busy ? 'Submitting ID Evidence...' : 'Submit ID for Admin Review'}
          </button>
        </form>
      )}

      {/* TAB 3: Pending Review */}
      {activeTab === 'pending' && currentUser && (
        <section className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-xl max-w-2xl flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="px-2.5 py-1 rounded bg-warning-container text-on-warning-container font-label text-label-md">
              Pending Review
            </span>
            {verDetails?.latestSubmission && (
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                Submitted {formatCampusTime(verDetails.latestSubmission.submittedAt)}
              </span>
            )}
          </div>
          <h2 className="font-headline text-headline-md text-light-on-surface">
            Your verification is in the admin queue
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            An administrator will review your MET IOM ID card within 2 business days. While Pending, you can browse approved listings, but posting and requesting remain locked.
          </p>
          {myEvidenceUrl && (
            <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex items-center gap-gutter-md">
              <img src={myEvidenceUrl} alt="Your submitted ID evidence" className="w-20 h-14 object-cover rounded border border-light-outline-variant" />
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Private ID evidence stored securely (only visible to you and authorized admins).
              </span>
            </div>
          )}
          <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface">
              Restricted Actions: Post Listing, Send Request
            </span>
            <span className="material-symbols-outlined text-[20px] text-light-outline" aria-hidden="true">
              lock
            </span>
          </div>
        </section>
      )}

      {/* TAB 4: Rejected */}
      {activeTab === 'rejected' && currentUser && (
        <section className="border border-light-error rounded bg-light-surface-container-lowest p-gutter-xl max-w-2xl flex flex-col gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <span className="px-2.5 py-1 rounded bg-light-error-container text-light-on-error-container font-label text-label-md">
              Verification Rejected
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              Reviewed by Admin
            </span>
          </div>
          <h2 className="font-headline text-headline-md text-light-on-surface">
            Action required: Resubmit ID card
          </h2>
          <div className="p-gutter-md rounded bg-light-error-container text-light-on-error-container">
            <span className="font-label text-label-md block">Admin Reason:</span>
            <p className="font-body text-body-md">
              {verDetails?.latestSubmission?.rejectionReason ||
                'Your previous ID card image could not be verified. Please upload a clear, uncropped photo.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('submit')}
            className="w-full py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg"
          >
            Upload Clear ID Photo & Resubmit
          </button>
        </section>
      )}

      {/* VERIFIED STATE */}
      {activeTab === 'verified' && currentUser && (
        <section className="border border-success rounded bg-light-surface-container-lowest p-gutter-xl max-w-2xl flex flex-col gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <span className="px-2.5 py-1 rounded bg-success-container text-on-success-container font-label text-label-md inline-flex items-center gap-1">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                verified
              </span>
              Verified MET IOM Student
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              {currentUser.enrolmentNumber}
            </span>
          </div>
          <h2 className="font-headline text-headline-md text-light-on-surface">
            Welcome, {currentUser.fullName}
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {currentUser.isBlocked
              ? `Note: Your account is currently restricted by administration (${currentUser.blockReason}).`
              : 'Your student identity is verified. You can create listings or 2–20 item bundles, send structured requests, and confirm campus handovers.'}
          </p>
          <div className="flex flex-wrap gap-gutter-sm">
            <button
              type="button"
              onClick={onNavigateBrowse}
              className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary font-label text-label-lg"
            >
              Browse Approved Listings
            </button>
            {!currentUser.isBlocked && (
              <button
                type="button"
                onClick={onNavigatePost}
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg"
              >
                Post a Listing or Bundle
              </button>
            )}
          </div>
        </section>
      )}
    </main>
  );
}

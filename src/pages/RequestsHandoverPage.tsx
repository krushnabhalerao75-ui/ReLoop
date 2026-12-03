import { useCallback, useEffect, useState } from 'react';
import { apiFetch, formatCampusTime, formatRelativeTime, type DashboardResponse } from '../lib/api';
import type { Handover, PublicUser } from '../types/reloop';
import { ImageWithFallback } from '../components/ImageWithFallback';

interface RequestsHandoverPageProps {
  currentUser: PublicUser | null;
  campusZones: string[];
  onGoToAuth: () => void;
  onSelectListing: (id: string) => void;
  onDataChanged: () => void;
}

export function RequestsHandoverPage({
  currentUser,
  campusZones,
  onGoToAuth,
  onSelectListing,
  onDataChanged,
}: RequestsHandoverPageProps) {
  const [tab, setTab] = useState<'handovers' | 'received' | 'sent'>('handovers');
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Handover outcome modal
  const [outcomeModalHo, setOutcomeModalHo] = useState<Handover | null>(null);
  const [outcomeType, setOutcomeType] = useState<'Cancelled' | 'Failed' | 'NoShow'>('Cancelled');
  const [outcomeReason, setOutcomeReason] = useState('');

  // Handover edit plan modal
  const [planEditHo, setPlanEditHo] = useState<Handover | null>(null);
  const [planLocation, setPlanLocation] = useState('');
  const [planWindow, setPlanWindow] = useState('');
  const [planNotes, setPlanNotes] = useState('');

  // Review state per handover
  const [reviewRating, setReviewRating] = useState<Record<string, number>>({});
  const [reviewComment, setReviewComment] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    if (!currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setActionError(null);
    try {
      const res = await apiFetch<DashboardResponse>('/api/dashboard');
      setData(res);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to load requests.');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!currentUser) {
    return (
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-page-margin py-gutter-xl">
        <div className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-xl flex flex-col items-start gap-gutter-md">
          <h1 className="font-headline text-headline-md text-light-on-surface">
            Sign in to view Requests & Handovers
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Track sent requests, accept one buyer for your listings, and confirm campus handovers.
          </p>
          <button
            type="button"
            onClick={onGoToAuth}
            className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
          >
            Sign In / Verify Student ID
          </button>
        </div>
      </main>
    );
  }

  const handleAcceptRequest = async (reqId: string) => {
    setActionBusyId(reqId);
    setActionError(null);
    try {
      await apiFetch(`/api/requests/${reqId}/accept`, { method: 'POST' });
      await loadData();
      onDataChanged();
      setTab('handovers');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not accept request.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRejectRequest = async (reqId: string) => {
    setActionBusyId(reqId);
    setActionError(null);
    try {
      await apiFetch(`/api/requests/${reqId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Declined by seller' }),
      });
      await loadData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not reject request.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancelRequest = async (reqId: string) => {
    setActionBusyId(reqId);
    setActionError(null);
    try {
      await apiFetch(`/api/requests/${reqId}/cancel`, { method: 'POST' });
      await loadData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not cancel request.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmHandover = async (hoId: string) => {
    setActionBusyId(hoId);
    setActionError(null);
    try {
      await apiFetch(`/api/handovers/${hoId}/confirm`, { method: 'POST' });
      await loadData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Confirmation failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleOutcomeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outcomeModalHo) return;
    setActionBusyId(outcomeModalHo.id);
    setActionError(null);
    try {
      await apiFetch(`/api/handovers/${outcomeModalHo.id}/outcome`, {
        method: 'POST',
        body: JSON.stringify({ outcome: outcomeType, reason: outcomeReason }),
      });
      setOutcomeModalHo(null);
      setOutcomeReason('');
      await loadData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update handover outcome.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handlePlanSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planEditHo) return;
    setActionBusyId(planEditHo.id);
    try {
      await apiFetch(`/api/handovers/${planEditHo.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          campusLocation: planLocation,
          plannedWindow: planWindow,
          notes: planNotes,
        }),
      });
      setPlanEditHo(null);
      await loadData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update handover details.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleReviewSubmit = async (hoId: string) => {
    setActionBusyId(`rev-${hoId}`);
    setActionError(null);
    try {
      await apiFetch('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          handoverId: hoId,
          rating: reviewRating[hoId] ?? 5,
          comment: reviewComment[hoId] ?? '',
        }),
      });
      await loadData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not submit review.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handovers = data?.handovers || [];
  const receivedRequests = data?.receivedRequests || [];
  const sentRequests = data?.sentRequests || [];
  const reviewedHandoverIds = new Set(data?.myReviewsGivenIds || []);

  const tabBtnClass = (t: typeof tab) =>
    `px-gutter-md py-gutter-sm rounded border font-label text-label-md transition-colors duration-state-change whitespace-nowrap ${
      tab === t
        ? 'bg-light-primary text-light-on-primary border-light-primary'
        : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant hover:border-light-primary'
    }`;

  return (
    <main className="flex-1 max-w-[1280px] w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
      <div className="flex flex-wrap items-end justify-between gap-gutter-md border-b border-light-outline-variant pb-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Requests & Handovers
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Accept one buyer per listing, coordinate campus handovers, and confirm completion mutually.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-xs" role="tablist" aria-label="Request views">
          <button type="button" role="tab" aria-selected={tab === 'handovers'} onClick={() => setTab('handovers')} className={tabBtnClass('handovers')}>
            Handovers ({handovers.length})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'received'} onClick={() => setTab('received')} className={tabBtnClass('received')}>
            Received ({receivedRequests.length})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'sent'} onClick={() => setTab('sent')} className={tabBtnClass('sent')}>
            Sent ({sentRequests.length})
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-gutter-md rounded bg-light-error-container text-light-on-error-container font-body text-body-md">
          {actionError}
        </div>
      )}

      {loading && !data ? (
        <div className="h-64 rounded border border-light-outline-variant bg-light-surface-container-low animate-pulse" />
      ) : (
        <>
          {/* PANEL 1: Handovers & Dual Confirmation */}
          {tab === 'handovers' && (
            <section className="flex flex-col gap-gutter-lg">
              {handovers.length === 0 ? (
                <div className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-xl text-center">
                  <h2 className="font-headline text-title-lg text-light-on-surface">No active handovers yet</h2>
                  <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                    When a seller accepts a request, the campus handover coordination card appears here.
                  </p>
                </div>
              ) : (
                handovers.map((ho) => {
                  const isBuyer = ho.buyerId === currentUser.id;
                  const myConfirmed = isBuyer ? Boolean(ho.buyerConfirmedAt) : Boolean(ho.sellerConfirmedAt);
                  const counterpartyName = isBuyer ? ho.sellerName : ho.buyerName;
                  const isClosedOutcome = ['Cancelled', 'Failed', 'NoShow'].includes(ho.status);
                  const isCompleted = ho.status === 'Completed';
                  const hasReviewed = reviewedHandoverIds.has(ho.id);

                  return (
                    <div key={ho.id} className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
                      <div className="lg:col-span-7 border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md">
                        <div className="flex flex-wrap items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
                          <div className="flex items-center gap-gutter-md">
                            <ImageWithFallback
                              src={ho.listingImage}
                              alt={ho.listingTitle}
                              className="w-16 h-16 rounded object-cover border border-light-outline-variant"
                            />
                            <div className="flex flex-col gap-0.5">
                              <span className="font-label text-label-sm text-light-primary uppercase">
                                Handover · {ho.code} · You are {isBuyer ? 'Buyer' : 'Seller'}
                              </span>
                              <h2 className="font-headline text-title-lg text-light-on-surface">
                                {ho.listingTitle}
                              </h2>
                              <p className="font-body text-body-sm text-light-on-surface-variant">
                                Counterparty: {counterpartyName} ·{' '}
                                {ho.listingType === 'Sell'
                                  ? `Agreed: ₹${ho.listingPriceInr.toLocaleString('en-IN')}`
                                  : ho.listingType}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded font-label text-label-md ${
                              isCompleted
                                ? 'bg-success-container text-on-success-container'
                                : isClosedOutcome
                                ? 'bg-light-error-container text-light-on-error-container'
                                : 'bg-warning-container text-on-warning-container'
                            }`}
                          >
                            {isCompleted
                              ? 'Completed (Dual Confirmed)'
                              : ho.status === 'AwaitingBuyer'
                              ? 'Awaiting Buyer Confirmation'
                              : ho.status === 'AwaitingSeller'
                              ? 'Awaiting Seller Confirmation'
                              : ho.status}
                          </span>
                        </div>

                        {/* Campus Handover Plan */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-label text-label-sm text-light-on-surface-variant">
                              Campus Location
                            </span>
                            <span className="font-title text-title-md text-light-on-surface">
                              {ho.campusLocation}
                            </span>
                          </div>
                          <div className="flex flex-col gap-0.5">
                            <span className="font-label text-label-sm text-light-on-surface-variant">
                              Planned Window
                            </span>
                            <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                              {ho.plannedWindow}
                            </span>
                          </div>
                          {ho.notes && (
                            <div className="sm:col-span-2 pt-2 border-t border-light-outline-variant">
                              <span className="font-label text-label-sm text-light-on-surface-variant block">
                                Handover Notes
                              </span>
                              <p className="font-body text-body-sm text-light-on-surface">{ho.notes}</p>
                            </div>
                          )}
                        </div>

                        {!isCompleted && !isClosedOutcome && (
                          <button
                            type="button"
                            onClick={() => {
                              setPlanEditHo(ho);
                              setPlanLocation(ho.campusLocation);
                              setPlanWindow(ho.plannedWindow);
                              setPlanNotes(ho.notes);
                            }}
                            className="self-start font-label text-label-md text-light-primary hover:underline"
                          >
                            Update campus location / time / notes
                          </button>
                        )}

                        {ho.outcomeReason && (
                          <div className="p-gutter-sm rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                            Outcome note: {ho.outcomeReason}
                          </div>
                        )}

                        {/* Dual Confirmation Checklist */}
                        <div className="flex flex-col gap-gutter-sm">
                          <h3 className="font-title text-title-md text-light-on-surface">
                            Dual Completion Confirmation
                          </h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                            <div
                              className={`p-gutter-md rounded border flex items-center gap-gutter-sm ${
                                ho.sellerConfirmedAt
                                  ? 'border-success bg-success-container text-on-success-container'
                                  : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface'
                              }`}
                            >
                              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                                {ho.sellerConfirmedAt ? 'check_circle' : 'pending'}
                              </span>
                              <div>
                                <span className="font-label text-label-md block">
                                  {ho.sellerConfirmedAt ? 'Seller Confirmed' : 'Seller Pending'}
                                </span>
                                <span className="font-body text-body-sm">
                                  {ho.sellerName} ·{' '}
                                  {ho.sellerConfirmedAt
                                    ? formatCampusTime(ho.sellerConfirmedAt)
                                    : isBuyer
                                    ? 'Awaiting seller'
                                    : 'Your confirmation needed'}
                                </span>
                              </div>
                            </div>

                            <div
                              className={`p-gutter-md rounded border flex items-center gap-gutter-sm ${
                                ho.buyerConfirmedAt
                                  ? 'border-success bg-success-container text-on-success-container'
                                  : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface'
                              }`}
                            >
                              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                                {ho.buyerConfirmedAt ? 'check_circle' : 'pending'}
                              </span>
                              <div>
                                <span className="font-label text-label-md block">
                                  {ho.buyerConfirmedAt ? 'Buyer Confirmed' : 'Buyer Pending'}
                                </span>
                                <span className="font-body text-body-sm">
                                  {ho.buyerName} ·{' '}
                                  {ho.buyerConfirmedAt
                                    ? formatCampusTime(ho.buyerConfirmedAt)
                                    : isBuyer
                                    ? 'Your confirmation required'
                                    : 'Awaiting buyer'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {!isCompleted && !isClosedOutcome && (
                          <div className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-sm border-t border-light-outline-variant">
                            <button
                              type="button"
                              onClick={() => setOutcomeModalHo(ho)}
                              className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-error hover:border-light-error font-label text-label-md"
                            >
                              Report No-Show / Cancel
                            </button>

                            <button
                              type="button"
                              disabled={myConfirmed || actionBusyId === ho.id}
                              onClick={() => handleConfirmHandover(ho.id)}
                              className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded border font-label text-label-lg transition-colors duration-state-change ${
                                myConfirmed
                                  ? 'bg-light-surface-container text-light-on-surface-variant border-light-outline-variant cursor-not-allowed'
                                  : 'bg-light-primary text-light-on-primary border-light-primary hover:bg-light-primary-container'
                              }`}
                            >
                              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                                verified
                              </span>
                              <span>
                                {myConfirmed
                                  ? 'Your Side Confirmed'
                                  : actionBusyId === ho.id
                                  ? 'Confirming...'
                                  : 'Confirm Handover Completed'}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Review Gate Card */}
                      <aside className="lg:col-span-5 border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md">
                        <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                          <h3 className="font-headline text-title-lg text-light-on-surface">
                            Post-Handover Review
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded-sm font-label text-label-sm ${
                              isCompleted
                                ? 'bg-success-container text-on-success-container'
                                : 'bg-light-surface-container text-light-on-surface-variant'
                            }`}
                          >
                            {isCompleted ? (hasReviewed ? 'Submitted' : 'Unlocked') : 'Locked'}
                          </span>
                        </div>

                        {!isCompleted ? (
                          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                            Reviews unlock only after both buyer and seller independently confirm the physical campus handover.
                          </p>
                        ) : hasReviewed ? (
                          <div className="p-gutter-md rounded bg-success-container text-on-success-container font-body text-body-md">
                            Thank you! Your peer review for {counterpartyName} has been recorded.
                          </div>
                        ) : (
                          <div className="flex flex-col gap-gutter-md">
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              Both parties confirmed completion. Leave feedback for {counterpartyName}.
                            </p>
                            <div className="flex flex-col gap-gutter-xs">
                              <label className="font-label text-label-md text-light-on-surface">Rating</label>
                              <select
                                value={reviewRating[ho.id] ?? 5}
                                onChange={(e) =>
                                  setReviewRating((prev) => ({ ...prev, [ho.id]: Number(e.target.value) }))
                                }
                                className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                              >
                                <option value={5}>5 ★ — Smooth handover & accurate condition</option>
                                <option value={4}>4 ★ — Good experience</option>
                                <option value={3}>3 ★ — Acceptable</option>
                                <option value={2}>2 ★ — Late or minor issue</option>
                                <option value={1}>1 ★ — Poor experience</option>
                              </select>
                            </div>
                            <div className="flex flex-col gap-gutter-xs">
                              <label className="font-label text-label-md text-light-on-surface">Review Note</label>
                              <textarea
                                rows={3}
                                value={reviewComment[ho.id] ?? ''}
                                onChange={(e) =>
                                  setReviewComment((prev) => ({ ...prev, [ho.id]: e.target.value }))
                                }
                                placeholder={`Share how the handover with ${counterpartyName} went...`}
                                className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={actionBusyId === `rev-${ho.id}`}
                              onClick={() => handleReviewSubmit(ho.id)}
                              className="w-full py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60"
                            >
                              {actionBusyId === `rev-${ho.id}` ? 'Submitting...' : 'Submit Review'}
                            </button>
                          </div>
                        )}
                      </aside>
                    </div>
                  );
                })
              )}
            </section>
          )}

          {/* PANEL 2: Received Requests (Seller One-Buyer Enforcement) */}
          {tab === 'received' && (
            <section className="flex flex-col gap-gutter-md">
              <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[20px] text-light-primary" aria-hidden="true">
                  rule
                </span>
                <p className="font-body text-body-md text-light-on-surface">
                  <strong>One-buyer rule:</strong> Accepting one request for a listing automatically closes all competing requests.
                </p>
              </div>

              {receivedRequests.length === 0 ? (
                <div className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-xl text-center">
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    You have not received any requests on your listings yet.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                  {receivedRequests.map((req) => (
                    <article
                      key={req.id}
                      className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-md flex flex-col gap-gutter-md"
                    >
                      <div className="flex items-start justify-between gap-gutter-sm">
                        <div>
                          <span className="font-label text-label-sm text-light-primary uppercase">
                            Your Listing · {req.listingType === 'Sell' ? `₹${req.listingPriceInr}` : req.listingType}
                          </span>
                          <h3 className="font-title text-title-md text-light-on-surface">
                            {req.listingTitle}
                          </h3>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-sm font-label text-label-sm ${
                            req.status === 'Accepted'
                              ? 'bg-success-container text-on-success-container'
                              : req.status === 'Pending'
                              ? 'bg-warning-container text-on-warning-container'
                              : 'bg-light-surface-container text-light-on-surface-variant'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>

                      <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
                        <div className="flex items-center justify-between">
                          <span className="font-label text-label-md text-light-on-surface">
                            Requester: {req.requesterName} (Verified)
                          </span>
                          <span className="font-mono text-mono-sm text-light-on-surface-variant">
                            {formatRelativeTime(req.createdAt)}
                          </span>
                        </div>
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          Slot: {req.handoverSlot}
                        </span>
                        {req.swapOffer && (
                          <span className="font-body text-body-sm text-warning">
                            Swap offer: {req.swapOffer}
                          </span>
                        )}
                        {req.note && (
                          <p className="font-body text-body-sm text-light-on-surface-variant italic">
                            &ldquo;{req.note}&rdquo;
                          </p>
                        )}
                      </div>

                      {req.status === 'Pending' && (
                        <div className="flex items-center justify-end gap-gutter-sm">
                          <button
                            type="button"
                            disabled={actionBusyId === req.id}
                            onClick={() => handleRejectRequest(req.id)}
                            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-error hover:text-light-error font-label text-label-md"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            disabled={actionBusyId === req.id}
                            onClick={() => handleAcceptRequest(req.id)}
                            className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container font-label text-label-md"
                          >
                            {actionBusyId === req.id ? 'Accepting...' : 'Accept Buyer'}
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* PANEL 3: Sent Requests */}
          {tab === 'sent' && (
            <section className="flex flex-col gap-gutter-md">
              {sentRequests.length === 0 ? (
                <div className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-xl text-center">
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    You have not sent any requests yet.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                  {sentRequests.map((req) => (
                    <article
                      key={req.id}
                      className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-md flex items-center justify-between gap-gutter-md"
                    >
                      <div className="flex flex-col gap-1">
                        <span className="font-label text-label-sm text-light-primary uppercase">
                          {req.listingType} ·{' '}
                          {req.listingType === 'Sell'
                            ? `₹${req.listingPriceInr}`
                            : req.listingType === 'Donate'
                            ? 'Free'
                            : 'Swap'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelectListing(req.listingId)}
                          className="font-title text-title-md text-light-on-surface hover:text-light-primary hover:underline text-left"
                        >
                          {req.listingTitle}
                        </button>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          Seller: {req.sellerName} · Status: <strong>{req.status}</strong>
                        </p>
                      </div>
                      {req.status === 'Pending' ? (
                        <button
                          type="button"
                          disabled={actionBusyId === req.id}
                          onClick={() => handleCancelRequest(req.id)}
                          className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-error hover:text-light-error font-label text-label-md shrink-0"
                        >
                          Cancel Request
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 rounded bg-light-surface-container text-light-on-surface-variant font-label text-label-sm shrink-0">
                          {req.status}
                        </span>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* Handover Outcome Modal */}
      {outcomeModalHo && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleOutcomeSubmit}
            className="w-full max-w-md rounded border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md"
          >
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Report Handover Outcome
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Recording a cancellation, failure, or no-show closes the handover and keeps reviews locked.
            </p>
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md">Outcome</label>
              <select
                value={outcomeType}
                onChange={(e) => setOutcomeType(e.target.value as typeof outcomeType)}
                className="w-full rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
              >
                <option value="Cancelled">Mutual Cancellation</option>
                <option value="NoShow">Counterparty No-Show</option>
                <option value="Failed">Item Condition / Handover Failed</option>
              </select>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md">Reason (Required)</label>
              <textarea
                required
                minLength={4}
                rows={3}
                value={outcomeReason}
                onChange={(e) => setOutcomeReason(e.target.value)}
                placeholder="Explain what happened for audit traceability..."
                className="w-full rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
              />
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setOutcomeModalHo(null)}
                className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md"
              >
                Back
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-light-error text-light-on-error font-label text-label-md"
              >
                Confirm {outcomeType}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Handover Plan Edit Modal */}
      {planEditHo && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handlePlanSave}
            className="w-full max-w-md rounded border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md"
          >
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Update Campus Handover Plan
            </h2>
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md">Campus Location</label>
              <select
                value={planLocation}
                onChange={(e) => setPlanLocation(e.target.value)}
                className="w-full rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
              >
                {campusZones.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md">Planned Time Window</label>
              <input
                type="text"
                required
                value={planWindow}
                onChange={(e) => setPlanWindow(e.target.value)}
                className="w-full rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
              />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md">Coordination Notes</label>
              <textarea
                rows={3}
                value={planNotes}
                onChange={(e) => setPlanNotes(e.target.value)}
                className="w-full rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
              />
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setPlanEditHo(null)}
                className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md"
              >
                Save Plan
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

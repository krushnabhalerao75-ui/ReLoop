import { useCallback, useEffect, useState } from 'react';
import { apiFetch, formatRelativeTime, type ListingDetailResponse } from '../lib/api';
import type { Listing, PublicUser, Review } from '../types/reloop';
import { ImageWithFallback } from '../components/ImageWithFallback';

interface ListingDetailPageProps {
  listingId: string;
  role: 'public' | 'student' | 'admin';
  currentUser: PublicUser | null;
  campusZones: string[];
  onBack: () => void;
  onGoToAuth: () => void;
  onGoToRequests: () => void;
  onToggleFavorite: (listingId: string) => void;
}

export function ListingDetailPage({
  listingId,
  role,
  currentUser,
  campusZones,
  onBack,
  onGoToAuth,
  onGoToRequests,
  onToggleFavorite,
}: ListingDetailPageProps) {
  const [data, setData] = useState<ListingDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  // Request form state
  const [handoverSlot, setHandoverSlot] = useState('');
  const [swapOffer, setSwapOffer] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [requestSuccess, setRequestSuccess] = useState(false);

  // Report modal state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState('Misleading Information');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportDone, setReportDone] = useState(false);

  // Seller profile modal
  const [sellerModalOpen, setSellerModalOpen] = useState(false);
  const [sellerDetails, setSellerDetails] = useState<{
    seller: Record<string, unknown>;
    activeListings: Listing[];
    reviews: Review[];
  } | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ListingDetailResponse>(`/api/listings/${listingId}`);
      setData(res);
      setActiveImageIdx(0);
      setHandoverSlot(`Today · 1:15 PM – 2:00 PM (${res.listing.handoverSpot})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load listing details.');
    } finally {
      setLoading(false);
    }
  }, [listingId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const openSellerProfile = async () => {
    if (!data?.seller) return;
    setSellerModalOpen(true);
    try {
      const res = await apiFetch<{
        seller: Record<string, unknown>;
        activeListings: Listing[];
        reviews: Review[];
      }>(`/api/sellers/${data.seller.id}`);
      setSellerDetails(res);
    } catch {
      // Keep minimal fallback
    }
  };

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setSubmitting(true);
    setRequestError(null);
    try {
      await apiFetch('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          listingId: data.listing.id,
          handoverSlot,
          swapOffer: data.listing.type === 'Exchange' ? swapOffer : undefined,
          note,
        }),
      });
      setRequestSuccess(true);
      await loadDetail();
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setReportSubmitting(true);
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'listing',
          targetId: data.listing.id,
          reasonCategory: reportCategory,
          details: reportDetails,
        }),
      });
      setReportDone(true);
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setReportSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-page-margin py-gutter-xl">
        <div className="h-96 rounded border border-light-outline-variant bg-light-surface-container-low animate-pulse" />
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-page-margin py-gutter-xl">
        <div className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-xl flex flex-col items-start gap-gutter-md">
          <h1 className="font-headline text-headline-md text-light-on-surface">
            Listing unavailable
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {error || 'This listing is not currently available.'}
          </p>
          <button
            type="button"
            onClick={onBack}
            className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
          >
            Back to Browse
          </button>
        </div>
      </main>
    );
  }

  const { listing, seller, activeRequest, isFavorited } = data;
  const isOwner = currentUser?.id === listing.ownerId;
  const isVerifiedStudent =
    role === 'student' && currentUser && currentUser.verificationStatus === 'Verified' && !currentUser.isBlocked;

  const slotOptions = [
    `Today · 1:15 PM – 2:00 PM (${listing.handoverSpot})`,
    `Tomorrow · 4:30 PM – 5:15 PM (${listing.handoverSpot})`,
    `Friday · 11:00 AM – 12:00 PM (${campusZones[1] || 'Library Foyer'})`,
  ];

  return (
    <main className="flex-1 max-w-[1280px] w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      {/* Sub-bar */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant">
        <div className="flex items-center gap-gutter-md">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-gutter-xs text-light-primary hover:text-light-primary-container transition-colors duration-state-change font-label text-label-lg"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Browse</span>
          </button>
          <span className="h-5 w-px bg-light-outline-variant hidden sm:inline-block" aria-hidden="true" />
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            {listing.code}
          </span>
        </div>

        {role === 'student' && (
          <button
            type="button"
            onClick={() => {
              setReportOpen(true);
              setReportDone(false);
            }}
            className="inline-flex items-center justify-center gap-gutter-xs px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-secondary hover:text-light-secondary transition-colors duration-state-change font-label text-label-md"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              flag
            </span>
            <span>Report Listing</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        {/* Left Column: Media, Description & Safety */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
          <div className="border border-light-outline-variant rounded bg-light-surface-container-lowest overflow-hidden">
            <div className="relative aspect-[4/3] bg-light-surface-container-low">
              <ImageWithFallback
                src={listing.images[activeImageIdx] || listing.images[0]}
                alt={listing.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute top-3 left-3 flex items-center gap-gutter-xs">
                <span className="px-2.5 py-1 rounded-sm bg-light-primary text-light-on-primary font-label text-label-sm uppercase">
                  {listing.format === 'bundle' ? `Bundle · ${listing.bundleItems.length}` : listing.type}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-sm font-label text-label-sm ${
                    listing.moderationStatus === 'Approved'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-warning-container text-on-warning-container'
                  }`}
                >
                  {listing.moderationStatus}
                </span>
                {listing.isClearance && (
                  <span className="px-2.5 py-1 rounded-sm bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">
                    Clearance
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => onToggleFavorite(listing.id)}
                aria-pressed={isFavorited}
                aria-label="Save listing to favorites"
                className={`absolute top-3 right-3 w-10 h-10 rounded bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-center transition-colors duration-state-change ${
                  isFavorited ? 'text-light-secondary border-light-secondary' : 'text-light-on-surface-variant hover:text-light-secondary'
                }`}
              >
                <span
                  className="material-symbols-outlined text-[20px]"
                  style={{ fontVariationSettings: isFavorited ? "'FILL' 1" : "'FILL' 0" }}
                  aria-hidden="true"
                >
                  favorite
                </span>
              </button>
            </div>

            <div className="p-gutter-sm border-t border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                {listing.images.map((imgUrl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    className={`w-16 h-12 rounded-sm overflow-hidden bg-light-surface-container-lowest border-2 ${
                      idx === activeImageIdx ? 'border-light-primary' : 'border-light-outline-variant'
                    }`}
                  >
                    <ImageWithFallback src={imgUrl} alt={`${listing.title} angle ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
              <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                ID: {listing.code}
              </span>
            </div>
          </div>

          <section className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-start justify-between gap-gutter-md border-b border-light-outline-variant pb-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <h1 className="font-headline text-headline-lg text-light-on-surface text-balance">
                  {listing.title}
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Posted {formatRelativeTime(listing.createdAt)} · {listing.category} · MET IOM Campus
                </p>
              </div>
              <div className="flex flex-col items-end">
                <span className="font-mono text-headline-lg text-light-primary tabular-nums">
                  {listing.type === 'Sell'
                    ? `₹${listing.priceInr.toLocaleString('en-IN')}`
                    : listing.type === 'Donate'
                    ? 'Free'
                    : 'Swap'}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {listing.type === 'Sell'
                    ? 'In-person settlement'
                    : listing.type === 'Donate'
                    ? 'Campus donation'
                    : 'Direct peer swap'}
                </span>
              </div>
            </div>

            {/* 4 Key Attributes Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md">
              <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
                <span className="font-label text-label-sm text-light-on-surface-variant block">
                  Condition
                </span>
                <span className="font-title text-title-md text-light-on-surface">
                  {listing.condition}
                </span>
              </div>
              <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
                <span className="font-label text-label-sm text-light-on-surface-variant block">
                  Listing Type
                </span>
                <span className="font-title text-title-md text-light-on-surface">
                  {listing.type}
                </span>
              </div>
              <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
                <span className="font-label text-label-sm text-light-on-surface-variant block">
                  Handover Spot
                </span>
                <span className="font-title text-title-md text-light-on-surface">
                  {listing.handoverSpot}
                </span>
              </div>
              <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
                <span className="font-label text-label-sm text-light-on-surface-variant block">
                  Availability
                </span>
                <span
                  className={`font-title text-title-md ${
                    listing.availability === 'Open' ? 'text-success' : 'text-warning'
                  }`}
                >
                  {listing.availability}
                </span>
              </div>
            </div>

            {listing.type === 'Exchange' && listing.swapFor && (
              <div className="p-gutter-md rounded bg-warning-container text-on-warning-container">
                <span className="font-label text-label-md block">Looking to swap for:</span>
                <p className="font-body text-body-md">{listing.swapFor}</p>
              </div>
            )}

            {listing.format === 'bundle' && listing.bundleItems.length > 0 && (
              <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs">
                <span className="font-title text-title-md text-light-on-surface">
                  Included in Bundle ({listing.bundleItems.length} items)
                </span>
                <ul className="list-disc list-inside font-body text-body-md text-light-on-surface-variant space-y-1">
                  {listing.bundleItems.map((bi, idx) => (
                    <li key={idx}>{bi}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-md text-light-on-surface">Item Description</h2>
              <p className="font-body text-body-md text-light-on-surface-variant max-w-prose text-pretty">
                {listing.description}
              </p>
            </div>
          </section>

          <section className="border border-light-outline-variant rounded bg-light-surface-container-low p-gutter-md flex items-start gap-gutter-md">
            <span className="material-symbols-outlined text-[24px] text-light-primary shrink-0 mt-0.5" aria-hidden="true">
              shield
            </span>
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-md text-light-on-surface">
                Campus Handover Safety Guidance
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
                Meet only in public campus zones (MET Canteen, Library Foyer, Main Atrium) during college hours. ReLoop does not process online payments—inspect the item in person before settling, and ensure both buyer and seller confirm completion in-app.
              </p>
            </div>
          </section>
        </div>

        {/* Right Column: Seller Profile & Structured Request Form */}
        <aside className="lg:col-span-5 flex flex-col gap-gutter-lg">
          {seller && (
            <section className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-md flex items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-md">
                <div className="w-12 h-12 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0 font-headline text-title-lg">
                  {seller.fullName
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div className="flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-gutter-xs">
                    <button
                      type="button"
                      onClick={openSellerProfile}
                      className="font-title text-title-md text-light-on-surface hover:text-light-primary hover:underline text-left"
                    >
                      {seller.fullName}
                    </button>
                    {seller.verificationStatus === 'Verified' && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm bg-success-container text-on-success-container">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          verified
                        </span>
                        <span className="font-label text-label-sm">Verified</span>
                      </span>
                    )}
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {seller.programBatch} · {seller.completedHandoversCount} completed handovers
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                  {seller.averageRating} ★
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant block tabular-nums">
                  {seller.reviewsCount} reviews
                </span>
              </div>
            </section>
          )}

          <section className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs border-b border-light-outline-variant pb-gutter-sm">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Submit a Request
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Sellers accept exactly one buyer per listing. Submitting a request does not process payment.
              </p>
            </div>

            {listing.moderationStatus !== 'Approved' ? (
              <div className="p-gutter-md rounded bg-warning-container text-on-warning-container font-body text-body-md">
                This listing is currently <strong>{listing.moderationStatus}</strong> and cannot receive requests until approved by an administrator.
              </div>
            ) : listing.availability !== 'Open' ? (
              <div className="p-gutter-md rounded bg-warning-container text-on-warning-container font-body text-body-md">
                This listing is currently <strong>{listing.availability}</strong>. A buyer has already been selected or the exchange is closed.
              </div>
            ) : isOwner ? (
              <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-sm">
                <p className="font-body text-body-md text-light-on-surface">
                  This is your listing. Review incoming student requests and accept one buyer in My Requests.
                </p>
                <button
                  type="button"
                  onClick={onGoToRequests}
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md self-start"
                >
                  Manage Received Requests
                </button>
              </div>
            ) : !isVerifiedStudent ? (
              <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-sm">
                <p className="font-body text-body-md text-light-on-surface">
                  {role === 'public'
                    ? 'Sign in with your MET IOM student account and complete ID verification to send a handover request.'
                    : currentUser?.isBlocked
                    ? `Your account is currently restricted: ${currentUser.blockReason || 'Contact Admin.'}`
                    : `Your verification status is ${currentUser?.verificationStatus}. Only Verified students can submit requests.`}
                </p>
                <button
                  type="button"
                  onClick={onGoToAuth}
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md self-start"
                >
                  {role === 'public' ? 'Sign In / Verify ID' : 'Check Verification Status'}
                </button>
              </div>
            ) : activeRequest ? (
              <div className="p-gutter-md rounded bg-success-container text-on-success-container flex flex-col gap-gutter-sm">
                <div className="flex items-center gap-gutter-xs">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    check_circle
                  </span>
                  <span className="font-title text-title-md">
                    Active Request ({activeRequest.status})
                  </span>
                </div>
                <p className="font-body text-body-sm">
                  Requested window: {activeRequest.handoverSlot}. Manage or cancel in My Requests.
                </p>
                <button
                  type="button"
                  onClick={onGoToRequests}
                  className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md self-start"
                >
                  Open My Requests
                </button>
              </div>
            ) : (
              <form onSubmit={handleRequestSubmit} className="flex flex-col gap-gutter-md">
                <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Listing Type
                  </span>
                  <span className="font-label text-label-md text-light-primary">
                    {listing.type === 'Sell'
                      ? `Sell · ₹${listing.priceInr.toLocaleString('en-IN')} (In-person)`
                      : listing.type === 'Donate'
                      ? 'Donate · Free (In-person)'
                      : 'Exchange · Peer Swap'}
                  </span>
                </div>

                <div className="flex flex-col gap-gutter-xs">
                  <label htmlFor="handover-slot" className="font-label text-label-md text-light-on-surface">
                    Preferred Campus Handover Window
                  </label>
                  <select
                    id="handover-slot"
                    value={handoverSlot}
                    onChange={(e) => setHandoverSlot(e.target.value)}
                    className="w-full rounded bg-light-surface-container-lowest border border-light-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  >
                    {slotOptions.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>

                {listing.type === 'Exchange' && (
                  <div className="flex flex-col gap-gutter-xs">
                    <label htmlFor="swap-offer" className="font-label text-label-md text-light-on-surface">
                      Item You Offer to Swap
                    </label>
                    <input
                      id="swap-offer"
                      type="text"
                      required
                      value={swapOffer}
                      onChange={(e) => setSwapOffer(e.target.value)}
                      placeholder="e.g., LED Study Lamp (Like New)"
                      className="w-full rounded bg-light-surface-container-lowest border border-light-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex flex-col gap-gutter-xs">
                  <label htmlFor="request-note" className="font-label text-label-md text-light-on-surface">
                    Note to Seller (Optional)
                  </label>
                  <textarea
                    id="request-note"
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Share your campus availability or quick question for the seller."
                    className="w-full rounded bg-light-surface-container-lowest border border-light-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none"
                  />
                </div>

                {requestError && (
                  <div className="p-gutter-sm rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                    {requestError}
                  </div>
                )}

                {requestSuccess && (
                  <div className="p-gutter-sm rounded bg-success-container text-on-success-container font-body text-body-sm">
                    Request sent! Seller has been notified.
                  </div>
                )}

                <div className="p-gutter-sm rounded bg-warning-container text-on-warning-container flex items-start gap-gutter-sm">
                  <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">
                    info
                  </span>
                  <p className="font-body text-body-sm">
                    One active request per listing is allowed. You can cancel anytime before the seller accepts.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-3 rounded bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container disabled:opacity-60 transition-colors duration-state-change font-label text-label-lg"
                >
                  {submitting ? 'Sending Request...' : 'Send Request to Seller'}
                </button>
              </form>
            )}
          </section>
        </aside>
      </div>

      {/* Report Modal */}
      {reportOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
              <h2 className="font-headline text-title-lg text-light-on-surface">Report Listing</h2>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="text-light-on-surface-variant hover:text-light-on-surface"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            {reportDone ? (
              <div className="flex flex-col gap-gutter-md">
                <p className="font-body text-body-md text-success">
                  Report submitted to MET IOM moderators. Thank you for helping keep ReLoop safe.
                </p>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md self-end"
                >
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={handleReportSubmit} className="flex flex-col gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md text-light-on-surface">Reason</label>
                  <select
                    value={reportCategory}
                    onChange={(e) => setReportCategory(e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  >
                    <option>Misleading Information</option>
                    <option>Prohibited or Unsafe Item</option>
                    <option>Condition Clarification</option>
                    <option>Suspected Non-Campus Account</option>
                  </select>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md text-light-on-surface">Details</label>
                  <textarea
                    required
                    rows={3}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Describe the concern for admin review..."
                    className="w-full rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </div>
                <div className="flex justify-end gap-gutter-sm">
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reportSubmitting}
                    className="px-4 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md"
                  >
                    {reportSubmitting ? 'Submitting...' : 'Submit Report'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Seller Profile Modal */}
      {sellerModalOpen && seller && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface">{seller.fullName}</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {seller.programBatch} · {seller.completedHandoversCount} completed handovers · {seller.averageRating} ★
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSellerModalOpen(false)}
                className="text-light-on-surface-variant hover:text-light-on-surface"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            {sellerDetails ? (
              <div className="flex flex-col gap-gutter-md">
                {Boolean(sellerDetails.seller.bio) && (
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {String(sellerDetails.seller.bio)}
                  </p>
                )}
                <div>
                  <h3 className="font-title text-title-md text-light-on-surface mb-2">
                    Recent Peer Reviews ({sellerDetails.reviews.length})
                  </h3>
                  {sellerDetails.reviews.length === 0 ? (
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      No reviews yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {sellerDetails.reviews.map((rev) => (
                        <div
                          key={rev.id}
                          className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-label text-label-md text-light-on-surface">
                              {rev.reviewerName}
                            </span>
                            <span className="font-mono text-mono-sm text-light-primary">
                              {rev.rating} ★
                            </span>
                          </div>
                          <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                            {rev.comment}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <p className="font-body text-body-md text-light-on-surface-variant">Loading seller profile...</p>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

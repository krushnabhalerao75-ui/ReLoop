import { useCallback, useEffect, useState } from 'react';
import { apiFetch, formatRelativeTime, type DashboardResponse } from '../lib/api';
import type { Listing, PublicUser } from '../types/reloop';
import { ImageWithFallback } from '../components/ImageWithFallback';

interface DashboardPageProps {
  mode: 'dashboard' | 'my-listings';
  currentUser: PublicUser | null;
  campusZones: string[];
  onGoToAuth: () => void;
  onGoToPost: () => void;
  onEditListing: (listing: Listing) => void;
  onSelectListing: (id: string) => void;
  onProfileUpdated: () => Promise<void>;
  onNotificationsChanged: () => void;
}

export function DashboardPage({
  mode,
  currentUser,
  campusZones,
  onGoToAuth,
  onGoToPost,
  onEditListing,
  onSelectListing,
  onProfileUpdated,
  onNotificationsChanged,
}: DashboardPageProps) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [preferredSpot, setPreferredSpot] = useState(currentUser?.preferredSpot || campusZones[0] || 'MET Canteen');
  const [bio, setBio] = useState(currentUser?.bio || '');
  const [savingPref, setSavingPref] = useState(false);
  const [prefSaved, setPrefSaved] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DashboardResponse>('/api/dashboard');
      setData(res);
      setPreferredSpot(res.user.preferredSpot);
      setBio(res.user.bio || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (!currentUser) {
    return (
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-page-margin py-gutter-xl">
        <div className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-xl flex flex-col items-start gap-gutter-md">
          <h1 className="font-headline text-headline-md text-light-on-surface">
            Sign in to access your ReLoop {mode === 'my-listings' ? 'Listings' : 'Dashboard'}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Manage your listings, saved favorites, notifications, and campus handover preferences.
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

  const handleMarkAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      await loadDashboard();
      onNotificationsChanged();
    } catch {
      // ignore
    }
  };

  const handleMarkOneRead = async (id: string) => {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
      await loadDashboard();
      onNotificationsChanged();
    } catch {
      // ignore
    }
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPref(true);
    setPrefSaved(false);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ preferredSpot, bio }),
      });
      await onProfileUpdated();
      setPrefSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update preferences.');
    } finally {
      setSavingPref(false);
    }
  };

  const handleRemoveFavorite = async (listingId: string) => {
    try {
      await apiFetch(`/api/favorites/${listingId}`, { method: 'DELETE' });
      await loadDashboard();
      onNotificationsChanged();
    } catch {
      // ignore
    }
  };

  const myListings = data?.myListings || [];
  const favorites = data?.favorites || [];
  const notifications = data?.notifications || [];
  const completedCount = data?.handovers.filter((h) => h.status === 'Completed').length || 0;
  const approvedListingsCount = myListings.filter((l) => l.moderationStatus === 'Approved').length;
  const pendingListingsCount = myListings.filter((l) => l.moderationStatus === 'Pending').length;

  return (
    <main className="flex-1 max-w-[1280px] w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
      {error && (
        <div className="p-gutter-md rounded bg-light-error-container text-light-on-error-container font-body text-body-md">
          {error}
        </div>
      )}

      {/* Personal Activity Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-light-outline-variant rounded bg-light-surface-container-lowest divide-y lg:divide-y-0 lg:divide-x divide-light-outline-variant">
        <div className="p-gutter-md flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
            My Listings
          </span>
          <span className="font-headline text-headline-lg text-light-primary tabular-nums">
            {myListings.length}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {approvedListingsCount} approved · {pendingListingsCount} pending
          </span>
        </div>
        <div className="p-gutter-md flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
            Saved Favorites
          </span>
          <span className="font-headline text-headline-lg text-light-secondary tabular-nums">
            {favorites.length}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Saved for quick access
          </span>
        </div>
        <div className="p-gutter-md flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
            Completed Handovers
          </span>
          <span className="font-headline text-headline-lg text-success tabular-nums">
            {completedCount}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Dual confirmed
          </span>
        </div>
        <div className="p-gutter-md flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">
            Verification
          </span>
          <span
            className={`font-headline text-headline-lg ${
              currentUser.isBlocked
                ? 'text-light-error'
                : currentUser.verificationStatus === 'Verified'
                ? 'text-success'
                : 'text-warning'
            }`}
          >
            {currentUser.isBlocked ? 'Blocked' : currentUser.verificationStatus}
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant">
            {currentUser.enrolmentNumber}
          </span>
        </div>
      </section>

      {loading && !data ? (
        <div className="h-64 rounded border border-light-outline-variant bg-light-surface-container-low animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
          {/* Left 7 Cols: My Listings & Saved Favorites */}
          <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
            <section className="border border-light-outline-variant rounded bg-light-surface-container-lowest flex flex-col">
              <div className="p-gutter-md border-b border-light-outline-variant flex items-center justify-between">
                <h1 className="font-headline text-title-lg text-light-on-surface">My Listings</h1>
                <button
                  type="button"
                  onClick={onGoToPost}
                  className="font-label text-label-md text-light-primary hover:underline"
                >
                  + New Listing
                </button>
              </div>
              {myListings.length === 0 ? (
                <div className="p-gutter-lg text-center flex flex-col items-center gap-gutter-sm">
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    You have not posted any listings or bundles yet.
                  </p>
                  <button
                    type="button"
                    onClick={onGoToPost}
                    className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
                  >
                    Create Your First Listing
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-light-outline-variant">
                  {myListings.map((item) => {
                    const reqCount =
                      data?.receivedRequests.filter((r) => r.listingId === item.id).length || 0;
                    return (
                      <div
                        key={item.id}
                        className="p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md"
                      >
                        <div className="flex items-center gap-gutter-md">
                          <ImageWithFallback
                            src={item.images[0]}
                            alt={item.title}
                            className="w-14 h-14 rounded object-cover border border-light-outline-variant"
                          />
                          <div>
                            <button
                              type="button"
                              onClick={() => onSelectListing(item.id)}
                              className="font-title text-title-md text-light-on-surface hover:text-light-primary hover:underline text-left"
                            >
                              {item.title}
                            </button>
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              {item.type} ·{' '}
                              {item.type === 'Sell'
                                ? `₹${item.priceInr}`
                                : item.type === 'Donate'
                                ? 'Free'
                                : 'Swap'}{' '}
                              · {reqCount} requests · {item.availability}
                            </p>
                            {item.moderationStatus === 'Rejected' && item.moderationReason && (
                              <p className="font-body text-body-sm text-light-error mt-0.5">
                                Reason: {item.moderationReason}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-gutter-sm shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-sm font-label text-label-sm ${
                              item.moderationStatus === 'Approved'
                                ? 'bg-success-container text-on-success-container'
                                : item.moderationStatus === 'Pending'
                                ? 'bg-warning-container text-on-warning-container'
                                : 'bg-light-error-container text-light-on-error-container'
                            }`}
                          >
                            {item.moderationStatus}
                          </span>
                          {item.availability === 'Open' && (
                            <button
                              type="button"
                              onClick={() => onEditListing(item)}
                              className="px-2.5 py-1 rounded border border-light-outline-variant text-light-on-surface hover:border-light-primary font-label text-label-sm"
                            >
                              Edit
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {mode === 'dashboard' && (
              <section className="border border-light-outline-variant rounded bg-light-surface-container-lowest flex flex-col">
                <div className="p-gutter-md border-b border-light-outline-variant">
                  <h2 className="font-headline text-title-lg text-light-on-surface">
                    Saved Favorites
                  </h2>
                </div>
                {favorites.length === 0 ? (
                  <div className="p-gutter-lg text-center">
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      No saved listings yet. Tap the heart icon on any approved listing to save it here.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-light-outline-variant">
                    {favorites.map((fav) => (
                      <div
                        key={fav.id}
                        className="p-gutter-md flex items-center justify-between gap-gutter-md"
                      >
                        <div className="flex items-center gap-gutter-md">
                          <ImageWithFallback
                            src={fav.images[0]}
                            alt={fav.title}
                            className="w-14 h-14 rounded object-cover border border-light-outline-variant"
                          />
                          <div>
                            <h3 className="font-title text-title-md text-light-on-surface">
                              {fav.title}
                            </h3>
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              {fav.type === 'Sell' ? `₹${fav.priceInr}` : fav.type} · {fav.ownerName} ·{' '}
                              {fav.handoverSpot}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-gutter-xs shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRemoveFavorite(fav.id)}
                            className="px-2.5 py-1.5 rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-error font-label text-label-sm"
                          >
                            Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectListing(fav.id)}
                            className="px-3 py-1.5 rounded border border-light-outline-variant text-light-primary hover:border-light-primary font-label text-label-md"
                          >
                            Inspect
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Right 5 Cols: In-App Notifications & Profile */}
          <aside className="lg:col-span-5 flex flex-col gap-gutter-lg">
            <section className="border border-light-outline-variant rounded bg-light-surface-container-lowest flex flex-col">
              <div className="p-gutter-md border-b border-light-outline-variant flex items-center justify-between">
                <h2 className="font-headline text-title-lg text-light-on-surface">Notifications</h2>
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="font-label text-label-md text-light-primary hover:underline"
                >
                  Mark all read
                </button>
              </div>
              {notifications.length === 0 ? (
                <div className="p-gutter-lg text-center">
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    No notifications yet.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-light-outline-variant max-h-96 overflow-y-auto">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => {
                        if (!n.isRead) handleMarkOneRead(n.id);
                      }}
                      className={`p-gutter-md flex items-start gap-gutter-sm cursor-pointer ${
                        !n.isRead ? 'bg-light-surface-container-low' : ''
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full mt-2 shrink-0 ${
                          !n.isRead ? 'bg-light-primary' : 'bg-light-outline-variant'
                        }`}
                      />
                      <div>
                        <p className="font-body text-body-md text-light-on-surface">
                          <strong>{n.title}:</strong> {n.body}
                        </p>
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          {formatRelativeTime(n.createdAt)} {!n.isRead ? '· Unread' : ''}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Profile Preferences (non-identity fields editable) */}
            <form
              onSubmit={handleSavePrefs}
              className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-md flex flex-col gap-gutter-md"
            >
              <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                <h2 className="font-title text-title-md text-light-on-surface">Campus Profile</h2>
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Identity locked
                </span>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="pref-spot" className="font-label text-label-md text-light-on-surface">
                  Default Handover Location
                </label>
                <select
                  id="pref-spot"
                  value={preferredSpot}
                  onChange={(e) => {
                    setPreferredSpot(e.target.value);
                    setPrefSaved(false);
                  }}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                >
                  {campusZones.map((zone) => (
                    <option key={zone} value={zone}>
                      {zone}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="pref-bio" className="font-label text-label-md text-light-on-surface">
                  Short Campus Bio
                </label>
                <textarea
                  id="pref-bio"
                  rows={2}
                  value={bio}
                  onChange={(e) => {
                    setBio(e.target.value);
                    setPrefSaved(false);
                  }}
                  placeholder="Preferred handover timings on campus..."
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                />
              </div>
              <button
                type="submit"
                disabled={savingPref}
                className="w-full py-2 rounded border border-light-primary text-light-primary hover:bg-light-primary hover:text-light-on-primary font-label text-label-md transition-colors duration-state-change"
              >
                {savingPref ? 'Saving...' : prefSaved ? 'Preferences Saved' : 'Save Preferences'}
              </button>
            </form>
          </aside>
        </div>
      )}
    </main>
  );
}

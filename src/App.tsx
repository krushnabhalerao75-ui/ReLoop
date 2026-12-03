import { useCallback, useEffect, useState } from 'react';
import { Shell, type AppView } from './components/Shell';
import {
  apiFetch,
  setAuthToken,
  type AuthMeResponse,
  type ConfigResponse,
} from './lib/api';
import { AdminConsolePage } from './pages/AdminConsolePage';
import { AuthVerificationPage } from './pages/AuthVerificationPage';
import { BrowsePage } from './pages/BrowsePage';
import { DashboardPage } from './pages/DashboardPage';
import { ListingDetailPage } from './pages/ListingDetailPage';
import { PostListingPage } from './pages/PostListingPage';
import { RequestsHandoverPage } from './pages/RequestsHandoverPage';
import type { Listing, PublicUser } from './types/reloop';

export default function App() {
  const [view, setView] = useState<AppView>('browse');
  const [clearanceMode, setClearanceMode] = useState(false);
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [editingListing, setEditingListing] = useState<Listing | null>(null);
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);

  const [config, setConfig] = useState<ConfigResponse>({
    institute: {
      id: 'met-iom',
      name: 'MET Institute of Management',
      shortName: 'MET IOM',
      campusZones: ['MET Canteen', 'Library Foyer', 'Hostel Block B', 'Main Atrium', 'Admin Porch'],
    },
    categories: [],
    adminClaimed: false,
    hasEnvAdminPasscode: false,
  });

  const [auth, setAuth] = useState<AuthMeResponse>({
    authenticated: false,
    role: 'public',
    user: null,
    unreadNotifications: 0,
  });
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  const refreshConfig = useCallback(async () => {
    try {
      const cfg = await apiFetch<ConfigResponse>('/api/config');
      setConfig(cfg);
    } catch {
      // keep fallback
    }
  }, []);

  const refreshAuthAndFavorites = useCallback(async () => {
    try {
      const me = await apiFetch<AuthMeResponse>('/api/auth/me');
      setAuth(me);
      if (me.role === 'student') {
        const favRes = await apiFetch<{ favoriteIds: string[] }>('/api/favorites');
        setFavoriteIds(new Set(favRes.favoriteIds));
      } else {
        setFavoriteIds(new Set());
      }
    } catch {
      setAuth({ authenticated: false, role: 'public', user: null, unreadNotifications: 0 });
      setFavoriteIds(new Set());
    }
  }, []);

  useEffect(() => {
    refreshConfig();
    refreshAuthAndFavorites();
    // Restore deep-linked listing if present in URL
    const params = new URLSearchParams(window.location.search);
    const listingParam = params.get('listing');
    if (listingParam) {
      setSelectedListingId(listingParam);
      setView('detail');
    }
    if (params.get('clearance') === 'true') {
      setClearanceMode(true);
    }
  }, [refreshConfig, refreshAuthAndFavorites]);

  const handleNavigate = (
    nextView: AppView,
    opts?: { clearance?: boolean; listingId?: string }
  ) => {
    setEditingListing(null);
    if (opts?.clearance !== undefined) {
      setClearanceMode(opts.clearance);
    }
    if (opts?.listingId) {
      setSelectedListingId(opts.listingId);
    }
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleFavorite = async (listingId: string) => {
    if (auth.role !== 'student') {
      setView('auth');
      return;
    }
    const currentlyFav = favoriteIds.has(listingId);
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (currentlyFav) next.delete(listingId);
      else next.add(listingId);
      return next;
    });
    try {
      if (currentlyFav) {
        await apiFetch(`/api/favorites/${listingId}`, { method: 'DELETE' });
      } else {
        await apiFetch(`/api/favorites/${listingId}`, { method: 'POST' });
      }
    } catch {
      await refreshAuthAndFavorites();
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    await refreshAuthAndFavorites();
    setView('browse');
  };

  const studentUser: PublicUser | null =
    auth.role === 'student' && auth.user && 'verificationStatus' in auth.user ? auth.user : null;

  return (
    <Shell
      activeView={view}
      clearanceMode={clearanceMode}
      onNavigate={handleNavigate}
      role={auth.role}
      user={auth.user}
      unreadNotifications={auth.unreadNotifications}
      instituteShortName={config.institute.shortName}
      instituteName={config.institute.name}
      onLogout={handleLogout}
      onOpenSafety={() => setSafetyModalOpen(true)}
    >
      {view === 'browse' && (
        <BrowsePage
          categories={config.categories}
          clearanceMode={clearanceMode}
          onClearanceModeChange={(val) => setClearanceMode(val)}
          onSelectListing={(id) => {
            setSelectedListingId(id);
            setView('detail');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          favoriteIds={favoriteIds}
          onToggleFavorite={handleToggleFavorite}
          canFavorite={auth.role === 'student'}
        />
      )}

      {view === 'detail' && selectedListingId && (
        <ListingDetailPage
          listingId={selectedListingId}
          role={auth.role}
          currentUser={studentUser}
          campusZones={config.institute.campusZones}
          onBack={() => setView('browse')}
          onGoToAuth={() => setView('auth')}
          onGoToRequests={() => setView('my-requests')}
          onToggleFavorite={handleToggleFavorite}
        />
      )}

      {view === 'auth' && (
        <AuthVerificationPage
          role={auth.role}
          currentUser={studentUser}
          onAuthChanged={refreshAuthAndFavorites}
          onNavigateBrowse={() => setView('browse')}
          onNavigatePost={() => setView('post')}
        />
      )}

      {view === 'post' && (
        <PostListingPage
          currentUser={studentUser}
          categories={config.categories}
          campusZones={config.institute.campusZones}
          editingListing={editingListing}
          onCancel={() => {
            setEditingListing(null);
            setView('browse');
          }}
          onGoToAuth={() => setView('auth')}
          onSubmitted={() => {
            setEditingListing(null);
            setView('dashboard');
            refreshAuthAndFavorites();
          }}
        />
      )}

      {view === 'my-requests' && (
        <RequestsHandoverPage
          currentUser={studentUser}
          campusZones={config.institute.campusZones}
          onGoToAuth={() => setView('auth')}
          onSelectListing={(id) => {
            setSelectedListingId(id);
            setView('detail');
          }}
          onDataChanged={refreshAuthAndFavorites}
        />
      )}

      {(view === 'dashboard' || view === 'my-listings') && (
        <DashboardPage
          mode={view}
          currentUser={studentUser}
          campusZones={config.institute.campusZones}
          onGoToAuth={() => setView('auth')}
          onGoToPost={() => {
            setEditingListing(null);
            setView('post');
          }}
          onEditListing={(lst) => {
            setEditingListing(lst);
            setView('post');
          }}
          onSelectListing={(id) => {
            setSelectedListingId(id);
            setView('detail');
          }}
          onProfileUpdated={refreshAuthAndFavorites}
          onNotificationsChanged={refreshAuthAndFavorites}
        />
      )}

      {view === 'admin' && (
        <AdminConsolePage
          role={auth.role}
          onAuthChanged={async () => {
            await refreshAuthAndFavorites();
            await refreshConfig();
          }}
          onExitAdmin={() => setView('browse')}
        />
      )}

      {/* Safety Guidance Modal */}
      {safetyModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[24px] text-light-primary" aria-hidden="true">
                  shield
                </span>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  MET IOM Campus Handover Safety Guidance
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSafetyModalOpen(false)}
                className="text-light-on-surface-variant hover:text-light-on-surface"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <ul className="space-y-2 font-body text-body-md text-light-on-surface-variant list-disc list-inside">
              <li>Meet only in designated public campus zones: MET Canteen, Library Foyer, Main Atrium, or Hostel Block B reception during college hours.</li>
              <li>ReLoop never collects online payments, escrow, or shipping fees. Inspect the item physically before completing an exchange.</li>
              <li>Both buyer and seller must independently confirm handover completion in-app before reviews unlock.</li>
              <li>Never share private ID card images externally; report suspicious listings immediately to MET IOM moderators.</li>
            </ul>
            <button
              type="button"
              onClick={() => setSafetyModalOpen(false)}
              className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md self-end"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </Shell>
  );
}

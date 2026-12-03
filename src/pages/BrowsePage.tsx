import { useCallback, useEffect, useState } from 'react';
import { apiFetch, type BrowseResponse } from '../lib/api';
import type { Category, Listing } from '../types/reloop';
import { ImageWithFallback } from '../components/ImageWithFallback';

interface BrowsePageProps {
  categories: Category[];
  clearanceMode: boolean;
  onClearanceModeChange: (val: boolean) => void;
  onSelectListing: (id: string) => void;
  favoriteIds: Set<string>;
  onToggleFavorite: (listingId: string) => void;
  canFavorite: boolean;
}

function readInitialQueryState(clearanceMode: boolean) {
  const params = new URLSearchParams(window.location.search);
  return {
    q: params.get('q') || '',
    category: params.get('category') || 'all',
    type: params.get('type') || 'all',
    condition: params.get('condition') || 'all',
    sort: params.get('sort') || 'newest',
    clearance: clearanceMode || params.get('clearance') === 'true',
    page: Math.max(1, Number(params.get('page')) || 1),
    minPrice: params.get('minPrice') || '',
    maxPrice: params.get('maxPrice') || '',
  };
}

export function BrowsePage({
  categories,
  clearanceMode,
  onClearanceModeChange,
  onSelectListing,
  favoriteIds,
  onToggleFavorite,
  canFavorite,
}: BrowsePageProps) {
  const initial = readInitialQueryState(clearanceMode);
  const [query, setQuery] = useState(initial.q);
  const [debouncedQuery, setDebouncedQuery] = useState(initial.q);
  const [category, setCategory] = useState(initial.category);
  const [type, setType] = useState(initial.type);
  const [condition, setCondition] = useState(initial.condition);
  const [sort, setSort] = useState(initial.sort);
  const [minPrice, setMinPrice] = useState(initial.minPrice);
  const [maxPrice, setMaxPrice] = useState(initial.maxPrice);
  const [page, setPage] = useState(initial.page);

  const [data, setData] = useState<BrowseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
    }, 200);
    return () => clearTimeout(t);
  }, [query]);

  // Sync URL query params for shareable / reload-safe filter state (FR-DISC-04)
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (category !== 'all') params.set('category', category);
    if (type !== 'all') params.set('type', type);
    if (condition !== 'all') params.set('condition', condition);
    if (sort !== 'newest') params.set('sort', sort);
    if (clearanceMode) params.set('clearance', 'true');
    if (minPrice) params.set('minPrice', minPrice);
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (page > 1) params.set('page', String(page));

    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [debouncedQuery, category, type, condition, sort, clearanceMode, minPrice, maxPrice, page]);

  const loadListings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
      if (category !== 'all') params.set('category', category);
      if (type !== 'all') params.set('type', type);
      if (condition !== 'all') params.set('condition', condition);
      if (clearanceMode) params.set('clearance', 'true');
      if (sort) params.set('sort', sort);
      if (minPrice) params.set('minPrice', minPrice);
      if (maxPrice) params.set('maxPrice', maxPrice);
      params.set('page', String(page));
      params.set('limit', '8');

      const res = await apiFetch<BrowseResponse>(`/api/listings?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load approved listings.');
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, category, type, condition, clearanceMode, sort, minPrice, maxPrice, page]);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  const resetFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setCategory('all');
    setType('all');
    setCondition('all');
    setSort('newest');
    setMinPrice('');
    setMaxPrice('');
    setPage(1);
    onClearanceModeChange(false);
  };

  const renderPriceBadge = (item: Listing) => {
    if (item.type === 'Donate') {
      return <span className="font-mono text-mono-md text-info tabular-nums shrink-0">Free</span>;
    }
    if (item.type === 'Exchange') {
      return <span className="font-mono text-mono-md text-warning tabular-nums shrink-0">Swap</span>;
    }
    return (
      <span className="font-mono text-mono-md text-light-primary tabular-nums shrink-0">
        ₹{item.priceInr.toLocaleString('en-IN')}
      </span>
    );
  };

  const renderTypeCornerTag = (item: Listing) => {
    if (item.format === 'bundle') {
      return (
        <span className="px-2 py-0.5 rounded-sm bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-sm uppercase">
          Bundle · {item.bundleItems.length}
        </span>
      );
    }
    if (item.type === 'Donate') {
      return (
        <span className="px-2 py-0.5 rounded-sm bg-info text-on-info font-label text-label-sm uppercase">
          Donate
        </span>
      );
    }
    if (item.type === 'Exchange') {
      return (
        <span className="px-2 py-0.5 rounded-sm bg-warning text-on-warning font-label text-label-sm uppercase">
          Exchange
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-sm bg-light-primary text-light-on-primary font-label text-label-sm uppercase">
        Sell
      </span>
    );
  };

  return (
    <main className="flex-1">
      {/* Split Hero / Verified Campus Welcome Strip */}
      <section className="bg-light-surface-container-lowest border-b border-light-outline-variant">
        <div className="max-w-[1280px] mx-auto px-page-margin py-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-sm">
            <div className="inline-flex items-center gap-gutter-sm text-light-primary">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                handshake
              </span>
              <span className="font-label text-label-md uppercase">
                Campus-only peer reuse · Zero fees
              </span>
            </div>
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-light-on-surface text-balance">
              Give gear a second semester at MET IOM
            </h1>
            <p className="font-body text-body-lg text-light-on-surface-variant max-w-prose text-pretty">
              Discover admin-approved textbooks, calculators, and hostel essentials from verified peers. Send a structured request and coordinate an in-person campus handover.
            </p>
          </div>

          <div className="lg:col-span-5 grid grid-cols-3 border border-light-outline-variant rounded bg-light-surface-container-low divide-x divide-light-outline-variant">
            <div className="p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-headline text-headline-md text-light-primary tabular-nums">
                {data?.stats.approvedCount ?? '—'}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Approved listings
              </span>
            </div>
            <div className="p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-headline text-headline-md text-light-secondary tabular-nums">
                {data?.stats.clearanceCount ?? '—'}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Clearance offers
              </span>
            </div>
            <div className="p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-headline text-headline-md text-success tabular-nums">
                {data?.stats.verifiedPeersCount ?? '—'}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Verified peers
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Graduation Clearance Spotlight Row */}
      {data && data.clearanceSpotlights.length > 0 && (
        <section className="bg-light-surface-container-low border-b border-light-outline-variant">
          <div className="max-w-[1280px] mx-auto px-page-margin py-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-secondary-container text-light-on-secondary-container">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    school
                  </span>
                  <span className="font-label text-label-md">Graduation Clearance</span>
                </span>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  Passing-out batch
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClearanceModeChange(!clearanceMode);
                  setPage(1);
                  document.getElementById('browse-feed')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 text-light-primary hover:text-light-primary-container transition-colors duration-state-change font-label text-label-lg"
              >
                <span>
                  {clearanceMode
                    ? 'Show all approved listings'
                    : `View all ${data.stats.clearanceCount} clearance items`}
                </span>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  arrow_forward
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch">
              {data.clearanceSpotlights.map((item) => (
                <article
                  key={item.id}
                  onClick={() => onSelectListing(item.id)}
                  className="cursor-pointer h-full flex flex-col bg-light-surface-container-lowest border border-light-outline-variant rounded overflow-hidden hover:border-light-primary transition-colors duration-state-change"
                >
                  <div className="grid grid-cols-5 h-full">
                    <div className="col-span-2 bg-light-surface-container border-r border-light-outline-variant">
                      <ImageWithFallback
                        src={item.images[0]}
                        alt={item.title}
                        className="w-full h-full object-cover min-h-[140px]"
                      />
                    </div>
                    <div className="col-span-3 p-gutter-md flex flex-col justify-between gap-gutter-sm">
                      <div className="flex flex-col gap-gutter-xs">
                        <div className="flex items-center justify-between gap-1">
                          {renderTypeCornerTag(item)}
                          {renderPriceBadge(item)}
                        </div>
                        <h3 className="font-title text-title-md text-light-on-surface line-clamp-1">
                          {item.title}
                        </h3>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          {item.condition} · {item.handoverSpot}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-gutter-xs border-t border-light-outline-variant">
                        <span className="font-label text-label-sm text-success inline-flex items-center gap-1">
                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                            verified
                          </span>
                          {item.ownerName}
                        </span>
                        <span className="font-label text-label-md text-light-primary">Inspect</span>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Search, Filters & Marketplace Feed */}
      <section
        id="browse-feed"
        className="max-w-[1280px] mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-lg"
      >
        <div className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-center">
            <div className="lg:col-span-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setDebouncedQuery(query);
                  setPage(1);
                }}
                role="search"
                className="flex items-center w-full bg-light-surface-container-lowest border border-light-outline-variant rounded focus-within:border-light-primary transition-colors duration-state-change"
              >
                <span className="material-symbols-outlined text-[20px] text-light-outline pl-3" aria-hidden="true">
                  search
                </span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search approved campus listings"
                  placeholder="Search textbooks, calculators, hostel gear..."
                  className="w-full border-0 bg-transparent px-3 py-2 font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:outline-none focus:ring-0"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-light-primary text-light-on-primary font-label text-label-md rounded-r hover:bg-light-primary-container transition-colors duration-state-change shrink-0"
                >
                  Search
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-4 gap-gutter-sm">
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by category"
                className="w-full rounded bg-light-surface-container-lowest border border-light-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              >
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))}
              </select>

              <select
                value={condition}
                onChange={(e) => {
                  setCondition(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by condition"
                className="w-full rounded bg-light-surface-container-lowest border border-light-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              >
                <option value="all">All Conditions</option>
                <option value="Like New">Like New</option>
                <option value="Good">Good</option>
                <option value="Fair">Fair</option>
              </select>

              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  value={minPrice}
                  onChange={(e) => {
                    setMinPrice(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Min ₹"
                  aria-label="Minimum price INR"
                  className="w-1/2 rounded bg-light-surface-container-lowest border border-light-outline-variant px-2 py-2 font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:outline-none tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  value={maxPrice}
                  onChange={(e) => {
                    setMaxPrice(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Max ₹"
                  aria-label="Maximum price INR"
                  className="w-1/2 rounded bg-light-surface-container-lowest border border-light-outline-variant px-2 py-2 font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:outline-none tabular-nums"
                />
              </div>

              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(1);
                }}
                aria-label="Sort listings"
                className="w-full rounded bg-light-surface-container-lowest border border-light-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              >
                <option value="newest">Sort: Newest Approved</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
            </div>
          </div>

          {/* Listing Type Filter Chips */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-light-outline-variant">
            <div className="flex flex-wrap items-center gap-gutter-sm" role="group" aria-label="Listing type filter">
              {[
                { key: 'all', label: 'All Listings' },
                { key: 'Sell', label: 'Sell' },
                { key: 'Donate', label: 'Donate' },
                { key: 'Exchange', label: 'Exchange' },
                { key: 'Bundle', label: 'Bundles (2–20)' },
              ].map((btn) => {
                const selected = type === btn.key;
                return (
                  <button
                    key={btn.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setType(btn.key);
                      setPage(1);
                    }}
                    className={`inline-flex items-center gap-gutter-xs px-3 py-1.5 rounded border font-label text-label-md transition-colors duration-state-change whitespace-nowrap shrink-0 ${
                      selected
                        ? 'bg-light-primary text-light-on-primary border-light-primary'
                        : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant hover:border-light-primary hover:text-light-primary'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}

              <button
                type="button"
                aria-pressed={clearanceMode}
                onClick={() => {
                  onClearanceModeChange(!clearanceMode);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-gutter-xs px-3 py-1.5 rounded border font-label text-label-md transition-colors duration-state-change whitespace-nowrap shrink-0 ${
                  clearanceMode
                    ? 'bg-light-secondary-container text-light-on-secondary-container border-light-secondary'
                    : 'bg-light-surface-container-lowest text-light-secondary border-light-outline-variant hover:border-light-secondary'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  school
                </span>
                <span>Clearance Only</span>
              </button>
            </div>

            <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {data
                ? `Showing ${data.items.length} of ${data.total} matching approved listings`
                : 'Loading listings...'}
            </p>
          </div>
        </div>

        {/* Loading / Error / Empty / Grid States */}
        {error && (
          <div className="border border-light-error rounded bg-light-error-container text-light-on-error-container p-gutter-md flex items-center justify-between gap-gutter-md">
            <span className="font-body text-body-md">{error}</span>
            <button
              type="button"
              onClick={loadListings}
              className="px-3 py-1.5 rounded bg-light-error text-light-on-error font-label text-label-md shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {loading && !data ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-72 rounded border border-light-outline-variant bg-light-surface-container-low animate-pulse"
              />
            ))}
          </div>
        ) : data && data.items.length === 0 ? (
          <div className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
            <span className="material-symbols-outlined text-[36px] text-light-outline" aria-hidden="true">
              search_off
            </span>
            <h3 className="font-headline text-title-lg text-light-on-surface">
              No approved listings match those filters
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Try clearing your search keyword or switching back to All Listings.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2 px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
            {data?.items.map((item) => {
              const isFav = favoriteIds.has(item.id);
              return (
                <article
                  key={item.id}
                  className="h-full flex flex-col bg-light-surface-container-lowest border border-light-outline-variant rounded overflow-hidden hover:border-light-primary transition-colors duration-state-change"
                >
                  <div className="relative aspect-[4/3] bg-light-surface-container-low border-b border-light-outline-variant overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onSelectListing(item.id)}
                      className="w-full h-full block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    >
                      <ImageWithFallback
                        src={item.images[0]}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <div className="absolute top-2 left-2 pointer-events-none">
                      {renderTypeCornerTag(item)}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(item.id);
                      }}
                      aria-label={isFav ? `Remove ${item.title} from favorites` : `Save ${item.title} to favorites`}
                      aria-pressed={isFav}
                      title={canFavorite ? 'Toggle favorite' : 'Sign in as a student to save favorites'}
                      className={`absolute top-2 right-2 w-8 h-8 rounded bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-center transition-colors duration-state-change ${
                        isFav
                          ? 'text-light-secondary border-light-secondary'
                          : 'text-light-on-surface-variant hover:text-light-secondary'
                      }`}
                    >
                      <span
                        className="material-symbols-outlined text-[18px]"
                        style={{ fontVariationSettings: isFav ? "'FILL' 1" : "'FILL' 0" }}
                        aria-hidden="true"
                      >
                        favorite
                      </span>
                    </button>
                  </div>

                  <div className="p-gutter-md flex flex-col justify-between gap-gutter-sm flex-1">
                    <div className="flex flex-col gap-gutter-xs">
                      <div className="flex items-start justify-between gap-gutter-sm">
                        <h3 className="font-title text-title-md text-light-on-surface line-clamp-1">
                          {item.title}
                        </h3>
                        {renderPriceBadge(item)}
                      </div>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {item.condition} · {item.category} · {item.handoverSpot}
                      </p>
                    </div>

                    <div className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-success inline-flex items-center gap-1 truncate">
                        <span
                          className="material-symbols-outlined text-[14px]"
                          style={{ fontVariationSettings: "'FILL' 1" }}
                          aria-hidden="true"
                        >
                          verified
                        </span>
                        <span className="truncate">{item.ownerName}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectListing(item.id)}
                        className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap shrink-0"
                      >
                        View & Request
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {data && data.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              Page {data.page} of {data.totalPages}
            </span>
            <div className="flex items-center gap-gutter-xs">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface disabled:bg-light-surface-container disabled:text-light-on-surface-variant disabled:cursor-not-allowed font-label text-label-md"
              >
                Previous
              </button>
              {Array.from({ length: data.totalPages }, (_, i) => i + 1).map((pNum) => (
                <button
                  key={pNum}
                  type="button"
                  aria-current={pNum === data.page ? 'page' : undefined}
                  onClick={() => setPage(pNum)}
                  className={`px-3 py-1.5 rounded border font-mono text-mono-sm tabular-nums ${
                    pNum === data.page
                      ? 'border-light-primary bg-light-primary text-light-on-primary'
                      : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary'
                  }`}
                >
                  {pNum}
                </button>
              ))}
              <button
                type="button"
                disabled={data.page >= data.totalPages}
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface disabled:bg-light-surface-container disabled:text-light-on-surface-variant disabled:cursor-not-allowed font-label text-label-md"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

import { useState } from 'react';
import { apiFetch, fileToBase64DataUrl } from '../lib/api';
import type {
  Category,
  Listing,
  ListingCondition,
  ListingFormat,
  ListingType,
  PublicUser,
} from '../types/reloop';

const SAMPLE_CATALOG_PHOTOS = [
  {
    label: 'Scientific Calculator',
    url: 'https://lh3.googleusercontent.com/aida/ALJJyrBXW43YZOTPABvZNKPivAzBjGZuRZBDTAJj1ZvjWuu11X4CQn147Ru_6vM9np1UI3FzQEKRoLSgE9A95Nxk8Jk327vG51kibYKm-VyzdEBqqRCVOXhj_9195yy17_NNtqQGJtGOsmEB3RGv6DSgfLgmKKPFYil4sTCMDRdrKfBavuz6wwRS5jl8lKsVPEZM8MuuLkpAIRM3SxcATM7ZX1DX_4wNuKTRNL7vkzoQLY3PbjBD-EhvU64Etf4',
  },
  {
    label: 'Textbook Set',
    url: 'https://lh3.googleusercontent.com/aida/ALJJyrDWj5KYFAdyHoDaens8HARUBVBHHae_FS0TyjI6M4qKGk--NIvL3ngm_NOfBOJCt8Td8w_UNCZ_ZiKtW1juXLn8x4ygSlAa_hd05no67-Cafd-hZuU5q1wyMD7sUchtw3DQ6v3t5ZI5Tv6WY4299JiJRNs_c0RloN1ZcUuSercEM-eGFNBN6w91D3PRj4RABYvr_47G63cNb8FrvGizJ-cFGv9xdwrM1qAl2uhlVVjjaI4MTLEtFVIAxfi5j1n4Zw',
  },
  {
    label: 'LED Desk Lamp',
    url: 'https://lh3.googleusercontent.com/aida/ALJJyrAbqoqE5QjhOnJ9qlEj1n_YnjCKQD8yzCVz3-74QjMCc13aPb1pPelf3WVU4eyXssj1VY_ikIMY1YBnkCct_rFA4qeeojY0jgewsHEtmwudgoEfPbDw3KgRvdg7Pe-hndBb2-N3VSVtOnec7Hjp2PJJEgX4tOcXDITpBUyY34YZOQmQz62-dp2w5q7RQmZgOThX6N_PnLMsQheKARLztT9_ikLBUNUOrbxfnXTP9poaurUIFMVd-42AuQ',
  },
  {
    label: 'Laptop Stand',
    url: 'https://lh3.googleusercontent.com/aida/ALJJyrBoDw4oA_9hXoIj_xZCkE7yOJ8UtTHphASgR6kfpO1dQon59I2DhV-BBLJRgHkJSA4xsnGnujqrLweoeIkBhCEMmE2HGM8XWTD8GXlIvxECTmopQltMLy7u5D5ZPKeMpf4QioZnKem0QeQe_cYNOu1BCfDHWkrft0WEiLsxm0k4sCfRjAUIOrwHPNhsetGICRYK2G4tN7mqIh8i1tbank1nHJyGMAzYaXPccouGBDHMN1Xl6pUMcmsLDYGTjg',
  },
];

interface PostListingPageProps {
  currentUser: PublicUser | null;
  categories: Category[];
  campusZones: string[];
  editingListing?: Listing | null;
  onCancel: () => void;
  onGoToAuth: () => void;
  onSubmitted: () => void;
}

export function PostListingPage({
  currentUser,
  categories,
  campusZones,
  editingListing,
  onCancel,
  onGoToAuth,
  onSubmitted,
}: PostListingPageProps) {
  const isEditing = Boolean(editingListing);

  const [format, setFormat] = useState<ListingFormat>(editingListing?.format || 'single');
  const [type, setType] = useState<ListingType>(editingListing?.type || 'Sell');
  const [title, setTitle] = useState(editingListing?.title || '');
  const [priceInr, setPriceInr] = useState(
    editingListing && editingListing.type === 'Sell' ? String(editingListing.priceInr) : ''
  );
  const [swapFor, setSwapFor] = useState(editingListing?.swapFor || '');
  const [bundleText, setBundleText] = useState(
    editingListing?.bundleItems.join('\n') || ''
  );
  const [category, setCategory] = useState(
    editingListing?.category || categories[0]?.name || 'Textbooks & Notes'
  );
  const [condition, setCondition] = useState<ListingCondition>(
    editingListing?.condition || 'Like New'
  );
  const [handoverSpot, setHandoverSpot] = useState(
    editingListing?.handoverSpot || campusZones[0] || 'MET Canteen'
  );
  const [description, setDescription] = useState(editingListing?.description || '');
  const [images, setImages] = useState<string[]>(editingListing?.images || []);
  const [isClearance, setIsClearance] = useState(editingListing?.isClearance || false);

  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const parsedBundleItems = bundleText
    .split('\n')
    .map((line) => line.replace(/^\d+[.)]\s*/, '').trim())
    .filter((line) => line.length > 0);

  if (!currentUser || currentUser.verificationStatus !== 'Verified' || currentUser.isBlocked) {
    return (
      <main className="flex-1 max-w-[820px] w-full mx-auto px-page-margin py-gutter-xl">
        <div className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-xl flex flex-col items-start gap-gutter-md">
          <h1 className="font-headline text-headline-md text-light-on-surface">
            Verified MET IOM Student Account Required
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {!currentUser
              ? 'Please sign in and complete student ID verification before posting a listing or bundle.'
              : currentUser.isBlocked
              ? `Your account is blocked: ${currentUser.blockReason || 'Contact MET IOM administration.'}`
              : `Your verification status is ${currentUser.verificationStatus}. Only Verified students can submit listings.`}
          </p>
          <div className="flex gap-gutter-sm">
            <button
              type="button"
              onClick={onCancel}
              className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
            >
              Back to Browse
            </button>
            <button
              type="button"
              onClick={onGoToAuth}
              className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
            >
              Go to Verification
            </button>
          </div>
        </div>
      </main>
    );
  }

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be 5 MB or smaller.');
      return;
    }
    setUploadingImage(true);
    setError(null);
    try {
      const dataUrl = await fileToBase64DataUrl(file);
      const res = await apiFetch<{ url: string }>('/api/uploads/listing-image', {
        method: 'POST',
        body: JSON.stringify({ image: dataUrl }),
      });
      setImages((prev) => [...prev, res.url].slice(0, 5));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (format === 'bundle' && (parsedBundleItems.length < 2 || parsedBundleItems.length > 20)) {
      setError('Bundles must contain between 2 and 20 items (one per line).');
      return;
    }
    if (images.length === 0) {
      setError('Please upload an item photo or pick a sample campus item photo below.');
      return;
    }

    setSubmitting(true);
    try {
      if (isEditing && editingListing) {
        await apiFetch(`/api/listings/${editingListing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title,
            description,
            priceInr: type === 'Sell' ? Number(priceInr) : 0,
            handoverSpot,
            isClearance,
          }),
        });
        setSuccessMsg('Listing updated and returned to Pending Moderation for review.');
      } else {
        await apiFetch('/api/listings', {
          method: 'POST',
          body: JSON.stringify({
            format,
            type,
            title,
            description,
            priceInr: type === 'Sell' ? Number(priceInr) : 0,
            swapFor: type === 'Exchange' ? swapFor : null,
            category,
            condition,
            handoverSpot,
            images,
            bundleItems: format === 'bundle' ? parsedBundleItems : [],
            isClearance,
          }),
        });
        setSuccessMsg(
          'Submitted! Your listing is now in Pending Moderation and will appear in Browse once approved.'
        );
      }
      setTimeout(() => {
        onSubmitted();
      }, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit listing.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex-1 max-w-[820px] w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-light-outline-variant pb-gutter-md">
        <div className="flex items-center gap-gutter-md">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-gutter-xs text-light-primary hover:text-light-primary-container font-label text-label-lg"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              arrow_back
            </span>
            <span>Back</span>
          </button>
          <span className="h-5 w-px bg-light-outline-variant" aria-hidden="true" />
          <h1 className="font-headline text-title-lg text-light-on-surface">
            {isEditing ? `Edit Listing · ${editingListing?.code}` : 'Post a Listing or Bundle'}
          </h1>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-success-container text-on-success-container font-label text-label-sm">
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            verified
          </span>
          Verified Seller
        </span>
      </div>

      <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex items-start gap-gutter-md">
        <span className="material-symbols-outlined text-[20px] text-light-primary shrink-0 mt-0.5" aria-hidden="true">
          policy
        </span>
        <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
          Every new or edited listing and 2–20 item bundle enters <strong>Pending Moderation</strong> and becomes discoverable to MET IOM students once approved by an administrator.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="border border-light-outline-variant rounded bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-lg"
      >
        {!isEditing && (
          <>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface">Offer Format</span>
              <div className="grid grid-cols-2 gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setFormat('single')}
                  className={`px-gutter-md py-gutter-sm rounded border font-label text-label-md text-center ${
                    format === 'single'
                      ? 'border-light-primary bg-light-primary text-light-on-primary'
                      : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:border-light-primary'
                  }`}
                >
                  Single Listing
                </button>
                <button
                  type="button"
                  onClick={() => setFormat('bundle')}
                  className={`px-gutter-md py-gutter-sm rounded border font-label text-label-md text-center ${
                    format === 'bundle'
                      ? 'border-light-primary bg-light-primary text-light-on-primary'
                      : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:border-light-primary'
                  }`}
                >
                  Bundle (2–20 items)
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface">Transaction Type</span>
              <div className="grid grid-cols-3 gap-gutter-sm">
                {(['Sell', 'Donate', 'Exchange'] as ListingType[]).map((lt) => (
                  <button
                    key={lt}
                    type="button"
                    onClick={() => setType(lt)}
                    className={`px-3 py-2 rounded border font-label text-label-md ${
                      type === lt
                        ? 'border-light-primary bg-light-primary text-light-on-primary'
                        : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:border-light-primary'
                    }`}
                  >
                    {lt === 'Sell' ? 'Sell (₹)' : lt === 'Donate' ? 'Donate (Free)' : 'Exchange (Swap)'}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-gutter-md">
          <div className={type === 'Donate' ? 'sm:col-span-12 flex flex-col gap-gutter-xs' : 'sm:col-span-8 flex flex-col gap-gutter-xs'}>
            <label htmlFor="listing-title" className="font-label text-label-md text-light-on-surface">
              Title
            </label>
            <input
              id="listing-title"
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Casio fx-991EX Scientific Calculator"
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
            />
          </div>

          {type === 'Sell' && (
            <div className="sm:col-span-4 flex flex-col gap-gutter-xs">
              <label htmlFor="listing-price" className="font-label text-label-md text-light-on-surface">
                Price (INR ₹)
              </label>
              <input
                id="listing-price"
                type="number"
                required
                min={1}
                value={priceInr}
                onChange={(e) => setPriceInr(e.target.value)}
                placeholder="650"
                className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
              />
            </div>
          )}

          {type === 'Exchange' && !isEditing && (
            <div className="sm:col-span-4 flex flex-col gap-gutter-xs">
              <label htmlFor="listing-swap" className="font-label text-label-md text-light-on-surface">
                Looking to Swap For
              </label>
              <input
                id="listing-swap"
                type="text"
                required
                value={swapFor}
                onChange={(e) => setSwapFor(e.target.value)}
                placeholder="e.g., Study Lamp"
                className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              />
            </div>
          )}
        </div>

        {format === 'bundle' && !isEditing && (
          <div className="flex flex-col gap-gutter-xs p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant">
            <div className="flex items-center justify-between">
              <label htmlFor="bundle-items" className="font-label text-label-md text-light-on-surface">
                Bundle Items (2–20 items, one per line)
              </label>
              <span
                className={`font-mono text-mono-sm tabular-nums ${
                  parsedBundleItems.length >= 2 && parsedBundleItems.length <= 20
                    ? 'text-light-primary'
                    : 'text-light-error'
                }`}
              >
                {parsedBundleItems.length} items listed
              </span>
            </div>
            <textarea
              id="bundle-items"
              rows={4}
              value={bundleText}
              onChange={(e) => setBundleText(e.target.value)}
              placeholder={'Kotler Marketing Management\nFinancial Accounting Vol 1\nOrganizational Behavior\nQuantitative Methods Workbook'}
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
          {!isEditing && (
            <>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="listing-cat" className="font-label text-label-md text-light-on-surface">
                  Category
                </label>
                <select
                  id="listing-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="listing-cond" className="font-label text-label-md text-light-on-surface">
                  Condition
                </label>
                <select
                  id="listing-cond"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as ListingCondition)}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                >
                  <option value="Like New">Like New</option>
                  <option value="Good">Good</option>
                  <option value="Fair">Fair</option>
                </select>
              </div>
            </>
          )}

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="listing-spot" className="font-label text-label-md text-light-on-surface">
              Campus Handover Spot
            </label>
            <select
              id="listing-spot"
              value={handoverSpot}
              onChange={(e) => setHandoverSpot(e.target.value)}
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
            >
              {campusZones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="listing-desc" className="font-label text-label-md text-light-on-surface">
            Description
          </label>
          <textarea
            id="listing-desc"
            required
            minLength={10}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Share condition details, edition year, accessories included, and your preferred weekday campus hours."
            className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
          />
        </div>

        {!isEditing && (
          <div className="flex flex-col gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface">
              Item Photos (JPG/PNG/WEBP, max 5 MB)
            </span>
            <label className="border border-dashed border-light-outline rounded bg-light-surface-container-low p-gutter-lg text-center flex flex-col items-center gap-gutter-xs cursor-pointer hover:border-light-primary">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleImageUpload}
                className="sr-only"
              />
              <span className="material-symbols-outlined text-[28px] text-light-primary" aria-hidden="true">
                add_photo_alternate
              </span>
              <span className="font-label text-label-md text-light-on-surface">
                {uploadingImage ? 'Uploading photo...' : 'Select photo from device'}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Clear daylight photos speed up admin moderation.
              </span>
            </label>

            {images.length > 0 && (
              <div className="flex flex-wrap gap-gutter-sm">
                {images.map((url, idx) => (
                  <div key={idx} className="relative w-20 h-16 rounded border border-light-outline-variant overflow-hidden">
                    <img src={url} alt={`Listing upload ${idx + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove photo"
                      className="absolute top-0.5 right-0.5 w-5 h-5 rounded-sm bg-black/70 text-white flex items-center justify-center text-xs"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-gutter-xs">
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Or quick-attach verified sample photo:
              </span>
              {SAMPLE_CATALOG_PHOTOS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => setImages((prev) => (prev.includes(sample.url) ? prev : [...prev, sample.url].slice(0, 5)))}
                  className="px-2 py-1 rounded-sm border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface-variant hover:border-light-primary hover:text-light-primary"
                >
                  + {sample.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <label className="flex items-start gap-gutter-sm p-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low cursor-pointer">
          <input
            type="checkbox"
            checked={isClearance}
            onChange={(e) => setIsClearance(e.target.checked)}
            className="mt-1 rounded-sm border-light-outline text-light-secondary focus:ring-light-secondary"
          />
          <div className="flex flex-col">
            <span className="font-label text-label-md text-light-on-surface">
              Flag for Graduation Clearance
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Features this listing in the passing-out batch hub once approved.
            </span>
          </div>
        </label>

        {error && (
          <div className="p-gutter-md rounded bg-light-error-container text-light-on-error-container font-body text-body-md">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="p-gutter-md rounded bg-success-container text-on-success-container flex items-center gap-gutter-sm font-body text-body-md">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              check_circle
            </span>
            <span>{successMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
          <button
            type="button"
            onClick={onCancel}
            className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || uploadingImage}
            className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container font-label text-label-lg transition-colors duration-state-change disabled:opacity-60"
          >
            {submitting ? 'Submitting...' : isEditing ? 'Save & Resubmit' : 'Submit for Moderation'}
          </button>
        </div>
      </form>
    </main>
  );
}

import React from 'react';

interface SafetyModalProps {
  open: boolean;
  onClose: () => void;
}

export const SafetyModal: React.FC<SafetyModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="safety-modal-title"
      className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-gutter-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-light-surface-container-lowest border border-light-outline-variant rounded p-gutter-lg flex flex-col gap-gutter-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-gutter-md border-b border-light-outline-variant pb-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <span className="material-symbols-outlined text-[22px] text-light-primary" aria-hidden="true">
              shield
            </span>
            <h2 id="safety-modal-title" className="font-headline text-title-lg text-light-on-surface">
              Campus Handover Safety Guidance
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close safety guidance"
            className="w-8 h-8 rounded border border-light-outline-variant flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div className="flex flex-col gap-gutter-sm text-body-md font-body text-light-on-surface-variant">
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <p className="font-label text-label-md text-light-on-surface mb-1">1. Public Campus Zones Only</p>
            <p className="text-body-sm">
              Conduct all exchanges during college hours at designated public spots: MET Canteen, Library Foyer, Main Atrium, or Hostel Gate.
            </p>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <p className="font-label text-label-md text-light-on-surface mb-1">2. Inspect Before Settling</p>
            <p className="text-body-sm">
              ReLoop does not process online payments or escrow. Verify item condition and bundle completeness in person before paying via UPI or cash.
            </p>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <p className="font-label text-label-md text-light-on-surface mb-1">3. Dual Confirmation &amp; Reporting</p>
            <p className="text-body-sm">
              Both buyer and seller must confirm completion in My Requests. Use the Report action if an item mismatches description or a peer misses a handover.
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-gutter-xs border-t border-light-outline-variant">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};

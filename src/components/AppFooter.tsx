import React from 'react';
import { useReLoop } from '../store/ReLoopContext';

interface AppFooterProps {
  onOpenSafety: () => void;
}

export const AppFooter: React.FC<AppFooterProps> = ({ onOpenSafety }) => {
  const { navigate } = useReLoop();

  return (
    <footer className="bg-light-surface-container-lowest border-t border-light-outline-variant mt-auto">
      <div className="max-w-[1280px] mx-auto px-page-margin py-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <span className="font-label text-label-md text-light-on-surface">
            ReLoop · MET Institute of Management
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            In-person campus handovers only · No online payments
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-md">
          <button
            type="button"
            onClick={onOpenSafety}
            className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
          >
            Safety Guidance
          </button>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
          >
            Student Verification
          </button>
          <button
            type="button"
            onClick={() => navigate('admin')}
            className="font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
          >
            Admin Console
          </button>
        </div>
      </div>
    </footer>
  );
};

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@frameer/lib/design-system';
import { XIcon } from '../common/Icons';
import { useIsMobile } from '@frameer/hooks/useMobileDetection';
import { useDialogKeys } from './useDialogKeys';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | 'full';
  /** Hide the header entirely (for custom content) */
  hideHeader?: boolean;
  /** Show close button in corner */
  showCloseButton?: boolean;
  /** Force full-screen on mobile (default: true for lg/xl sizes) */
  mobileFullScreen?: boolean;
  /** How the title is drawn: a small uppercase kicker (default) or a plain heading in ink (24 to 26 px, weight 700, sentence case). */
  titleStyle?: 'kicker' | 'heading';
  /** Custom z-index (default: 260, above the mobile drawer layer) */
  zIndex?: number;
}

const Modal: React.FC<ModalProps> = ({ 
  isOpen, 
  onClose, 
  title, 
  children, 
  footer,
  size = 'md',
  hideHeader = false,
  showCloseButton = true,
  mobileFullScreen,
  titleStyle = 'kicker',
  zIndex = 260,
}) => {
  // Animate on mount
  const [mounted, setMounted] = useState(false);
  // Track if we're in browser for portal
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  // Mobile detection for full-screen mode
  const isMobile = useIsMobile();
  // Escape, Tab kept inside, focus in on open and back on close (Yard's rules).
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogKeys(dialogRef, isOpen && portalContainer !== null, onClose);
  
  // Determine if we should use full-screen on mobile
  // Default: true for md/lg/xl sizes (all modals except sm), false for sm only
  const useFullScreen = isMobile && (mobileFullScreen ?? (size !== 'sm'));
  
  useEffect(() => {
    // Set portal container on mount (client-side only)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate one-time client sync: the first render matches a server render (nothing), and the dialog keys and focus wait for this commit as apps expect
    setPortalContainer(document.body);
  }, []);

  // On closing, drop the entry animation while rendering (React's "adjust state when a prop changes" pattern)
  // rather than in an effect: a closed modal renders nothing, so no frame ever shows the old state.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (!isOpen) setMounted(false);
  }
  
  useEffect(() => {
    if (!isOpen) return;
    // Small delay to allow CSS transition to trigger
    const t = setTimeout(() => setMounted(true), 10);
    // Lock body scroll on mobile full-screen
    if (useFullScreen) {
      document.body.style.overflow = 'hidden';
    }
    return () => {
      clearTimeout(t);
      document.body.style.overflow = '';
    };
  }, [isOpen, useFullScreen]);

  if (!isOpen || !portalContainer) return null;

  const heading = titleStyle === 'heading';
  const titleClass = heading
    ? 'text-[24px] md:text-[26px] leading-8 font-bold tracking-[-0.025em] text-[var(--color-text-primary)]'
    : 'text-[10px] font-bold text-[var(--color-text-tertiary)] uppercase tracking-widest';

  const sizeClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
    '4xl': 'max-w-4xl',
    full: 'max-w-full',
  };

  // Full-screen mobile modal
  if (useFullScreen) {
    return createPortal(
      <div 
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`fixed inset-0 flex flex-col bg-[var(--color-surface-secondary)] transition-all duration-300 ${mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}
        style={{ 
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          zIndex,
          transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Mobile header with close button */}
        <div className="flex-shrink-0 flex items-center justify-between px-4 pt-5 pb-1">
          <h2 className={`${titleClass} ${heading ? '' : 'truncate'}`}>
            {title || ''}
          </h2>
          {showCloseButton && (
            <button
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-[var(--color-surface-hover)] text-[var(--color-text-secondary)] transition-colors"
              aria-label="Close"
            >
              <XIcon className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Content - scrollable */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4">
          {children}
        </div>

        {/* Footer - fixed at bottom */}
        {footer && (
          <div className="flex-shrink-0 px-4 py-4 border-t border-[var(--color-border-default)] flex gap-2 justify-end bg-[var(--color-surface-secondary)]">
            {footer}
          </div>
        )}
      </div>,
      portalContainer
    );
  }

  // Standard centered modal (desktop and small mobile modals)
  return createPortal(
    <div 
      className={`fixed inset-0 flex items-center justify-center transition-all duration-300 ${mounted ? 'bg-black/30 backdrop-blur-[3px]' : 'bg-black/0 backdrop-blur-0'}`}
      style={{ zIndex, transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative bg-[var(--color-surface-secondary)] rounded-xl w-full ${sizeClasses[size]} mx-4 shadow-2xl shadow-black/20 dark:shadow-black/40 border border-[var(--color-border-subtle)] transform transition-all duration-300 ${mounted ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.95]'}`}
        style={{ transitionTimingFunction: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        {showCloseButton && (
          <button
            onClick={onClose}
            className="absolute top-3 right-3 z-20 w-7 h-7 flex items-center justify-center rounded-full bg-[var(--color-surface-tertiary)] hover:bg-[var(--color-surface-hover)] text-[var(--color-text-secondary)] transition-colors"
            aria-label="Close"
          >
            <XIcon className="w-4 h-4" />
          </button>
        )}

        {/* Header */}
        {!hideHeader && title && (
          <div className="px-6 pt-5 pb-1">
            <h2 className={`${titleClass} pr-8`}>
              {title}
            </h2>
          </div>
        )}

        {/* Content */}
        <div className={cn(
          "px-6 pb-2",
          (hideHeader || !title) && "pt-8"
        )}>
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div className="px-6 py-4 border-t border-[var(--color-border-subtle)] flex gap-2 justify-end">
            {footer}
          </div>
        )}
      </div>
    </div>,
    portalContainer
  );
};

export default Modal;

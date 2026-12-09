import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  size?: 'md' | 'lg';
}

/** Native <dialog> modal (focus trap + Esc for free) with an enter animation. */
export function Modal({ open, onClose, title, subtitle, children, size = 'md' }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby="modal-title"
      className={`m-auto w-[calc(100%-24px)] ${size === 'lg' ? 'max-w-2xl' : 'max-w-lg'} rounded-lg border border-outline-variant bg-surface-container-lowest p-0 text-on-surface shadow-xl open:animate-modal-enter`}
    >
      {open && (
        <div className="flex max-h-[min(90vh,860px)] flex-col">
          <header className="flex items-start justify-between gap-gutter-md border-b border-outline-variant px-gutter-lg py-gutter-md md:px-gutter-xl md:py-gutter-lg">
            <div className="min-w-0">
              <h2 id="modal-title" className="font-headline text-title-lg text-on-surface md:text-headline-md">
                {title}
              </h2>
              {subtitle && <div className="font-mono text-mono-sm text-on-surface-variant">{subtitle}</div>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-on-surface-variant hover:bg-surface-container-low"
            >
              <Icon name="close" size={20} />
            </button>
          </header>
          <div className="overflow-y-auto">{children}</div>
        </div>
      )}
    </dialog>
  );
}

export function ModalFooter({ children }: { children: ReactNode }) {
  return (
    <footer className="flex flex-col-reverse gap-gutter-sm border-t border-outline-variant pt-gutter-md sm:flex-row sm:items-center sm:justify-end">
      {children}
    </footer>
  );
}

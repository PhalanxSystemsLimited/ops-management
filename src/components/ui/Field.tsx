import type { ReactNode } from 'react';

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}

export function Field({ label, hint, error, children, className = '' }: FieldProps) {
  return (
    <label className={`flex flex-col gap-gutter-xs ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {error ? (
        <span className="font-body text-label-sm text-error">{error}</span>
      ) : hint ? (
        <span className="font-body text-label-sm text-on-surface-variant">{hint}</span>
      ) : null}
    </label>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-gutter-sm rounded-sm bg-error-container px-gutter-md py-gutter-sm font-body text-label-md text-on-error-container animate-fade-in">
      <span className="icon" style={{ fontSize: 18 }} aria-hidden="true">
        error
      </span>
      <span>{message}</span>
    </div>
  );
}

export function Spinner({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent ${className}`}
    />
  );
}

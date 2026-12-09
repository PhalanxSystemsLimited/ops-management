import { useEffect, useState } from 'react';

interface ProgressBarProps {
  value: number;
  label: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'primary' | 'success' | 'warning';
}

const HEIGHT = { sm: 'h-1.5', md: 'h-2', lg: 'h-3' };
const TONE = { primary: 'bg-primary', success: 'bg-success', warning: 'bg-warning' };

/** Animated progress bar: fills from 0 on mount and eases to every new value. */
export function ProgressBar({ value, label, size = 'md', tone = 'primary' }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(clamped));
    return () => cancelAnimationFrame(id);
  }, [clamped]);

  return (
    <div
      className={`w-full ${HEIGHT[size]} overflow-hidden rounded-full bg-surface-container`}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div
        className={`h-full rounded-full ${TONE[tone]} transition-[width] delay-75 duration-700 ease-progress`}
        style={{ width: `${shown}%` }}
      />
    </div>
  );
}

import type { ReactNode } from 'react';
import { Icon } from './Icon';

export function EmptyState({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-gutter-sm px-gutter-lg py-section text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
        <Icon name={icon} size={24} />
      </span>
      <p className="font-body text-title-md text-on-surface">{title}</p>
      {children && <div className="max-w-sm font-body text-body-md text-on-surface-variant">{children}</div>}
    </div>
  );
}

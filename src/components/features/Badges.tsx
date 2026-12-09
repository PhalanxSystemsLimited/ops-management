import { useEffect, useRef } from 'react';
import { fmtDate } from '../../lib/format';
import type { Badge, EarnedBadge } from '../../lib/types';
import { Icon } from '../ui/Icon';

const TONES = [
  'bg-success-container text-on-success-container',
  'bg-primary-container text-on-primary-container',
  'bg-warning-container text-on-warning-container',
  'bg-tertiary-container text-on-tertiary-container',
  'bg-secondary-container text-on-secondary-container',
];

function lockedHint(badge: Badge, approved: number, streak: number): string {
  if (badge.criteria === 'approved_count') {
    const left = badge.threshold - approved;
    return `${left} more approval${left === 1 ? '' : 's'} to unlock`;
  }
  if (badge.criteria === 'first_try_streak') {
    const left = badge.threshold - streak;
    return `${left} more first-pass approval${left === 1 ? '' : 's'} in a row`;
  }
  return badge.description;
}

interface BadgeGridProps {
  badges: Badge[];
  earned: EarnedBadge[];
  approvedCount: number;
  streak: number;
  /** Show locked badges too (dev's own view) */
  showLocked?: boolean;
  columns?: 3 | 6;
}

/** Earned badges with an unlock animation whenever a new one arrives live. */
export function BadgeGrid({ badges, earned, approvedCount, streak, showLocked = true, columns = 3 }: BadgeGridProps) {
  const seen = useRef<Set<string> | null>(null);
  if (seen.current === null) seen.current = new Set(earned.map((e) => e.badge_id));
  const fresh = new Set(earned.filter((e) => !seen.current!.has(e.badge_id)).map((e) => e.badge_id));

  useEffect(() => {
    const t = setTimeout(() => {
      for (const e of earned) seen.current!.add(e.badge_id);
    }, 1200);
    return () => clearTimeout(t);
  }, [earned]);

  const earnedById = new Map(earned.map((e) => [e.badge_id, e]));
  const list = showLocked ? badges : badges.filter((b) => earnedById.has(b.id));

  if (!list.length) {
    return <p className="card px-gutter-lg py-gutter-xl text-center font-body text-body-md text-on-surface-variant">No badges earned yet.</p>;
  }

  return (
    <div className={`grid grid-cols-1 gap-gutter-md sm:grid-cols-2 ${columns === 6 ? 'xl:grid-cols-3 2xl:grid-cols-6' : 'xl:grid-cols-3'}`}>
      {list.map((badge, i) => {
        const award = earnedById.get(badge.id);
        const isFresh = fresh.has(badge.id);
        return (
          <article
            key={badge.id}
            className={`flex h-full items-center gap-gutter-md rounded-md border p-gutter-lg transition-colors duration-500 ${
              award ? 'border-outline-variant bg-surface-container-lowest' : 'border-dashed border-outline-variant bg-surface-container-low'
            } ${isFresh ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface-container-lowest' : ''}`}
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                award ? TONES[i % TONES.length] : 'bg-surface-container-high text-outline'
              } ${isFresh ? 'animate-badge-unlock' : ''}`}
            >
              <Icon name={award ? badge.icon : 'lock'} filled={Boolean(award)} size={20} />
            </div>
            <div className="min-w-0">
              <h3 className={`font-body text-title-md ${award ? 'text-on-surface' : 'text-on-surface-variant'}`}>{badge.name}</h3>
              <p className="font-body text-body-md text-on-surface-variant">
                {award ? badge.description : lockedHint(badge, approvedCount, streak)}
              </p>
              {award && <p className="font-mono text-mono-sm text-on-surface-variant">Earned {fmtDate(award.awarded_at, true)}</p>}
            </div>
          </article>
        );
      })}
    </div>
  );
}

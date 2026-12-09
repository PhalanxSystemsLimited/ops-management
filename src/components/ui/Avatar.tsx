import { initials } from '../../lib/format';

interface AvatarProps {
  name: string | null | undefined;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  tone?: 'primary' | 'neutral';
}

const SIZES = {
  sm: 'w-7 h-7 text-label-sm',
  md: 'w-9 h-9 text-label-md',
  lg: 'w-12 h-12 text-title-md',
  xl: 'w-16 h-16 text-headline-md',
};

export function Avatar({ name, src, size = 'md', tone = 'primary' }: AvatarProps) {
  const toneClass = tone === 'primary' ? 'bg-primary text-on-primary' : 'bg-surface-container-high text-on-surface-variant';
  if (src) {
    return <img src={src} alt="" loading="lazy" decoding="async" className={`${SIZES[size]} shrink-0 rounded-full object-cover`} />;
  }
  return (
    <span className={`${SIZES[size]} ${toneClass} inline-flex shrink-0 items-center justify-center rounded-full font-body font-semibold`}>
      {initials(name, '•')}
    </span>
  );
}

interface IconProps {
  name: string;
  className?: string;
  filled?: boolean;
  size?: number;
}

export function Icon({ name, className = '', filled = false, size = 18 }: IconProps) {
  return (
    <span aria-hidden="true" className={`icon ${filled ? 'icon-filled' : ''} ${className}`} style={{ fontSize: size }}>
      {name}
    </span>
  );
}

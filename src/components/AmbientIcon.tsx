import type { AmbientIconKey } from '../types/catalog';

interface AmbientIconProps {
  kind: AmbientIconKey;
  className?: string;
}

export function AmbientIcon({ kind, className = 'w-6 h-6' }: AmbientIconProps) {
  switch (kind) {
    case 'rain':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M4 14.5A3.5 3.5 0 0 1 6.7 8a5 5 0 0 1 9.6-1A4 4 0 0 1 18 14.5H4Z" />
          <path d="M8 18l-1 3" />
          <path d="M12 18l-1 3" />
          <path d="M16 18l-1 3" />
        </svg>
      );
    case 'fire':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M12 3c1.8 3.2 5 5.4 5 9.2a5 5 0 1 1-10 0c0-2.1 1-3.9 2.3-5.4.2 1.6 1.2 2.5 2.1 2.7C11.1 7.4 11.4 5 12 3Z" />
          <path d="M10.2 14.8c0 1.3.9 2.2 1.8 2.2s1.8-.9 1.8-2.2c0-1-.7-1.9-1.8-2.8-1.1.9-1.8 1.8-1.8 2.8Z" />
        </svg>
      );
    case 'waves':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M2 10c2.2 0 3.2-2 5-2s2.8 2 5 2 3.2-2 5-2 2.8 2 5 2" />
          <path d="M2 15c2.2 0 3.2-2 5-2s2.8 2 5 2 3.2-2 5-2 2.8 2 5 2" />
          <path d="M4 19.5c1.8 0 2.6-1.2 4-1.2s2.2 1.2 4 1.2 2.6-1.2 4-1.2 2.2 1.2 4 1.2" />
        </svg>
      );
    case 'thunder':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12L13 2Z" />
        </svg>
      );
    case 'singing_bowl':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M4 12h16c0 4.4-3.6 7.5-8 7.5S4 16.4 4 12Z" />
          <path d="M8.5 19.5h7" />
          <path d="M7 8.5c1.4-1.4 3.1-2 5-2s3.6.6 5 2" />
          <path d="M9.5 5.5c.8-.7 1.6-1 2.5-1s1.7.3 2.5 1" />
          <path d="M18.5 6.5L21 4" />
        </svg>
      );
    case 'forest_birds':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M12 3l-4.5 6h3L7 14h3.5L6.5 19h11l-4-5H17l-3.5-5h3L12 3Z" />
          <path d="M12 19v2.5" />
          <path d="M3.5 7.5c1-.8 2-.8 2.8 0 .8-.8 1.8-.8 2.7 0" />
          <path d="M16.5 5c.7-.6 1.5-.6 2.1 0 .6-.6 1.4-.6 2.1 0" />
        </svg>
      );
    case 'brainwave':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M2 12h2l2-5 3 10 3-13 3 14 2-6h5" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M9 18V6l10-2v12" />
          <circle cx="6.5" cy="18" r="2.5" />
          <circle cx="16.5" cy="16" r="2.5" />
        </svg>
      );
  }
}

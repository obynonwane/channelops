import type { CSSProperties, ReactNode } from 'react';

export const PAGE_MAX_WIDTH = 1120;

export function PageContainer({
  children,
  maxWidth = PAGE_MAX_WIDTH,
  className,
  style,
  padded = true,
}: {
  children: ReactNode;
  maxWidth?: number;
  className?: string;
  style?: CSSProperties;
  padded?: boolean;
}) {
  return (
    <div
      className={`${padded ? 'px-4 py-6 md:px-10 md:py-8' : ''} ${className ?? ''}`}
      style={{ ...style, maxWidth, marginLeft: 'auto', marginRight: 'auto' }}
    >
      {children}
    </div>
  );
}

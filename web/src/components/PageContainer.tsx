import type { CSSProperties, ReactNode } from 'react';

export function PageContainer({
  children,
  maxWidth = 1040,
  className,
  style,
}: {
  children: ReactNode;
  maxWidth?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={className} style={{ ...style, maxWidth, marginLeft: 'auto', marginRight: 'auto' }}>
      {children}
    </div>
  );
}

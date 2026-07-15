import type { ReactNode } from 'react';

export function GlassPanel({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-white/10 bg-white/[0.035] shadow-lg shadow-black/20 backdrop-blur-md ${className}`}
    >
      {children}
    </div>
  );
}

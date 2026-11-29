import React from 'react';

interface SectionHeadingProps {
  kicker?: string;
  title: string;
  subtitle?: string;
  align?: 'left' | 'center';
  action?: React.ReactNode;
}

export function SectionHeading({
  kicker,
  title,
  subtitle,
  align = 'left',
  action,
}: SectionHeadingProps) {
  const isCenter = align === 'center';

  return (
    <div
      className={`flex flex-col gap-4 ${
        isCenter
          ? 'items-center text-center'
          : 'md:flex-row md:items-end md:justify-between'
      }`}
    >
      <div className={isCenter ? 'max-w-2xl' : 'max-w-2xl'}>
        {kicker && (
          <p className="mb-2 text-xs font-light uppercase tracking-[0.22em] text-gold-muted">
            {kicker}
          </p>
        )}
        <h2 className="font-display text-3xl font-normal uppercase tracking-[0.06em] text-espresso sm:text-4xl">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-3 text-base font-extralight leading-relaxed text-espresso-soft sm:text-lg">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

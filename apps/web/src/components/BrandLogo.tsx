import { cn } from '../utils/cn';

interface BrandLogoProps {
  variant?: 'full' | 'emblem';
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string;
  showText?: boolean;
  className?: string;
}

export function BrandLogo({
  variant = 'emblem',
  size = 'md',
  subtitle,
  showText = true,
  className,
}: BrandLogoProps) {
  if (variant === 'full') {
    const fullSizes = {
      sm: 'h-9 max-w-[160px]',
      md: 'h-12 max-w-[210px]',
      lg: 'h-16 max-w-[260px]',
    };

    return (
      <div className={cn('inline-flex flex-col items-start gap-1', className)}>
        <div className="rounded-lg bg-white/95 px-2.5 py-1.5 shadow-sm border border-gold/20">
          <img
            src="/brand/logo.jpg"
            alt="Ice & Cask"
            className={cn(fullSizes[size], 'w-auto object-contain')}
          />
        </div>
        {subtitle && (
          <span className="text-xs text-gray-500 dark:text-neutral-400">
            {subtitle}
          </span>
        )}
      </div>
    );
  }

  const iconSizes = {
    sm: 'w-8 h-8',
    md: 'w-10 h-10',
    lg: 'w-12 h-12',
  };

  const titleSizes = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-2xl',
  };

  return (
    <div className={cn('inline-flex items-center gap-2.5', className)}>
      <img
        src="/brand/emblem.jpg"
        alt="Ice & Cask"
        className={cn(iconSizes[size], 'rounded-lg shadow-sm object-cover flex-shrink-0 border border-gold/25')}
      />
      {showText && (
        <div className="leading-tight">
          <span
            className={cn(
              'font-cinzel font-semibold tracking-wide text-neutral-900 dark:text-gold-light block',
              titleSizes[size]
            )}
          >
            Ice & Cask
          </span>
          {subtitle && (
            <span className="text-xs text-gray-500 dark:text-neutral-400 block">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Product } from '../../types/patisserie';
import { AppLink } from '../ui/AppLink';
import { ProductCard } from './ProductCard';

interface HorizontalProductCarouselProps {
  title: string;
  kicker?: string;
  products: Product[];
  autoAdvanceMs?: number;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  viewAllHref?: string;
  viewAllLabel?: string;
  sectionClassName?: string;
}

const DEFAULT_AUTO_ADVANCE_MS = 2600;
const STEP_ANIMATION_DURATION_MS = 520;
const DRAG_CLICK_THRESHOLD_PX = 8;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function HorizontalProductCarousel({
  title,
  kicker,
  products,
  autoAdvanceMs = DEFAULT_AUTO_ADVANCE_MS,
  isLoading = false,
  error = null,
  onRetry,
  viewAllHref,
  viewAllLabel = 'Explore All',
  sectionClassName = 'py-16 lg:py-24',
}: HorizontalProductCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const autoplayTimerRef = useRef<number | null>(null);
  const animRafRef = useRef<number | null>(null);
  const isNormalizingRef = useRef(false);
  const isAnimatingRef = useRef(false);
  const initializedLengthRef = useRef<number>(0);

  const [isDragging, setIsDragging] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const dragStartXRef = useRef(0);
  const dragStartScrollLeftRef = useRef(0);
  const activeMouseDragRef = useRef(false);
  const didDragRef = useRef(false);

  const hasMultipleProducts = products.length > 1;
  const copiesCount = useMemo(() => {
    if (!hasMultipleProducts) return 1;
    // Ensure generous duplicated runway on left and right even for 3-item collections at 1440px+
    return Math.max(3, Math.ceil(16 / products.length));
  }, [hasMultipleProducts, products.length]);

  const anchorCopyIndex = hasMultipleProducts ? Math.floor(copiesCount / 2) : 0;

  const loopedProducts = useMemo(() => {
    if (!hasMultipleProducts) return products.map((product) => ({ product, copyIndex: 0 }));
    const items: Array<{ product: Product; copyIndex: number }> = [];
    for (let copyIndex = 0; copyIndex < copiesCount; copyIndex += 1) {
      for (const product of products) {
        items.push({ product, copyIndex });
      }
    }
    return items;
  }, [copiesCount, hasMultipleProducts, products]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreference = () => setPrefersReducedMotion(mediaQuery.matches);
    syncPreference();
    mediaQuery.addEventListener('change', syncPreference);
    return () => mediaQuery.removeEventListener('change', syncPreference);
  }, []);

  const measureGeometry = useCallback(() => {
    const track = trackRef.current;
    if (!track || !hasMultipleProducts) return null;

    const firstEl = track.children[0] as HTMLElement | undefined;
    const secondEl = track.children[1] as HTMLElement | undefined;
    const secondCycleEl = track.children[products.length] as HTMLElement | undefined;

    if (!firstEl) return null;

    const firstRect = firstEl.getBoundingClientRect();
    const stepPx = secondEl
      ? secondEl.getBoundingClientRect().left - firstRect.left
      : firstRect.width;
    const cycleWidth = secondCycleEl
      ? secondCycleEl.getBoundingClientRect().left - firstRect.left
      : stepPx * products.length;

    if (!Number.isFinite(stepPx) || stepPx <= 0 || !Number.isFinite(cycleWidth) || cycleWidth <= 0) {
      return null;
    }

    return { stepPx, cycleWidth };
  }, [hasMultipleProducts, products.length]);

  const cancelAnimation = useCallback(() => {
    if (animRafRef.current !== null) {
      window.cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
    isAnimatingRef.current = false;
  }, []);

  const normalizeScrollPosition = useCallback(
    (forceCenterCycle = false): number => {
      const track = trackRef.current;
      const geo = measureGeometry();
      if (!track || !geo || copiesCount < 3) return 0;

      const { cycleWidth } = geo;
      const minSafe = cycleWidth * 0.5;
      const maxSafe = (copiesCount - 1.5) * cycleWidth;

      let shiftDelta = 0;
      const currentLeft = track.scrollLeft;

      if (forceCenterCycle) {
        const anchorStart = anchorCopyIndex * cycleWidth;
        const offsetInCycle = ((currentLeft % cycleWidth) + cycleWidth) % cycleWidth;
        const target = anchorStart + offsetInCycle;
        shiftDelta = target - currentLeft;
      } else if (currentLeft < minSafe) {
        const cyclesToAdd = Math.ceil((minSafe - currentLeft) / cycleWidth);
        shiftDelta = cyclesToAdd * cycleWidth;
      } else if (currentLeft > maxSafe) {
        const cyclesToSub = Math.ceil((currentLeft - maxSafe) / cycleWidth);
        shiftDelta = -cyclesToSub * cycleWidth;
      }

      if (Math.abs(shiftDelta) > 0.5) {
        isNormalizingRef.current = true;
        track.scrollLeft = currentLeft + shiftDelta;
        if (activeMouseDragRef.current) {
          dragStartScrollLeftRef.current += shiftDelta;
        }
        window.requestAnimationFrame(() => {
          isNormalizingRef.current = false;
        });
      }

      return shiftDelta;
    },
    [anchorCopyIndex, copiesCount, measureGeometry]
  );

  // Position track on the center anchor copy when products load or resize changes geometry
  useEffect(() => {
    if (!hasMultipleProducts || isLoading || Boolean(error)) {
      initializedLengthRef.current = 0;
      return;
    }
    const track = trackRef.current;
    if (!track) return;

    const placeAtAnchor = () => {
      const geo = measureGeometry();
      if (!geo) return;
      if (initializedLengthRef.current !== products.length) {
        isNormalizingRef.current = true;
        track.scrollLeft = anchorCopyIndex * geo.cycleWidth;
        initializedLengthRef.current = products.length;
        window.requestAnimationFrame(() => {
          isNormalizingRef.current = false;
        });
      } else {
        normalizeScrollPosition(false);
      }
    };

    const rafId = window.requestAnimationFrame(placeAtAnchor);

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', placeAtAnchor);
      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', placeAtAnchor);
      };
    }

    const observer = new ResizeObserver(() => placeAtAnchor());
    observer.observe(track);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [
    anchorCopyIndex,
    error,
    hasMultipleProducts,
    isLoading,
    measureGeometry,
    normalizeScrollPosition,
    products.length,
  ]);

  const stepByOne = useCallback(
    (direction: 'next' | 'prev') => {
      const track = trackRef.current;
      const geo = measureGeometry();
      if (!track || !geo) return;

      cancelAnimation();
      // Silently normalize to a safe middle cycle BEFORE starting the movement
      normalizeScrollPosition(true);

      const { stepPx } = geo;
      const rawStart = track.scrollLeft;
      const nearestGrid = Math.round(rawStart / stepPx) * stepPx;
      // Only snap tiny subpixel drift so manual positions remain natural
      const alignedStart = Math.abs(rawStart - nearestGrid) < 4 ? nearestGrid : rawStart;
      const targetLeft = direction === 'next' ? alignedStart + stepPx : alignedStart - stepPx;

      if (prefersReducedMotion) {
        track.scrollLeft = targetLeft;
        normalizeScrollPosition(true);
        return;
      }

      isAnimatingRef.current = true;
      const startTime = performance.now();

      const tick = (now: number) => {
        const el = trackRef.current;
        if (!el || !isAnimatingRef.current) return;

        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / STEP_ANIMATION_DURATION_MS);
        const eased = easeInOutCubic(progress);

        el.scrollLeft = rawStart + (targetLeft - rawStart) * eased;

        if (progress < 1) {
          animRafRef.current = window.requestAnimationFrame(tick);
        } else {
          animRafRef.current = null;
          isAnimatingRef.current = false;
          normalizeScrollPosition(true);
        }
      };

      animRafRef.current = window.requestAnimationFrame(tick);
    },
    [cancelAnimation, measureGeometry, normalizeScrollPosition, prefersReducedMotion]
  );

  const stepByOneRef = useRef(stepByOne);
  stepByOneRef.current = stepByOne;

  const clearAutoplayTimer = useCallback(() => {
    if (autoplayTimerRef.current !== null) {
      window.clearTimeout(autoplayTimerRef.current);
      autoplayTimerRef.current = null;
    }
  }, []);

  const scheduleNextAutoAdvance = useCallback(() => {
    clearAutoplayTimer();
    if (
      prefersReducedMotion ||
      isLoading ||
      Boolean(error) ||
      !hasMultipleProducts ||
      isDragging
    ) {
      return;
    }

    autoplayTimerRef.current = window.setTimeout(() => {
      stepByOneRef.current('next');
      scheduleNextAutoAdvance();
    }, autoAdvanceMs);
  }, [
    autoAdvanceMs,
    clearAutoplayTimer,
    error,
    hasMultipleProducts,
    isDragging,
    isLoading,
    prefersReducedMotion,
  ]);

  useEffect(() => {
    scheduleNextAutoAdvance();
    return () => {
      clearAutoplayTimer();
      cancelAnimation();
    };
  }, [scheduleNextAutoAdvance, clearAutoplayTimer, cancelAnimation]);

  const handleManualStep = (direction: 'next' | 'prev') => {
    stepByOne(direction);
    scheduleNextAutoAdvance();
  };

  const handleScroll = () => {
    if (isNormalizingRef.current || isAnimatingRef.current) return;
    normalizeScrollPosition(false);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasMultipleProducts) return;
    if ((e.target as HTMLElement).closest('button')) return;

    cancelAnimation();

    if (e.pointerType !== 'mouse') {
      scheduleNextAutoAdvance();
      return;
    }
    if (e.button !== 0) return;

    const track = trackRef.current;
    if (!track) return;

    // Prevent native anchor/image drag-and-drop so mouse drag scrolling works seamlessly over cards
    e.preventDefault();

    normalizeScrollPosition(false);
    activeMouseDragRef.current = true;
    didDragRef.current = false;
    dragStartXRef.current = e.clientX;
    dragStartScrollLeftRef.current = track.scrollLeft;
    setIsDragging(true);
  };

  const finishMouseDrag = useCallback(() => {
    if (!activeMouseDragRef.current) return;
    activeMouseDragRef.current = false;
    setIsDragging(false);
    normalizeScrollPosition(false);
    scheduleNextAutoAdvance();
    window.setTimeout(() => {
      didDragRef.current = false;
    }, 60);
  }, [normalizeScrollPosition, scheduleNextAutoAdvance]);

  useEffect(() => {
    if (!isDragging) return;

    const handleWindowPointerMove = (e: PointerEvent) => {
      if (!activeMouseDragRef.current) return;
      const track = trackRef.current;
      if (!track) return;

      const deltaX = e.clientX - dragStartXRef.current;
      if (Math.abs(deltaX) > DRAG_CLICK_THRESHOLD_PX) {
        didDragRef.current = true;
      }
      track.scrollLeft = dragStartScrollLeftRef.current - deltaX;
      normalizeScrollPosition(false);
    };

    const handleWindowPointerUp = () => {
      finishMouseDrag();
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
    };
  }, [isDragging, finishMouseDrag, normalizeScrollPosition]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!hasMultipleProducts) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleManualStep('next');
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleManualStep('prev');
    }
  };

  return (
    <section aria-label={title} className={sectionClassName}>
      {/* Header Row aligned with Site Container */}
      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            {kicker && (
              <p className="text-xs font-light uppercase tracking-[0.22em] text-gold-muted">
                {kicker}
              </p>
            )}
            <h2 className="mt-2 font-display text-3xl font-normal uppercase tracking-[0.06em] text-espresso sm:text-4xl">
              {title}
            </h2>
          </div>

          <div className="flex items-center gap-3 self-start md:self-auto">
            {hasMultipleProducts && (
              <div className="hidden items-center gap-2 sm:flex">
                <button
                  type="button"
                  onClick={() => handleManualStep('prev')}
                  aria-label={`Scroll ${title} left`}
                  className="flex h-10 w-10 items-center justify-center border border-espresso/20 text-espresso transition-colors hover:border-espresso hover:bg-espresso hover:text-ivory"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleManualStep('next')}
                  aria-label={`Scroll ${title} right`}
                  className="flex h-10 w-10 items-center justify-center border border-espresso/20 text-espresso transition-colors hover:border-espresso hover:bg-espresso hover:text-ivory"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {viewAllHref && (
              <AppLink
                to={viewAllHref}
                className="inline-flex min-h-[40px] items-center gap-2 border border-espresso/25 px-5 py-2 text-xs font-light uppercase tracking-[0.16em] text-espresso whitespace-nowrap transition-colors hover:border-espresso hover:bg-espresso hover:text-ivory"
              >
                <span>{viewAllLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </AppLink>
            )}
          </div>
        </div>
      </div>

      {/* Seamless Infinite Horizontal Track: 5px left/right item padding = 10px visible gap */}
      <div className="mt-10 w-full">
        {error ? (
          <div className="mx-auto max-w-7xl px-6 lg:px-10">
            <div className="border border-crimson/25 bg-white px-6 py-10 text-center">
              <p className="text-sm font-light text-espresso">{error}</p>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="mt-4 min-h-[42px] border border-espresso px-6 py-2 text-xs font-light uppercase tracking-[0.16em] text-espresso transition-colors hover:bg-espresso hover:text-ivory"
                >
                  Retry
                </button>
              )}
            </div>
          </div>
        ) : isLoading ? (
          <div className="flex overflow-hidden px-[19px] lg:px-[max(calc(2.5rem-5px),calc((100vw-80rem)/2+2.5rem-5px))]">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="w-[68vw] shrink-0 animate-pulse px-[5px] sm:w-[42vw] md:w-[31vw] lg:w-[min(23.5vw,238.5px)] xl:w-[min(22vw,302.5px)]"
              >
                <div className="aspect-[3/4] w-full bg-ivory-deep" />
                <div className="mt-3.5 h-5 w-2/3 bg-ivory-deep" />
                <div className="mt-2 h-4 w-1/3 bg-ivory-deep" />
              </div>
            ))}
          </div>
        ) : products.length === 0 ? null : (
          <div
            ref={trackRef}
            role="region"
            aria-label={`${title} horizontal carousel`}
            tabIndex={0}
            onKeyDown={handleKeyDown}
            onScroll={handleScroll}
            onDragStart={(e) => e.preventDefault()}
            onMouseDown={(e) => {
              if (
                hasMultipleProducts &&
                e.button === 0 &&
                !(e.target as HTMLElement).closest('button')
              ) {
                e.preventDefault();
              }
            }}
            onPointerDown={handlePointerDown}
            onTouchStart={() => {
              cancelAnimation();
              clearAutoplayTimer();
            }}
            onTouchEnd={() => {
              normalizeScrollPosition(false);
              scheduleNextAutoAdvance();
            }}
            onWheel={() => {
              cancelAnimation();
              scheduleNextAutoAdvance();
            }}
            className={`no-scrollbar flex w-full overflow-x-auto overscroll-x-contain touch-pan-x px-[19px] lg:px-[max(calc(2.5rem-5px),calc((100vw-80rem)/2+2.5rem-5px))] focus-visible:outline-none ${
              hasMultipleProducts
                ? isDragging
                  ? 'cursor-grabbing select-none'
                  : 'cursor-grab'
                : ''
            }`}
          >
            {loopedProducts.map(({ product, copyIndex }) => (
              <div
                key={`${copyIndex}-${product.id}`}
                onClickCapture={(e) => {
                  if (didDragRef.current) {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
                className="w-[68vw] shrink-0 px-[5px] sm:w-[42vw] md:w-[31vw] lg:w-[min(23.5vw,238.5px)] xl:w-[min(22vw,302.5px)]"
              >
                <ProductCard product={product} showQuickAdd />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

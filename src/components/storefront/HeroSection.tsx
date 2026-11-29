import { useCallback, useEffect, useRef, useState } from 'react';
import { HERO_CAMPAIGN_SLIDES } from '../../data/sampleCatalogue';
import { AppLink } from '../ui/AppLink';
import { SafeImage } from '../ui/SafeImage';

const AUTO_ADVANCE_MS = 3600;
const SWIPE_THRESHOLD_PX = 45;
const CLICK_DRAG_THRESHOLD_PX = 8;

export function HeroSection() {
  const slides = HERO_CAMPAIGN_SLIDES;
  const totalSlides = slides.length;

  const [activeIndex, setActiveIndex] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const pointerStartXRef = useRef<number | null>(null);
  const pointerStartYRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const didDragRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setPrefersReducedMotion(mediaQuery.matches);
    updatePreference();
    mediaQuery.addEventListener('change', updatePreference);
    return () => mediaQuery.removeEventListener('change', updatePreference);
  }, []);

  const goToSlide = useCallback(
    (targetIndex: number) => {
      setActiveIndex(((targetIndex % totalSlides) + totalSlides) % totalSlides);
    },
    [totalSlides]
  );

  const goNext = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % totalSlides);
  }, [totalSlides]);

  const goPrev = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  }, [totalSlides]);

  // Continuous 3.6s autoplay loop; restarts cleanly after manual slide changes and never disables on hover/focus.
  useEffect(() => {
    if (prefersReducedMotion || isSwiping || totalSlides <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % totalSlides);
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [prefersReducedMotion, isSwiping, totalSlides, activeIndex]);

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    activePointerIdRef.current = e.pointerId;
    pointerStartXRef.current = e.clientX;
    pointerStartYRef.current = e.clientY;
    didDragRef.current = false;
    setIsSwiping(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (
      activePointerIdRef.current !== e.pointerId ||
      pointerStartXRef.current === null ||
      pointerStartYRef.current === null
    ) {
      return;
    }
    const deltaX = Math.abs(e.clientX - pointerStartXRef.current);
    const deltaY = Math.abs(e.clientY - pointerStartYRef.current);
    if (deltaX > CLICK_DRAG_THRESHOLD_PX && deltaX > deltaY) {
      didDragRef.current = true;
    }
  };

  const finishPointerGesture = (e: React.PointerEvent<HTMLElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    if (pointerStartXRef.current !== null && pointerStartYRef.current !== null) {
      const deltaX = e.clientX - pointerStartXRef.current;
      const deltaY = e.clientY - pointerStartYRef.current;
      if (Math.abs(deltaX) >= SWIPE_THRESHOLD_PX && Math.abs(deltaX) > Math.abs(deltaY)) {
        if (deltaX < 0) {
          goNext();
        } else {
          goPrev();
        }
      }
    }
    activePointerIdRef.current = null;
    pointerStartXRef.current = null;
    pointerStartYRef.current = null;
    setIsSwiping(false);
    window.setTimeout(() => {
      didDragRef.current = false;
    }, 60);
  };

  const handlePointerCancel = () => {
    activePointerIdRef.current = null;
    pointerStartXRef.current = null;
    pointerStartYRef.current = null;
    didDragRef.current = false;
    setIsSwiping(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    }
  };

  const activeSlide = slides[activeIndex];

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Signature Tiramisu Campaigns"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointerGesture}
      onPointerCancel={handlePointerCancel}
      onKeyDown={handleKeyDown}
      className="group/hero relative h-[100svh] min-h-[620px] w-full overflow-hidden bg-espresso select-none touch-pan-y"
    >
      {/* Stacked Split-Screen Photographic Slides */}
      {slides.map((slide, index) => {
        const isActive = index === activeIndex;
        return (
          <div
            key={slide.id}
            aria-hidden={!isActive}
            className={`absolute inset-0 grid h-full w-full grid-cols-1 grid-rows-1 md:grid-cols-2 ${
              prefersReducedMotion
                ? isActive
                  ? 'opacity-100 z-[1]'
                  : 'opacity-0 z-0 pointer-events-none'
                : `transition-opacity duration-700 ease-out ${
                    isActive ? 'opacity-100 z-[1]' : 'opacity-0 z-0 pointer-events-none'
                  }`
            }`}
          >
            {/* Left Side (Desktop/Tablet only): Macro Close-Up Layers */}
            <div className="relative hidden h-full w-full overflow-hidden md:block">
              <SafeImage
                src={slide.leftImage}
                alt={slide.leftAlt}
                loading={index === 0 ? 'eager' : 'lazy'}
                fetchPriority={index === 0 ? 'high' : 'auto'}
                draggable={false}
                className="h-full w-full object-cover object-center"
              />
            </div>

            {/* Right Side (Single Primary Hero on Mobile): Complete Product Presentation */}
            <div className="relative h-full w-full overflow-hidden">
              <SafeImage
                src={slide.rightImage}
                alt={slide.rightAlt}
                loading={index === 0 ? 'eager' : 'lazy'}
                fetchPriority={index === 0 ? 'high' : 'auto'}
                draggable={false}
                className="h-full w-full object-cover object-center"
              />
            </div>
          </div>
        );
      })}

      {/* Centered Product Title Straddling the Split Boundary (Reduced 20% = 80% of prior size) */}
      <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-6 pt-12 md:pt-14">
        <div className="pointer-events-auto relative px-8 py-6 text-center bg-[radial-gradient(ellipse_at_center,rgba(48,35,31,0.44)_0%,rgba(48,35,31,0.18)_48%,rgba(48,35,31,0)_74%)]">
          <AppLink
            to={`/product/${activeSlide.productSlug}`}
            aria-label={`Explore ${activeSlide.ariaLabel}`}
            onClick={(e) => {
              if (didDragRef.current) {
                e.preventDefault();
              }
            }}
            className="group inline-block focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/80"
          >
            <h1
              aria-live="polite"
              className="font-display text-[2.4rem] font-normal uppercase leading-[0.98] tracking-[0.14em] text-white [text-shadow:0_2px_20px_rgba(48,35,31,0.55)] transition-opacity duration-200 group-hover:opacity-90 sm:text-[3rem] md:text-[3.6rem] lg:text-[4.2rem]"
            >
              <span className="block">{activeSlide.titleLines[0]}</span>
              <span className="mt-1 block">{activeSlide.titleLines[1]}</span>
            </h1>
          </AppLink>
        </div>
      </div>

      {/* Ultra-Clean Minimal Slide Indicators */}
      <div
        role="tablist"
        aria-label="Hero slide indicators"
        className="absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 px-4 py-2"
      >
        {slides.map((slide, index) => {
          const isActive = index === activeIndex;
          return (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={`Slide ${index + 1}: ${slide.ariaLabel}`}
              onClick={() => goToSlide(index)}
              className="group flex min-h-[28px] items-center px-1 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white"
            >
              <span
                className={`block h-[2px] transition-all duration-300 ${
                  isActive
                    ? 'w-10 bg-white'
                    : 'w-6 bg-white/45 group-hover:bg-white/75'
                }`}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}

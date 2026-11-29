import { ArrowRight } from 'lucide-react';
import { AppLink } from '../components/ui/AppLink';
import { SafeImage } from '../components/ui/SafeImage';
import { EDITORIAL_ASSETS } from '../data/sampleCatalogue';
import { useBusinessSettings } from '../state/BusinessSettingsContext';

export function OurStoryPage() {
  const { settings } = useBusinessSettings();
  const { cmsContent, brandName, addressLine } = settings;

  return (
    <div className="py-14 lg:py-20">
      <div className="mx-auto max-w-6xl px-6 lg:px-10">
        {/* Editorial Intro */}
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-light uppercase tracking-[0.24em] text-gold-muted">
            {brandName} · {addressLine}
          </p>
          <h1 className="mt-4 font-display text-4xl font-normal uppercase leading-tight tracking-[0.06em] text-espresso sm:text-5xl">
            {cmsContent.aboutHeadline}
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-base font-extralight leading-relaxed text-espresso-soft sm:text-lg">
            {cmsContent.aboutIntro}
          </p>
        </div>

        {/* Asymmetric Editorial Image + Copy */}
        <div className="mt-16 grid grid-cols-1 items-stretch gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="aspect-[3/4] h-full w-full overflow-hidden border border-espresso/10 bg-ivory-deep">
              <SafeImage
                src={EDITORIAL_ASSETS.storyAtelier}
                alt="Pastry finishing inside the Lusso Pastry kitchen"
                loading="eager"
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="flex flex-col justify-center space-y-6 lg:col-span-6">
            <h2 className="font-display text-3xl font-normal uppercase tracking-[0.06em] text-espresso">
              The Craft Behind Every Layer
            </h2>
            <p className="text-base font-extralight leading-relaxed text-espresso-soft">
              {cmsContent.aboutStoryParagraph1}
            </p>
            <p className="text-sm font-extralight leading-relaxed text-espresso-soft">
              {cmsContent.aboutStoryParagraph2}
            </p>

            <div className="border-t border-espresso/12 pt-6">
              <p className="text-xs font-light uppercase tracking-[0.18em] text-gold-muted">
                Editorial Note
              </p>
              <p className="mt-2 text-xs font-extralight leading-relaxed text-espresso-soft">
                Additional founder background, founding milestones, and bespoke photography will be updated here once provided by the Lusso Pastry team.
              </p>
            </div>
          </div>
        </div>

        {/* Three Craft Pillars */}
        <div className="mt-20 grid grid-cols-1 gap-8 border-y border-espresso/12 py-14 md:grid-cols-3">
          <div>
            <p className="text-xs font-light uppercase tracking-[0.2em] text-gold-muted">
              01 · Tiramisu &amp; Creams
            </p>
            <h3 className="mt-2 font-display text-xl font-normal uppercase tracking-[0.05em] text-espresso">
              Daily Assembly
            </h3>
            <p className="mt-3 text-sm font-extralight leading-relaxed text-espresso-soft">
              Mascarpone creams and espresso-steeped sponges are prepared in measured daily batches to preserve delicacy and texture.
            </p>
          </div>

          <div>
            <p className="text-xs font-light uppercase tracking-[0.2em] text-gold-muted">
              02 · Morning Pastries
            </p>
            <h3 className="mt-2 font-display text-xl font-normal uppercase tracking-[0.05em] text-espresso">
              Patient Fermentation
            </h3>
            <p className="mt-3 text-sm font-extralight leading-relaxed text-espresso-soft">
              Laminated doughs are rested and baked each morning for golden, crisp layers and an open, tender crumb.
            </p>
          </div>

          <div>
            <p className="text-xs font-light uppercase tracking-[0.2em] text-gold-muted">
              03 · Ethiopian Coffee
            </p>
            <h3 className="mt-2 font-display text-xl font-normal uppercase tracking-[0.05em] text-espresso">
              Single-Origin Pairing
            </h3>
            <p className="mt-3 text-sm font-extralight leading-relaxed text-espresso-soft">
              Highland espresso anchors both our café bar and the aromatic core of our signature tiramisu.
            </p>
          </div>
        </div>

        <div className="mt-14 text-center">
          <AppLink
            to="/menu"
            className="inline-flex min-h-[48px] items-center gap-2 bg-crimson px-8 py-3 text-xs font-light uppercase tracking-[0.18em] text-white transition-colors hover:bg-crimson-hover"
          >
            <span>Explore Our Creations</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </AppLink>
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { CheckCircle2, Clock, Globe, Mail, MapPin, Phone, Send } from 'lucide-react';
import { AppLink } from '../components/ui/AppLink';
import { SectionHeading } from '../components/ui/SectionHeading';
import { trackAnalyticsEvent } from '../lib/analytics';
import { parsePhoneNumbers } from '../lib/formatters';
import { formatOpeningTime, getAddisAbabaWeekdayKey } from '../lib/openingHours';
import { contactService } from '../services/patisserieRepository';
import { useBusinessSettings } from '../state/BusinessSettingsContext';

export function ContactPage() {
  const { settings } = useBusinessSettings();
  const { branchName, addressLine, cityCountry, timezone, contactPlaceholders, openingHours } =
    settings;
  const todayKey = getAddisAbabaWeekdayKey();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('Custom Cake or Catering Inquiry');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !subject.trim() || message.trim().length < 10) {
      setFeedback({
        type: 'error',
        message: 'Please enter your name, subject, and a message of at least 10 characters.',
      });
      return;
    }
    if (!phone.trim() && !email.trim()) {
      setFeedback({
        type: 'error',
        message: 'Please provide either a phone number or an email address so we can reply.',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const response = await contactService.submitInquiry({
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        subject: subject.trim(),
        message: message.trim(),
        website,
      });
      trackAnalyticsEvent('contact_inquiry', { subject: subject.trim() });
      setFeedback({ type: 'success', message: response.message });
      setFullName('');
      setPhone('');
      setEmail('');
      setMessage('');
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to submit your inquiry right now. Please call us directly.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="py-14 lg:py-20">
      <div className="mx-auto max-w-6xl px-6 lg:px-10">
        <SectionHeading
          kicker="Boutique & Inquiries"
          title="Location & Contact"
          subtitle="Visit our flagship pasticceria café in Summit Fiyel Bet, Addis Ababa, or send us a direct inquiry."
        />

        <div className="mt-12 grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Configurable Business Information */}
          <div className="space-y-8 border border-espresso/12 bg-white p-8 sm:p-10 lg:col-span-5">
            <div>
              <p className="text-xs font-light uppercase tracking-[0.2em] text-gold-muted">
                {branchName}
              </p>
              <h2 className="mt-2 font-display text-2xl font-normal uppercase tracking-[0.06em] text-espresso">
                {addressLine}
              </h2>
              <p className="mt-1 text-base font-extralight text-espresso-soft">
                {cityCountry}
              </p>
            </div>

            <div className="space-y-5 border-t border-espresso/12 pt-6 text-sm font-extralight">
              <div className="flex items-start gap-3.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-crimson" aria-hidden="true" />
                <div>
                  <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso">
                    Address
                  </p>
                  <p className="mt-1 text-espresso-soft">
                    {addressLine}, {cityCountry}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-crimson" aria-hidden="true" />
                <div>
                  <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso">
                    Telephone
                  </p>
                  {(() => {
                    const phones = parsePhoneNumbers(contactPlaceholders.phoneLabel);
                    if (phones.length === 0) {
                      return (
                        <p className="mt-1 text-espresso-soft">
                          {contactPlaceholders.phoneLabel}
                        </p>
                      );
                    }
                    return (
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                        {phones.map((item, idx) => (
                          <span key={item.href} className="inline-flex items-center gap-3">
                            {idx > 0 && <span className="text-espresso-soft/50" aria-hidden="true">·</span>}
                            <a
                              href={item.href}
                              className="tabular-nums text-espresso underline decoration-espresso/25 underline-offset-4 transition-colors hover:text-crimson hover:decoration-crimson"
                            >
                              {item.display}
                            </a>
                          </span>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-crimson" aria-hidden="true" />
                <div>
                  <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso">
                    Email
                  </p>
                  <p className="mt-1 text-espresso-soft">
                    {contactPlaceholders.emailLabel}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-crimson" aria-hidden="true" />
                <div className="w-full">
                  <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso">
                    Opening Hours ({timezone})
                  </p>
                  {openingHours.isConfirmed ? (
                    <ul className="mt-2 space-y-1 text-xs">
                      {openingHours.days.map((entry) => {
                        const isToday = entry.day === todayKey;
                        return (
                          <li
                            key={entry.day}
                            className={`flex items-center justify-between gap-4 ${
                              isToday ? 'font-normal text-espresso' : 'text-espresso-soft'
                            }`}
                          >
                            <span>
                              {entry.label}
                              {isToday ? ' (Today)' : ''}
                            </span>
                            <span className="tabular-nums">
                              {entry.isClosed
                                ? 'Closed'
                                : `${formatOpeningTime(entry.openTime)} – ${formatOpeningTime(entry.closeTime)}`}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="mt-1 text-espresso-soft">
                      {openingHours.note || 'Opening hours coming soon'}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Globe className="mt-0.5 h-4 w-4 shrink-0 text-crimson" aria-hidden="true" />
                <div>
                  <p className="text-xs font-light uppercase tracking-[0.14em] text-espresso">
                    Social Channels
                  </p>
                  <p className="mt-1 text-espresso-soft">
                    {contactPlaceholders.instagramHandle}
                  </p>
                  <p className="mt-0.5 text-espresso-soft">
                    {contactPlaceholders.tiktokHandle}
                  </p>
                </div>
              </div>
            </div>

            <div className="border-t border-espresso/12 pt-6">
              <p className="text-xs font-light leading-relaxed text-espresso-soft">
                Official telephone lines are active for direct inquiries. Looking to unsubscribe from
                email updates? Visit our{' '}
                <AppLink
                  to="/privacy#unsubscribe"
                  className="text-espresso underline underline-offset-4 hover:text-crimson"
                >
                  Newsletter Unsubscribe Form
                </AppLink>
                .
              </p>
            </div>
          </div>

          {/* Direct Contact Inquiry Form + Map Placeholder */}
          <div className="space-y-8 lg:col-span-7">
            <section className="border border-espresso/12 bg-white p-8 sm:p-10">
              <p className="text-xs font-light uppercase tracking-[0.2em] text-gold-muted">
                Direct Message
              </p>
              <h2 className="mt-2 font-display text-2xl font-normal uppercase tracking-[0.06em] text-espresso">
                Send an Inquiry
              </h2>
              <p className="mt-2 text-xs font-light leading-relaxed text-espresso-soft">
                Ask about custom celebration cakes, private event trays, allergen details, or store
                availability in Addis Ababa.
              </p>

              <form onSubmit={handleSubmitInquiry} noValidate className="mt-6 space-y-4">
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="contact-website">Leave empty</label>
                  <input
                    id="contact-website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="contact-fullname"
                      className="block text-[11px] font-light uppercase tracking-[0.14em] text-espresso"
                    >
                      Full Name *
                    </label>
                    <input
                      id="contact-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your full name"
                      className="mt-1.5 min-h-[42px] w-full border border-espresso/20 px-3.5 text-sm text-espresso"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="contact-phone"
                      className="block text-[11px] font-light uppercase tracking-[0.14em] text-espresso"
                    >
                      Ethiopian Phone Number
                    </label>
                    <input
                      id="contact-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g., 0911 000 000"
                      className="mt-1.5 min-h-[42px] w-full border border-espresso/20 px-3.5 text-sm text-espresso tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="contact-email"
                      className="block text-[11px] font-light uppercase tracking-[0.14em] text-espresso"
                    >
                      Email Address
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="mt-1.5 min-h-[42px] w-full border border-espresso/20 px-3.5 text-sm text-espresso"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="contact-subject"
                      className="block text-[11px] font-light uppercase tracking-[0.14em] text-espresso"
                    >
                      Subject *
                    </label>
                    <input
                      id="contact-subject"
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="mt-1.5 min-h-[42px] w-full border border-espresso/20 px-3.5 text-sm text-espresso"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="contact-message"
                    className="block text-[11px] font-light uppercase tracking-[0.14em] text-espresso"
                  >
                    Message *
                  </label>
                  <textarea
                    id="contact-message"
                    rows={4}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Share your preferred pastry selection, date, or question..."
                    className="mt-1.5 w-full border border-espresso/20 p-3.5 text-sm text-espresso"
                  />
                </div>

                <p className="text-[11px] font-light leading-relaxed text-espresso-soft">
                  By submitting this inquiry, you agree that we may store your details to respond to
                  your request as described in our{' '}
                  <AppLink
                    to="/privacy"
                    className="text-espresso underline underline-offset-4 hover:text-crimson"
                  >
                    Privacy Policy
                  </AppLink>
                  .
                </p>

                {feedback && (
                  <div
                    role={feedback.type === 'error' ? 'alert' : 'status'}
                    className={`flex items-start gap-2 border px-4 py-3 text-xs ${
                      feedback.type === 'success'
                        ? 'border-gold/50 bg-ivory text-espresso'
                        : 'border-crimson/60 bg-crimson/10 text-espresso'
                    }`}
                  >
                    {feedback.type === 'success' && (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-crimson" aria-hidden="true" />
                    )}
                    <span>{feedback.message}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <AppLink
                    to="/menu"
                    className="inline-flex min-h-[44px] items-center border border-espresso/25 px-5 py-2.5 text-xs font-light uppercase tracking-[0.16em] text-espresso transition-colors hover:border-espresso"
                  >
                    Browse Menu
                  </AppLink>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="lusso-tap inline-flex min-h-[44px] items-center gap-2 bg-crimson px-6 py-2.5 text-xs font-normal uppercase tracking-[0.16em] text-white transition-colors hover:bg-crimson-hover disabled:opacity-55"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{submitting ? 'Sending...' : 'Send Inquiry'}</span>
                  </button>
                </div>
              </form>
            </section>

            {/* Map Location Placeholder */}
            <div className="border border-espresso/12 bg-ivory-deep/70 p-8 sm:p-10">
              <p className="text-xs font-light uppercase tracking-[0.2em] text-gold-muted">
                Summit Fiyel Bet · Addis Ababa
              </p>
              <p className="mt-2 text-xs font-light leading-relaxed text-espresso-soft">
                Interactive map integration will display exact GPS pin coordinates once confirmed by
                Lusso Pastry management in business settings.
              </p>
              <div className="mt-5 flex min-h-[160px] flex-col items-center justify-center border border-dashed border-espresso/25 bg-ivory p-6 text-center">
                <MapPin className="h-6 w-6 text-crimson" aria-hidden="true" />
                <p className="mt-2 text-sm font-light uppercase tracking-[0.08em] text-espresso">
                  Lusso Pastry · Summit Fiyel Bet, Addis Ababa
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

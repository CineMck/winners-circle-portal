'use client';

// Free Mastermind funnel landing page (/mastermind) — targets NEW real estate
// agents from FB/IG ads. Registration creates a portal account with a no-card
// 30-day Core trial (POST /api/mastermind/register) and redirects to
// /mastermind/watch (pre-recorded training + slides).
//
// CSS is scoped under .mmlp (see mastermind.css) per the landing-page
// convention — never leak styles into the portal app.

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import './mastermind.css';

const PILLARS = [
  {
    num: '01',
    title: 'Be Seen',
    desc: "When you get your license, you're invisible — and visibility comes before credibility. The exact ways new agents get discovered fast, even with zero listings.",
  },
  {
    num: '02',
    title: 'Be Heard',
    desc: 'Your voice is your most underused tool. The video-first playbook John used to open doors that ignored his calls — people believe what they experience, not what you tell them.',
  },
  {
    num: '03',
    title: 'Be Relational',
    desc: 'The one most new agents get completely wrong. Stop chasing money — build the relationship bank account that makes clients come to you.',
  },
];

const CORE_FEATURES = [
  '4 live Zoom lessons per month with John',
  'Special guest calls + unlimited replay access',
  'Private community of producing agents',
  'Courses, challenges & premium resources',
  'Accountability that actually moves you',
];

const STEPS = [
  {
    n: '1',
    title: 'Register free',
    desc: 'Thirty seconds. No credit card — not now, not at day 30.',
  },
  {
    n: '2',
    title: 'Watch the training',
    desc: 'Instant access to the full mastermind session + the complete slide deck.',
  },
  {
    n: '3',
    title: 'Use your 30 free days',
    desc: 'Your Core membership is already active. Jump into the calls and community and see what changes.',
  },
];

const FAQS = [
  {
    q: 'Is this really free?',
    a: 'Yes. The training is free, the slide deck is free, and your first 30 days of Core membership are free. We never ask for a credit card, so there is nothing that can auto-bill you. At day 30 your access simply pauses unless you choose to keep it.',
  },
  {
    q: 'What happens after the 30 days?',
    a: "Nothing sneaky. Because we don't collect a card, you can't be charged. You'll get a heads-up email before your trial ends — if you love it, you can keep your membership in one click. If not, your access pauses and your progress is saved.",
  },
  {
    q: "I don't have my license yet. Is this for me?",
    a: "Absolutely. A good portion of the training speaks directly to people who are studying for the exam or choosing their first brokerage — including John's honest advice on both (he failed the test three times before passing, and he'll tell you exactly how he got through it).",
  },
  {
    q: 'Who is John Wentworth?',
    a: 'John started in real estate at 35 — flat broke, no network, during the foreclosure crisis. He personally sold 100+ homes a year before building a Michigan brokerage that now does $400M+ in annual sales, with 25 agents producing at a high level. The Winners Circle is where he coaches it all.',
  },
  {
    q: 'How long is the training?',
    a: 'About 45 minutes, on demand — watch it tonight, on your lunch break, whenever. The slide deck is yours to keep either way.',
  },
];

function readUtm(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const p = new URLSearchParams(window.location.search);
  return {
    utmSource: p.get('utm_source') || '',
    utmMedium: p.get('utm_medium') || '',
    utmCampaign: p.get('utm_campaign') || '',
    utmContent: p.get('utm_content') || '',
  };
}

export default function MastermindClient() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [utm, setUtm] = useState<Record<string, string>>({});

  useEffect(() => {
    setUtm(readUtm());
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitError('');
    const fd = new FormData(e.currentTarget);
    // Shared ID so the browser Pixel event and the server Conversions API
    // event deduplicate into one conversion on Meta's side.
    const eventId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `lead-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const payload = {
      eventId,
      firstName: String(fd.get('firstName') || '').trim(),
      lastName: String(fd.get('lastName') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      phone: String(fd.get('phone') || '').trim(),
      smsConsent: fd.get('smsConsent') === 'on',
      ...utm,
    };
    setSubmitting(true);
    try {
      const res = await fetch('/api/mastermind/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Something went wrong. Please try again.');
      }
      // Fire the Meta Pixel "Lead" conversion so ad campaigns optimize on it.
      if (typeof window !== 'undefined') {
        (window as Window & { fbq?: (...args: unknown[]) => void }).fbq?.(
          'track',
          'Lead',
          { content_name: 'Free Mastermind + 30-Day Core Trial' },
          { eventID: eventId }
        );
      }
      router.push('/mastermind/watch?registered=1');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      setSubmitting(false);
    }
  }

  const scrollToForm = () => {
    document.getElementById('register')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="mmlp">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet" />

      {/* ── NAV ── */}
      <nav className="mm-nav">
        <div className="container mm-nav-inner">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div className="mm-brand"><img src="/logo.png" alt="" width={30} height={33} /> <span>The Winners Circle</span></div>
          <button className="btn btn-gold btn-sm" onClick={scrollToForm}>Get Free Access</button>
        </div>
      </nav>

      {/* ── HERO ── */}
      <header className="mm-hero">
        <div className="container">
          <span className="mm-pill">Free training + 30 days of membership · No credit card</span>
          <h1>
            87% of New Agents Are Gone in 5 Years.
            <span className="gold"> Get the Playbook the Other 13% Use.</span>
          </h1>
          <p className="mm-hero-sub">
            A free on-demand mastermind for new (and about-to-be) real estate agents, taught by
            <strong> John Wentworth</strong> — who started flat broke at 35 and built a
            <strong> $400M/year</strong> brokerage. Watch it in the next 5 minutes.
          </p>
          <div className="mm-hero-cta">
            <button className="btn btn-gold btn-lg" onClick={scrollToForm}>Watch the Free Training →</button>
            <span className="mm-cta-note">Instant access · Slide deck included</span>
          </div>
          <div className="mm-trust">
            <div><strong>$400M+</strong><span>annual team sales</span></div>
            <div><strong>100+</strong><span>homes/yr sold personally</span></div>
            <div><strong>25</strong><span>high-producing agents coached</span></div>
          </div>
        </div>
      </header>

      {/* ── OFFER STACK ── */}
      <section className="mm-section">
        <div className="container">
          <span className="section-eyebrow">Everything you get — free</span>
          <h2 className="section-title">Register once. Unlock all three.</h2>
          <div className="mm-offer-grid">
            <div className="mm-offer-card">
              <div className="mm-offer-icon">🎥</div>
              <h3>The Mastermind Training</h3>
              <p>The full &ldquo;Be Seen. Be Heard. Be Relational.&rdquo; session — the three pillars John gives every new agent, plus the mindset shift that separates the 13% who make it.</p>
            </div>
            <div className="mm-offer-card">
              <div className="mm-offer-icon">📊</div>
              <h3>The Complete Slide Deck</h3>
              <p>Download the presentation as a PDF and keep it — the stats, the pillars, the relationship bank account, and the 7-day challenge to launch your pipeline.</p>
            </div>
            <div className="mm-offer-card featured">
              <div className="mm-offer-badge">$150 value — free</div>
              <div className="mm-offer-icon">🏆</div>
              <h3>30 Days of Core Membership</h3>
              <p>Full access to the Winners Circle for a month — on us:</p>
              <ul>
                {CORE_FEATURES.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <p className="mm-nocard">No credit card. Nothing to cancel.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── PILLARS ── */}
      <section className="mm-section alt">
        <div className="container">
          <span className="section-eyebrow">Inside the training</span>
          <h2 className="section-title">Not twenty tips. Not a 90-step plan. <span className="gold">Three things.</span></h2>
          <div className="mm-pillar-grid">
            {PILLARS.map((p) => (
              <div className="mm-pillar-card" key={p.num}>
                <span className="mm-pillar-num">{p.num}</span>
                <h3>{p.title}</h3>
                <p>{p.desc}</p>
              </div>
            ))}
          </div>
          <p className="mm-pillar-note">
            Plus: why perfection is the ultimate paralyzer, the truth about your first-year income, and the
            7-day challenge that puts it all into action.
          </p>
        </div>
      </section>

      {/* ── ABOUT JOHN ── */}
      <section className="mm-section">
        <div className="container mm-about">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/john-wentworth.jpg" alt="John Wentworth" className="mm-john" />
          <div>
            <span className="section-eyebrow">Your coach</span>
            <h2 className="section-title">This isn&rsquo;t theory. He lived all of it.</h2>
            <p className="mm-about-p">
              John Wentworth got into real estate at 35 — flat broke, no network, no plan B, in the middle
              of the foreclosure crisis. No one from his old life was going to buy a house from him.
            </p>
            <p className="mm-about-p">
              He outworked the market instead: over <strong>100 homes a year</strong> sold personally, then a
              Michigan brokerage doing <strong>$400M+ in annual sales</strong> across three offices — built
              largely by developing brand-new agents into six-figure producers.
            </p>
            <p className="mm-about-quote">&ldquo;You cannot outwork me. And this business will reward you for that.&rdquo;</p>
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS ── */}
      <section className="mm-section alt">
        <div className="container">
          <span className="section-eyebrow">How it works</span>
          <h2 className="section-title">Three steps. Five minutes.</h2>
          <div className="mm-steps">
            {STEPS.map((s) => (
              <div className="mm-step" key={s.n}>
                <span className="mm-step-num">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FORM ── */}
      <section className="mm-section" id="register">
        <div className="container mm-form-wrap">
          <div className="mm-form-copy">
            <span className="section-eyebrow">Free instant access</span>
            <h2 className="section-title">Watch the training <span className="gold">right now</span></h2>
            <p className="mm-form-sub">
              Register below and you&rsquo;ll be watching in under a minute — with your 30 free days of Core
              membership already active.
            </p>
            <ul className="mm-form-checklist">
              <li>The full mastermind training, on demand</li>
              <li>The complete slide deck (PDF)</li>
              <li>30 days of Core membership — no card required</li>
            </ul>
          </div>
          <form className="mm-form" onSubmit={handleSubmit}>
            <div className="mm-form-row">
              <div>
                <label htmlFor="mm-first">First name *</label>
                <input id="mm-first" name="firstName" type="text" autoComplete="given-name" required maxLength={100} />
              </div>
              <div>
                <label htmlFor="mm-last">Last name *</label>
                <input id="mm-last" name="lastName" type="text" autoComplete="family-name" required maxLength={100} />
              </div>
            </div>
            <label htmlFor="mm-email">Email *</label>
            <input id="mm-email" name="email" type="email" autoComplete="email" required maxLength={200} />
            <label htmlFor="mm-phone">Mobile phone *</label>
            <input id="mm-phone" name="phone" type="tel" autoComplete="tel" required maxLength={50} />
            <label className="mm-consent">
              <input type="checkbox" name="smsConsent" />
              <span>
                Text me my access link + occasional tips from John. Msg &amp; data rates may apply. Reply STOP
                to opt out. See our <a href="/sms-policy" target="_blank">SMS policy</a>.
              </span>
            </label>
            <button type="submit" className="btn btn-gold btn-lg mm-submit" disabled={submitting}>
              {submitting ? 'Setting up your access…' : 'Get Instant Access — Free →'}
            </button>
            {submitError && <p className="mm-error" role="alert">{submitError}</p>}
            <p className="mm-fineprint">
              No credit card required. We&rsquo;ll create your free member account with this email. By
              registering you agree to our <a href="/terms" target="_blank">terms</a> and{' '}
              <a href="/privacy" target="_blank">privacy policy</a>.
            </p>
          </form>
        </div>
      </section>

      {/* ── FAQ ── */}
      <section className="mm-section alt">
        <div className="container">
          <span className="section-eyebrow">Questions</span>
          <h2 className="section-title">Asked and answered</h2>
          <div className="mm-faq">
            {FAQS.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
          <div className="mm-final-cta">
            <button className="btn btn-gold btn-lg" onClick={scrollToForm}>Watch the Free Training →</button>
          </div>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer className="mm-footer">
        <div className="container">
          <p>© {new Date().getFullYear()} The Winners Circle · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/sms-policy">SMS Policy</a></p>
          <p className="mm-footer-note">This site is not part of, or endorsed by, Facebook, Instagram or Meta in any way.</p>
        </div>
      </footer>
    </div>
  );
}

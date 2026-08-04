'use client';

// Wentworth Real Estate Group team signup (/wentworth) — UNLISTED page shared
// privately with John's agents. Registration creates a portal account with
// comped Elevate, free forever (POST /api/wentworth/register).
//
// CSS is scoped under .wtlp (see wentworth.css) per the landing-page
// convention — never leak styles into the portal app.

import { useState } from 'react';
import './wentworth.css';

const ELEVATE_FEATURES = [
  'Everything in Core — 4 live Zoom lessons/month with John',
  'Special guest calls + unlimited replay access',
  'Private community, courses, challenges & premium resources',
  '2 additional live group calls every month',
  'Group Marketing Call (1×/month)',
  'Group Coaching Call (1×/month)',
  'Small group — limited to 10 people',
];

const STEPS = [
  {
    n: '1',
    title: 'Register below',
    desc: 'Thirty seconds. Use the email you want your member account on.',
  },
  {
    n: '2',
    title: 'Check your inbox',
    desc: 'Your welcome email has a one-tap activation link — click it and set your password.',
  },
  {
    n: '3',
    title: "You're in",
    desc: 'Your Elevate membership is already active. Calls, community, courses — all of it.',
  },
];

export default function WentworthClient() {
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [done, setDone] = useState(false);
  const [doneEmail, setDoneEmail] = useState('');

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitError('');
    const fd = new FormData(e.currentTarget);
    const payload = {
      firstName: String(fd.get('firstName') || '').trim(),
      lastName: String(fd.get('lastName') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      phone: String(fd.get('phone') || '').trim(),
    };
    setSubmitting(true);
    try {
      const res = await fetch('/api/wentworth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Something went wrong. Please try again.');
      }
      setDoneEmail(payload.email);
      setDone(true);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const scrollToForm = () => {
    document.getElementById('register')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="wtlp">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet" />

      {/* ── NAV ── */}
      <nav className="wt-nav">
        <div className="container wt-nav-inner">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div className="wt-brand"><img src="/logo.png" alt="" width={30} height={33} /> <span>The Winners Circle</span></div>
          <button className="btn btn-gold btn-sm" onClick={scrollToForm}>Claim Your Access</button>
        </div>
      </nav>

      {/* ── HERO ── */}
      <header className="wt-hero">
        <div className="container">
          <span className="wt-pill">Wentworth Real Estate Group · Team Exclusive</span>
          <h1>
            Your Elevate Membership.
            <span className="gold"> On John. Forever.</span>
          </h1>
          <p className="wt-hero-sub">
            As a <strong>Wentworth Real Estate Group</strong> agent, your full Winners Circle
            <strong> Elevate membership</strong> — a <strong>$495/month</strong> plan — is free for as long
            as you&rsquo;re on the team. No card. No trial. Nothing to cancel. Compliments of John.
          </p>
          <div className="wt-hero-cta">
            <button className="btn btn-gold btn-lg" onClick={scrollToForm}>Claim Your Free Elevate Access →</button>
            <span className="wt-cta-note">Takes 30 seconds · Active immediately</span>
          </div>
        </div>
      </header>

      {/* ── WHAT'S INCLUDED ── */}
      <section className="wt-section alt">
        <div className="container">
          <span className="section-eyebrow">What&rsquo;s included</span>
          <h2 className="section-title">The full Elevate plan. <span className="gold">Nothing held back.</span></h2>
          <div className="wt-features-card">
            <div className="wt-features-badge">$495/mo value — free for the team</div>
            <ul className="wt-features">
              {ELEVATE_FEATURES.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS ── */}
      <section className="wt-section">
        <div className="container">
          <span className="section-eyebrow">How it works</span>
          <h2 className="section-title">Three steps. One minute.</h2>
          <div className="wt-steps">
            {STEPS.map((s) => (
              <div className="wt-step" key={s.n}>
                <span className="wt-step-num">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FORM ── */}
      <section className="wt-section alt" id="register">
        <div className="container wt-form-wrap">
          {done ? (
            <div className="wt-success" role="status">
              <div className="wt-success-icon">🏆</div>
              <h2 className="section-title">You&rsquo;re in!</h2>
              <p>
                Your Elevate membership is active. We sent an activation link to{' '}
                <strong className="gold">{doneEmail}</strong> — click it to set your password and jump
                into the portal.
              </p>
              <p className="wt-success-note">
                Don&rsquo;t see it? Check spam, or use &ldquo;Forgot password&rdquo; on the{' '}
                <a href="/login">login page</a> with that email.
              </p>
            </div>
          ) : (
            <>
              <div className="wt-form-copy">
                <span className="section-eyebrow">Team registration</span>
                <h2 className="section-title">Claim your <span className="gold">free Elevate access</span></h2>
                <p className="wt-form-sub">
                  Register below and your membership is active immediately — you&rsquo;ll get a welcome
                  email with a link to set your password.
                </p>
                <p className="wt-form-note">
                  This page is exclusively for Wentworth Real Estate Group team members. Please don&rsquo;t
                  share the link outside the team.
                </p>
              </div>
              <form className="wt-form" onSubmit={handleSubmit}>
                <div className="wt-form-row">
                  <div>
                    <label htmlFor="wt-first">First name *</label>
                    <input id="wt-first" name="firstName" type="text" autoComplete="given-name" required maxLength={100} />
                  </div>
                  <div>
                    <label htmlFor="wt-last">Last name *</label>
                    <input id="wt-last" name="lastName" type="text" autoComplete="family-name" required maxLength={100} />
                  </div>
                </div>
                <label htmlFor="wt-email">Email *</label>
                <input id="wt-email" name="email" type="email" autoComplete="email" required maxLength={200} />
                <label htmlFor="wt-phone">Mobile phone</label>
                <input id="wt-phone" name="phone" type="tel" autoComplete="tel" maxLength={50} />
                <button type="submit" className="btn btn-gold btn-lg wt-submit" disabled={submitting}>
                  {submitting ? 'Setting up your membership…' : 'Activate My Free Elevate Membership →'}
                </button>
                {submitError && <p className="wt-error" role="alert">{submitError}</p>}
                <p className="wt-fineprint">
                  We&rsquo;ll create your member account with this email. By registering you agree to our{' '}
                  <a href="/terms" target="_blank">terms</a> and <a href="/privacy" target="_blank">privacy policy</a>.
                </p>
              </form>
            </>
          )}
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer className="wt-footer">
        <div className="container">
          <p>© {new Date().getFullYear()} The Winners Circle · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
        </div>
      </footer>
    </div>
  );
}

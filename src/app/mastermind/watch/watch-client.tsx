'use client';

// /mastermind/watch — delivery page: pre-recorded webinar + slide deck PDF +
// membership CTAs. The video source comes from NEXT_PUBLIC_MASTERMIND_VIDEO_URL
// and can be a YouTube/Vimeo URL, a Mux playback URL (stream.mux.com/....m3u8),
// or a direct .mp4 — the player adapts. Unset = "coming soon" placeholder.

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import '../mastermind.css';

const MuxPlayer = dynamic(() => import('@mux/mux-player-react'), { ssr: false });

type Source =
  | { kind: 'youtube'; id: string }
  | { kind: 'vimeo'; id: string; hash?: string }
  | { kind: 'mux'; playbackId: string }
  | { kind: 'mp4'; url: string }
  | { kind: 'none' };

function parseSource(raw: string): Source {
  const url = (raw || '').trim();
  if (!url) return { kind: 'none' };
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return { kind: 'youtube', id: yt[1] };
  // Supports unlisted links (vimeo.com/<id>/<privacy-hash>) — the hash must be
  // passed to the player as ?h=<hash> or the embed shows "video doesn't exist".
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)(?:\/([0-9a-zA-Z]+))?/);
  if (vm) return { kind: 'vimeo', id: vm[1], hash: vm[2] };
  const mux = url.match(/stream\.mux\.com\/([\w]+)\.m3u8/);
  if (mux) return { kind: 'mux', playbackId: mux[1] };
  if (/\.m3u8(\?|$)/.test(url)) return { kind: 'mp4', url }; // generic HLS — let the browser/player try
  if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) return { kind: 'mp4', url };
  return { kind: 'mp4', url };
}

function Player({ source }: { source: Source }) {
  switch (source.kind) {
    case 'youtube':
      return (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${source.id}?rel=0&modestbranding=1`}
          title="Mastermind training"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      );
    case 'vimeo':
      return (
        <iframe
          src={`https://player.vimeo.com/video/${source.id}?dnt=1${source.hash ? `&h=${source.hash}` : ''}`}
          title="Mastermind training"
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
        />
      );
    case 'mux':
      return (
        <MuxPlayer
          playbackId={source.playbackId}
          streamType="on-demand"
          accentColor="#C9A227"
          metadata={{ video_title: 'Free Mastermind Training' }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
        />
      );
    case 'mp4':
      return <video controls playsInline preload="metadata" src={source.url} />;
    default:
      return (
        <div className="mm-player-placeholder">
          <span style={{ fontSize: 34 }}>🎬</span>
          <strong style={{ color: '#fff' }}>The training video is being uploaded.</strong>
          <span>Check your email — we&rsquo;ll send you the link the moment it&rsquo;s live. Your slide deck is ready below.</span>
        </div>
      );
  }
}

export default function WatchClient({ videoUrl }: { videoUrl: string }) {
  const [justRegistered, setJustRegistered] = useState(false);
  const source = parseSource(videoUrl);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setJustRegistered(new URLSearchParams(window.location.search).get('registered') === '1');
  }, []);

  return (
    <div className="mmlp">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet" />

      <nav className="mm-nav">
        <div className="container mm-nav-inner">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div className="mm-brand"><img src="/logo.png" alt="" width={30} height={33} /> <span>The Winners Circle</span></div>
          <a className="btn btn-gold btn-sm" href="/login">Member Login</a>
        </div>
      </nav>

      <header className="mm-watch-hero">
        <div className="container">
          {justRegistered && (
            <div className="mm-trial-banner">🏆 You&rsquo;re in — your 30 days of free Core membership are active. Check your email to activate your account.</div>
          )}
          <h1>Be Seen. Be Heard. <span className="gold">Be Relational.</span></h1>
          <p>
            The new agent playbook with John Wentworth. Grab a notebook — and when he gets to the 7-day
            challenge, take it seriously. That&rsquo;s where careers start.
          </p>
        </div>
      </header>

      <section style={{ paddingBottom: 76 }}>
        <div className="container">
          <div className="mm-player-wrap">
            <div className="mm-player-16x9">
              <Player source={source} />
            </div>
          </div>

          <div className="mm-watch-cards">
            <div className="mm-watch-card">
              <span className="ico">📊</span>
              <h3>Download the Slide Deck</h3>
              <p>The full presentation — the three pillars, the stats, the relationship bank account, and the 7-day challenge. Yours to keep.</p>
              <a className="btn btn-outline" href="/mastermind-slides.pdf" download>Download PDF →</a>
            </div>
            <div className="mm-watch-card">
              <span className="ico">🔥</span>
              <h3>Take the 7-Day Challenge</h3>
              <p>Five video texts a day for seven days. Short, imperfect, ask for nothing. Post &ldquo;COMMITTED&rdquo; in the community when you start.</p>
              <a className="btn btn-outline" href="/login">Post in the Community →</a>
            </div>
            <div className="mm-watch-card">
              <span className="ico">🏆</span>
              <h3>Your 30 Free Days Are Live</h3>
              <p>Weekly Zoom lessons with John, the member community, courses, and challenges — all unlocked. Check your email for your activation link.</p>
              <a className="btn btn-outline" href="/login">Enter the Winners Circle →</a>
            </div>
          </div>
        </div>
      </section>

      <footer className="mm-footer">
        <div className="container">
          <p>© {new Date().getFullYear()} The Winners Circle · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
        </div>
      </footer>
    </div>
  );
}

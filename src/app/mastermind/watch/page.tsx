import type { Metadata } from 'next';
import WatchClient from './watch-client';

// Delivery page for funnel registrants — keep it out of search results so the
// "free training" gate (registration) isn't bypassed via Google.
export const metadata: Metadata = {
  title: 'Watch the Training — The Winners Circle',
  description: 'Your free mastermind training and slide deck.',
  robots: { index: false, follow: false },
};

// The webinar recording (unlisted Vimeo). NEXT_PUBLIC_MASTERMIND_VIDEO_URL
// overrides it per-environment without a code change.
const DEFAULT_VIDEO_URL = 'https://vimeo.com/1213411152/28d6a37def';

export default function WatchPage() {
  return <WatchClient videoUrl={process.env.NEXT_PUBLIC_MASTERMIND_VIDEO_URL || DEFAULT_VIDEO_URL} />;
}

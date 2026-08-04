import type { Metadata } from 'next';
import WentworthClient from './wentworth-client';

// UNLISTED team page — noindex keeps it out of search engines; the link is
// shared privately with the Wentworth Real Estate Group team.
export const metadata: Metadata = {
  title: 'Wentworth Real Estate Group — Team Access | The Winners Circle',
  description:
    'Exclusive Winners Circle Elevate access for Wentworth Real Estate Group agents — compliments of John Wentworth.',
  robots: { index: false, follow: false },
};

export default function WentworthPage() {
  return <WentworthClient />;
}

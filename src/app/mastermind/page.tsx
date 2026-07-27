import type { Metadata } from 'next';
import MastermindClient from './mastermind-client';

export const metadata: Metadata = {
  title: 'Free Real Estate Mastermind + 30 Days Free — The Winners Circle',
  description:
    'Free on-demand training for new real estate agents from John Wentworth ($400M/yr brokerage) — plus 30 days of Winners Circle Core membership free. No credit card required.',
  openGraph: {
    type: 'website',
    title: 'The New Agent Playbook — Free Mastermind Training + 30 Days Free',
    description:
      '87% of new agents are gone in 5 years. Watch the free training the other 13% use — and get 30 days of Winners Circle Core membership free. No card required.',
    images: [
      {
        url: '/og-image.jpg',
        width: 1200,
        height: 630,
        alt: 'Free Real Estate Mastermind training with John Wentworth',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Free Real Estate Mastermind + 30 Days Free Membership',
    description:
      'Free training for new agents from John Wentworth — plus 30 days of Winners Circle Core membership. No card required.',
    images: ['/og-image.jpg'],
  },
};

export default function MastermindPage() {
  return <MastermindClient />;
}

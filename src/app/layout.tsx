import type {Metadata} from 'next';
import {Suspense} from 'react';
import {Atkinson_Hyperlegible, Bricolage_Grotesque} from 'next/font/google';
import './globals.css';
import {SiteSwitch} from '@/components/SiteSwitch';

const body = Atkinson_Hyperlegible({variable: '--font-body', subsets: ['latin'], weight: ['400', '700']});
const display = Bricolage_Grotesque({variable: '--font-display', subsets: ['latin']});

export const metadata: Metadata = {
  title: 'Live Poll · classroom voting',
  description: 'Join with a six-character code and vote. Results appear live on the host screen.',
};

export default function RootLayout({children}: LayoutProps<'/'>) {
  return (
    // The saved theme is applied before the page first paints, so it never flashes the other one.
    <html lang="en" className={`${body.variable} ${display.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{__html: `if(localStorage.getItem('poll-theme')==='light')document.documentElement.dataset.theme='light'`}} />
      </head>
      <body>{children}<Suspense><SiteSwitch /></Suspense></body>
    </html>
  );
}

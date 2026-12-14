import type {Metadata} from 'next';
import {Atkinson_Hyperlegible, Bricolage_Grotesque} from 'next/font/google';
import './globals.css';

const body = Atkinson_Hyperlegible({variable: '--font-body', subsets: ['latin'], weight: ['400', '700']});
const display = Bricolage_Grotesque({variable: '--font-display', subsets: ['latin']});

export const metadata: Metadata = {
  title: 'Live Poll · classroom voting',
  description: 'Join with a six-character code and vote. Results appear live on the host screen.',
};

export default function RootLayout({children}: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}

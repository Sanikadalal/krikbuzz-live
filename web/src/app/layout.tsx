import type { Metadata, Viewport } from 'next';
import { Inter, Sora } from 'next/font/google';
import { AuthProvider } from '@/lib/auth';
import Offline from '@/components/Offline';
import './globals.css';

const sora = Sora({ subsets: ['latin'], variable: '--font-sora', weight: ['400', '600', '700', '800'] });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata: Metadata = {
  title: 'Krikbuzz Live',
  description: 'A live cricket match centre: every ball as it lands, predictions, fan chat and Ask the match.',
  manifest: '/manifest.webmanifest',
};
export const viewport: Viewport = { themeColor: '#6CB8F8', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${sora.variable} ${inter.variable}`}>
      <body>
        <Offline />
        <AuthProvider>
          <div className="app">{children}</div>
        </AuthProvider>
      </body>
    </html>
  );
}

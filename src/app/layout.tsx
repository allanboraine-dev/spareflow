import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SpareFlow — Multi-Branch Stock Visibility & Smart Transfers',
  description: 'Multi-tenant B2B SaaS for parts businesses: real-time branch stock visibility, OEM search, and smart inter-branch transfers.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased font-sans">{children}</body>
    </html>
  );
}

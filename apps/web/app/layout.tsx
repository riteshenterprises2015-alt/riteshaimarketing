import './globals.css';
import AppShell from '@/components/AppShell';

export const metadata = {
  title: 'Ritesh AI Marketing',
  description: 'AI Marketing Automation Platform for Ritesh Enterprises — MargERP software',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900 antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}

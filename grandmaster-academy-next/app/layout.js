import './globals.css';

export const metadata = {
  title: 'Grandmaster Academy — Chess Trainer & Analyzer',
  description:
    'Train tactics, review any game move by move, and play Stockfish with a coach that explains why moves are good or bad. Runs fully in your browser.',
};

export const viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Inter:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body data-theme="slate" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}

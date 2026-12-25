import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FOOTY ARENA — Football Gaming Leagues & Tournaments",
  description: "Live football gaming leagues, knockout tournaments, fixtures, standings, and ELO rankings.",
  icons: {
    icon: [
      { url: "/favicon.png", type: "image/png" },
      { url: "/footy-arena-logo.jpeg", type: "image/jpeg" },
    ],
    shortcut: "/favicon.png",
    apple: "/favicon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark h-full antialiased">
      <head>
        <link rel="icon" type="image/png" href="/favicon.png" />
        <link rel="apple-touch-icon" href="/favicon.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Anton&family=Barlow:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        {children}
      </body>
    </html>
  );
}

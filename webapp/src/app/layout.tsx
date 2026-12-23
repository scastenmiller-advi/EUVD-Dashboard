import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EUVD Watchlist",
  description: "Beheer de vendors en producten die dagelijks op kwetsbaarheden worden gecontroleerd.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl">
      <body>{children}</body>
    </html>
  );
}

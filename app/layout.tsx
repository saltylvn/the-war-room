import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Self-hosted fonts (app/fonts, SIL OFL; see LICENSES.txt): builds never depend on Google Fonts.
const aspekta = localFont({
  src: [
    { path: "./fonts/aspekta-300.woff2", weight: "300" },
    { path: "./fonts/aspekta-400.woff2", weight: "400" },
    { path: "./fonts/aspekta-500.woff2", weight: "500" },
  ],
  variable: "--font-aspekta",
  display: "swap",
});
const dmMono = localFont({ src: "./fonts/dm-mono-latin-400.woff2", weight: "400", variable: "--font-dm-mono", display: "swap" });

export const metadata: Metadata = {
  title: "War Room",
  description: "A window into how the Factory is built and how it runs.",
  robots: { index: false, follow: false }, // private dashboard
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfcfc" },
    { media: "(prefers-color-scheme: dark)", color: "#050807" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${aspekta.variable} ${dmMono.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}

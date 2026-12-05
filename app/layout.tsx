import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Self-hosted fonts (app/fonts, SIL OFL; see LICENSES.txt): builds never depend on Google Fonts.
const inter = localFont({ src: "./fonts/inter-latin.woff2", weight: "100 900", variable: "--font-inter", display: "swap" });
const manrope = localFont({ src: "./fonts/manrope-latin.woff2", weight: "500 700", variable: "--font-manrope", display: "swap" });
const sourceCode = localFont({ src: "./fonts/source-code-pro-latin.woff2", weight: "400 500", variable: "--font-source-code", display: "swap" });

export const metadata: Metadata = {
  title: "War Room",
  description: "Mission control for the Factory's Special Ops agents.",
  robots: { index: false, follow: false }, // private dashboard
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfcfc" },
    { media: "(prefers-color-scheme: dark)", color: "#141414" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${manrope.variable} ${sourceCode.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}

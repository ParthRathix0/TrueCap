import type { Metadata } from "next";
import { Space_Grotesk, Space_Mono, Inter } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-display", weight: ["500", "700"] });
const mono = Space_Mono({ subsets: ["latin"], variable: "--font-mono", weight: ["400", "700"] });
const body = Inter({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "TrueCap — cryptographic receipts for real life",
  description: "Make screenshots, voice notes, and chat logs tamper-evident. Anchored on 0G.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${mono.variable} ${body.variable}`}>
      <body className="min-h-screen guilloche">
        <header className="border-b border-rule/70">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
            <Link href="/" className="font-display text-lg font-bold tracking-tight text-ink">
              True<span className="text-seal">Cap</span>
              <span className="ml-2 align-middle text-[0.6rem] font-normal uppercase tracking-[0.28em] text-ink-soft">
                notary
              </span>
            </Link>
            <nav className="flex items-center gap-2 text-sm">
              <Link href="/capture" className="btn btn-ghost">
                Capture
              </Link>
              <Link href="/verify" className="btn btn-ghost">
                Verify
              </Link>
            </nav>
          </div>
        </header>
        {children}
        <footer className="mx-auto max-w-5xl px-5 py-10 text-xs text-ink-soft">
          <hr className="dash-rule mb-4" />
          <p className="font-mono">
            Chain anchors the Merkle root · Storage holds the manifest · the verdict comes from a TEE. Built on 0G.
          </p>
        </footer>
      </body>
    </html>
  );
}

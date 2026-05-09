import type { Metadata } from "next";
import "./globals.css";
import { Nav } from "../components/Nav";

export const metadata: Metadata = {
  title: "Aegis — Agent Insurance Protocol",
  description: "The first slashable-stake insurance primitive for AI agents on Kite AI",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen">
        <div className="relative z-10">
          <Nav />
          <main className="max-w-6xl mx-auto px-4 py-10">{children}</main>
        </div>
      </body>
    </html>
  );
}

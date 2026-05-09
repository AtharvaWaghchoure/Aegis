"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import useSWR from "swr";

const links = [
  { href: "/",            label: "Pool" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/merchant",    label: "Merchant" },
  { href: "/buyer",       label: "Buyer" },
];

function ShieldIcon() {
  return (
    <svg width="18" height="20" viewBox="0 0 18 20" fill="none" aria-hidden="true">
      <path
        d="M9 1L1.5 4.5V9.5C1.5 13.64 4.86 17.49 9 18.5C13.14 17.49 16.5 13.64 16.5 9.5V4.5L9 1Z"
        stroke="currentColor" strokeWidth="1.4" fill="rgba(56,189,248,0.08)"
      />
      <path
        d="M6.5 10L8.25 11.75L11.5 8.5"
        stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"
      />
    </svg>
  );
}

export function Nav() {
  const path = usePathname();

  const { data: status } = useSWR(
    "nav-block",
    async () => {
      const r = await fetch(
        (process.env.NEXT_PUBLIC_FACILITATOR_URL || "http://localhost:3001") + "/status"
      );
      if (!r.ok) return null;
      return r.json();
    },
    { refreshInterval: 8000, shouldRetryOnError: false }
  );

  return (
    <header
      className="sticky top-0 z-50 border-b"
      style={{
        background: "rgba(2,5,10,0.85)",
        backdropFilter: "blur(12px)",
        borderColor: "rgba(56,189,248,0.10)",
      }}
    >
      <div className="max-w-6xl mx-auto px-4 h-14 flex items-center gap-8">
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
          <span style={{ color: "#38BDF8" }} className="group-hover:drop-shadow-[0_0_8px_rgba(56,189,248,0.8)] transition-all">
            <ShieldIcon />
          </span>
          <span
            className="font-display font-800 tracking-[0.12em] text-sm uppercase"
            style={{ color: "#EFF6FF", fontFamily: "'Exo 2', sans-serif", fontWeight: 800 }}
          >
            AEGIS
          </span>
          <span
            className="text-[10px] tracking-widest uppercase hidden sm:block"
            style={{ color: "#38BDF8", opacity: 0.6 }}
          >
            Protocol
          </span>
        </Link>

        {/* Nav links */}
        <nav className="flex items-center gap-0.5">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="relative px-3.5 py-1.5 text-xs font-semibold tracking-wider uppercase transition-colors"
              style={{
                fontFamily: "'Exo 2', sans-serif",
                color: path === l.href ? "#38BDF8" : "#64748B",
              }}
            >
              {l.label}
              {path === l.href && (
                <span
                  className="absolute bottom-0 left-1/2 -translate-x-1/2 w-4 h-px"
                  style={{ background: "#38BDF8", boxShadow: "0 0 8px #38BDF8" }}
                />
              )}
            </Link>
          ))}
        </nav>

        {/* Spacer */}
        <div className="flex-1" />

        {/* Right: live indicator + explorer */}
        <div className="flex items-center gap-4">
          {status?.block && (
            <span
              className="hidden md:flex items-center gap-1.5 text-[11px]"
              style={{ fontFamily: "'JetBrains Mono', monospace", color: "#64748B" }}
            >
              <span className="inline-block w-1.5 h-1.5 rounded-full animate-[pulse-dot_2.2s_ease-in-out_infinite]"
                style={{ background: "#4ADE80", boxShadow: "0 0 6px #4ADE80" }} />
              #{Number(status.block).toLocaleString()}
            </span>
          )}
          <a
            href={`https://testnet.kitescan.ai/address/${process.env.NEXT_PUBLIC_AEGIS_POOL_ADDRESS || ""}`}
            target="_blank"
            rel="noreferrer"
            className="hidden sm:flex items-center gap-1 text-[11px] transition-colors"
            style={{ color: "#1E3A5F", fontFamily: "'Exo 2', sans-serif" }}
          >
            <span className="hover:text-accent transition-colors" style={{ color: "#334155" }}>
              Kite Testnet
            </span>
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M2 8L8 2M8 2H4M8 2V6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
            </svg>
          </a>
        </div>
      </div>
    </header>
  );
}

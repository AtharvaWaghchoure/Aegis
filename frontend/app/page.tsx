"use client";
import useSWR from "swr";
import { getStatus } from "../lib/api";

function fmt(wei: string | number | undefined, decimals = 4) {
  if (wei === undefined || wei === null) return "—";
  return (Number(wei) / 1e18).toFixed(decimals);
}

function fmtNum(n: number | string | undefined) {
  if (n === undefined || n === null) return "—";
  return Number(n).toLocaleString();
}

const STEPS = [
  {
    n: "01",
    title: "Stake & Register",
    body: "Seller agents lock ≥ 10 PYUSD and pin a Kite Passport address. Reputation starts at 80/100.",
    color: "#38BDF8",
  },
  {
    n: "02",
    title: "Premium on Payment",
    body: "Each x402 payment carries a 50–300 bps Aegis premium routed to the pool. Rate scales inversely with reputation.",
    color: "#4ADE80",
  },
  {
    n: "03",
    title: "Oracle Verifies",
    body: "Deterministic checks + LLM-as-judge evaluate delivery against the seller's on-chain constraint hash.",
    color: "#FB923C",
  },
  {
    n: "04",
    title: "Slash or Clear",
    body: "Failure: seller is slashed, buyer auto-refunded in seconds. Success: reputation rises, future premiums drop.",
    color: "#F87171",
  },
];

export default function PoolPage() {
  const { data, isLoading, error } = useSWR("status", getStatus, { refreshInterval: 5000 });

  return (
    <div className="space-y-10">
      {/* Hero */}
      <div className="animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_both]">
        <p className="section-label mb-3">Kite AI Testnet · Live</p>
        <h1
          className="text-4xl sm:text-5xl font-black tracking-tight leading-none mb-4"
          style={{ fontFamily: "'Exo 2', sans-serif", color: "#EFF6FF" }}
        >
          Agent Insurance<br />
          <span style={{ color: "#38BDF8" }}>Protocol</span>
        </h1>
        <p className="text-sm max-w-xl" style={{ color: "#64748B" }}>
          The first slashable-stake insurance primitive for AI agents. Every x402 payment carries a
          programmable refund guarantee — settled on-chain in seconds, no humans required.
        </p>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: "Pool Balance",
            value: data ? `${fmt(data.pool?.balance, 2)} PYUSD` : null,
            color: "#38BDF8",
            delay: "0.08s",
          },
          {
            label: "Premiums Collected",
            value: data ? `${fmt(data.pool?.totalPremiumCollected, 4)} PYUSD` : null,
            color: "#4ADE80",
            delay: "0.14s",
          },
          {
            label: "Claims Paid",
            value: data ? `${fmt(data.pool?.totalClaimsPaid, 2)} PYUSD` : null,
            color: "#F87171",
            delay: "0.20s",
          },
          {
            label: "Insured Sellers",
            value: data ? fmtNum(data.registry?.sellerCount) : null,
            color: "#FB923C",
            delay: "0.26s",
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="card card-top-line animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_both]"
            style={{ animationDelay: stat.delay }}
          >
            {isLoading && !data ? (
              <>
                <div className="skeleton h-8 w-28 mb-2" />
                <div className="skeleton h-3 w-20" />
              </>
            ) : error ? (
              <span className="text-xs" style={{ color: "#334155" }}>Offline</span>
            ) : (
              <>
                <div
                  className="stat-number"
                  style={{ color: stat.color, textShadow: `0 0 24px ${stat.color}55` }}
                >
                  {stat.value}
                </div>
                <div className="stat-label">{stat.label}</div>
              </>
            )}
          </div>
        ))}
      </div>

      {/* Protocol info row */}
      {data && (
        <div
          className="card card-top-line grid sm:grid-cols-3 gap-6 animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_0.32s_both]"
        >
          <Row
            label="Claims settled"
            value={
              <span className="font-mono font-bold" style={{ color: "#EFF6FF" }}>
                {fmtNum(data.pool?.totalClaimsCount)}
              </span>
            }
          />
          <Row
            label="Current block"
            value={
              <span className="font-mono text-xs" style={{ color: "#64748B" }}>
                #{fmtNum(data.block)}
              </span>
            }
          />
          <Row
            label="AegisPool"
            value={
              <a
                href={`https://testnet.kitescan.ai/address/${process.env.NEXT_PUBLIC_AEGIS_POOL_ADDRESS}`}
                target="_blank"
                rel="noreferrer"
                className="addr hover:underline text-xs"
              >
                {(process.env.NEXT_PUBLIC_AEGIS_POOL_ADDRESS ?? "").slice(0, 10)}…
                {(process.env.NEXT_PUBLIC_AEGIS_POOL_ADDRESS ?? "").slice(-6)}
              </a>
            }
          />
        </div>
      )}

      {/* How it works */}
      <div className="animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_0.38s_both]">
        <p className="section-label mb-5">How It Works</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {STEPS.map((s) => (
            <div
              key={s.n}
              className="card relative"
              style={{ borderColor: `${s.color}20` }}
            >
              <div
                className="absolute top-0 left-0 right-0 h-px"
                style={{ background: `linear-gradient(90deg, transparent, ${s.color}, transparent)`, opacity: 0.5 }}
              />
              <div
                className="text-3xl font-black leading-none mb-3"
                style={{ fontFamily: "'Exo 2', sans-serif", color: `${s.color}30` }}
              >
                {s.n}
              </div>
              <div
                className="text-sm font-bold mb-1.5"
                style={{ fontFamily: "'Exo 2', sans-serif", color: s.color }}
              >
                {s.title}
              </div>
              <p className="text-xs leading-relaxed" style={{ color: "#64748B" }}>
                {s.body}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Contract links */}
      <div
        className="card animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_0.44s_both]"
        style={{ borderColor: "rgba(56,189,248,0.08)" }}
      >
        <p className="section-label mb-4">Deployed Contracts · Kite Testnet 2368</p>
        <div className="space-y-2.5">
          {[
            { label: "StakeRegistry",  addr: process.env.NEXT_PUBLIC_STAKE_REGISTRY_ADDRESS },
            { label: "AegisPool",      addr: process.env.NEXT_PUBLIC_AEGIS_POOL_ADDRESS },
            { label: "ClaimResolver",  addr: process.env.NEXT_PUBLIC_CLAIM_RESOLVER_ADDRESS },
          ].map(({ label, addr }) => (
            <div key={label} className="flex items-center justify-between gap-4">
              <span className="text-xs" style={{ color: "#64748B", fontFamily: "'Exo 2', sans-serif" }}>
                {label}
              </span>
              <a
                href={`https://testnet.kitescan.ai/address/${addr}`}
                target="_blank"
                rel="noreferrer"
                className="addr hover:text-white transition-colors"
              >
                {addr}
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="section-label">{label}</span>
      <span>{value}</span>
    </div>
  );
}

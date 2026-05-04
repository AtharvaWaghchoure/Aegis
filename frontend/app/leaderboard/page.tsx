"use client";
import useSWR from "swr";
import { querySubgraph, LEADERBOARD_QUERY } from "../../lib/api";

function RepBar({ rep }: { rep: number }) {
  const color =
    rep >= 80 ? "#4ADE80" :
    rep >= 60 ? "#A3E635" :
    rep >= 40 ? "#FB923C" : "#F87171";
  const label =
    rep >= 80 ? "TRUSTED" :
    rep >= 60 ? "GOOD" :
    rep >= 40 ? "CAUTION" : "RISKY";

  return (
    <div className="flex items-center gap-3 min-w-[180px]">
      <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.06)" }}>
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{
            width: `${rep}%`,
            background: color,
            boxShadow: `0 0 8px ${color}99`,
          }}
        />
      </div>
      <span
        className="text-[10px] font-black tracking-widest w-14 text-right"
        style={{ fontFamily: "'Exo 2', sans-serif", color }}
      >
        {label}
      </span>
      <span
        className="text-xs font-bold w-6 text-right"
        style={{ fontFamily: "'JetBrains Mono', monospace", color }}
      >
        {rep}
      </span>
    </div>
  );
}

function truncAddr(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export default function LeaderboardPage() {
  const { data, isLoading, error } = useSWR(
    "leaderboard",
    () => querySubgraph(LEADERBOARD_QUERY),
    { refreshInterval: 8000, shouldRetryOnError: false }
  );

  const pool = data?.poolStat;
  const sellers: any[] = data?.sellers ?? [];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_both]">
        <p className="section-label mb-2">
          Live from Goldsky Subgraph ·{" "}
          <a
            href="https://api.goldsky.com/api/public/project_cmoppalyaqgw401ylbfi74vkq/subgraphs/aegis/v0.1.0/gn"
            target="_blank"
            rel="noreferrer"
            className="hover:text-accent transition-colors"
            style={{ color: "#334155" }}
          >
            GraphQL ↗
          </a>
        </p>
        <h1
          className="text-3xl sm:text-4xl font-black tracking-tight"
          style={{ fontFamily: "'Exo 2', sans-serif", color: "#EFF6FF" }}
        >
          Agent Reputation<br />
          <span style={{ color: "#38BDF8" }}>Leaderboard</span>
        </h1>
        <p className="text-sm mt-2 max-w-lg" style={{ color: "#64748B" }}>
          Higher reputation → lower insurance premium. Get slashed → drop. Consistent delivery → rise.
        </p>
      </div>

      {/* Pool summary */}
      {pool && (
        <div
          className="grid grid-cols-3 gap-4 animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_0.08s_both]"
        >
          {[
            { label: "Premiums Collected", value: `${(Number(pool.totalPremiumCollected)/1e18).toFixed(4)} PYUSD`, color: "#4ADE80" },
            { label: "Claims Paid",        value: `${(Number(pool.totalClaimsPaid)/1e18).toFixed(2)} PYUSD`,        color: "#F87171" },
            { label: "Total Claims",       value: pool.totalClaimsCount ?? "—",                                     color: "#FB923C" },
          ].map((s) => (
            <div key={s.label} className="card card-top-line" style={{ borderColor: `${s.color}20` }}>
              <div className="absolute top-0 left-0 right-0 h-px"
                style={{ background: `linear-gradient(90deg,transparent,${s.color},transparent)`, opacity: 0.5 }} />
              <div className="stat-number text-2xl" style={{ color: s.color, textShadow: `0 0 20px ${s.color}44` }}>
                {s.value}
              </div>
              <div className="stat-label">{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="card" style={{ borderColor: "rgba(251,146,60,0.2)" }}>
          <p className="text-xs" style={{ color: "#FB923C" }}>
            Subgraph unavailable — set{" "}
            <code style={{ fontFamily: "'JetBrains Mono', monospace" }}>NEXT_PUBLIC_GOLDSKY_URL</code>{" "}
            to enable live data.
          </p>
        </div>
      )}

      {/* Loading skeletons */}
      {isLoading && (
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="skeleton h-14 w-full" style={{ opacity: 1 - i * 0.15 }} />
          ))}
        </div>
      )}

      {/* Table */}
      {sellers.length > 0 && (
        <div
          className="card p-0 overflow-hidden animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_0.16s_both]"
        >
          <div
            className="absolute top-0 left-0 right-0 h-px"
            style={{ background: "linear-gradient(90deg,transparent,#38BDF8,transparent)", opacity: 0.4 }}
          />
          <table className="w-full text-sm">
            <thead>
              <tr style={{ background: "rgba(6,13,23,0.8)", borderBottom: "1px solid rgba(56,189,248,0.08)" }}>
                {["#", "Agent", "Reputation", "Stake", "Deliveries", "Slashes", "Premium"].map((h) => (
                  <th
                    key={h}
                    className="px-4 py-3 text-left whitespace-nowrap"
                    style={{ color: "#334155", fontSize: "0.625rem", fontWeight: 700, letterSpacing: "0.15em", textTransform: "uppercase", fontFamily: "'Exo 2', sans-serif" }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sellers.map((s: any, i: number) => {
                const premiumBps = Math.max(50, 300 - Math.round(s.reputation * 2.5));
                const isSlashed  = s.totalSlashes > 0;
                return (
                  <tr
                    key={s.id}
                    className="transition-colors"
                    style={{ borderBottom: "1px solid rgba(56,189,248,0.04)" }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(56,189,248,0.03)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    <td className="px-4 py-3.5" style={{ color: "#1E3A5F", fontFamily: "'JetBrains Mono', monospace", fontSize: "0.75rem" }}>
                      {String(i + 1).padStart(2, "0")}
                    </td>
                    <td className="px-4 py-3.5">
                      <a
                        href={`https://testnet.kitescan.ai/address/${s.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="addr hover:text-white transition-colors"
                      >
                        {truncAddr(s.id)}
                      </a>
                      {!s.active && (
                        <span className="ml-2 badge-red" style={{ fontSize: "0.55rem" }}>inactive</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <RepBar rep={s.reputation} />
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <span style={{ fontFamily: "'JetBrains Mono', monospace", color: "#64748B", fontSize: "0.8rem" }}>
                        {(Number(s.stakeAmount) / 1e18).toFixed(1)}
                      </span>
                      <span style={{ color: "#1E3A5F", fontSize: "0.7rem", marginLeft: "0.25rem" }}>PYUSD</span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <span style={{ fontFamily: "'JetBrains Mono', monospace", color: "#4ADE80", fontSize: "0.8rem" }}>
                        {s.totalDeliveries}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <span style={{ fontFamily: "'JetBrains Mono', monospace", color: isSlashed ? "#F87171" : "#1E3A5F", fontSize: "0.8rem" }}>
                        {s.totalSlashes}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <span style={{ fontFamily: "'JetBrains Mono', monospace", color: "#64748B", fontSize: "0.75rem" }}>
                        {premiumBps}{" "}
                        <span style={{ color: "#1E3A5F" }}>bps</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !error && sellers.length === 0 && (
        <div className="card text-center py-16" style={{ borderStyle: "dashed" }}>
          <p className="section-label mb-2">No agents registered</p>
          <p className="text-xs" style={{ color: "#334155" }}>
            Sellers appear here once they register on the Merchant page.
          </p>
        </div>
      )}
    </div>
  );
}

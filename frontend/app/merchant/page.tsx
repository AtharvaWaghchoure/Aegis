"use client";
import { useState } from "react";
import axios from "axios";

const FACILITATOR = process.env.NEXT_PUBLIC_FACILITATOR_URL || "http://localhost:3001";

export default function MerchantPage() {
  const [passport,    setPassport]    = useState("");
  const [stakeAmount, setStakeAmount] = useState("10");
  const [loading,     setLoading]     = useState(false);
  const [result,      setResult]      = useState<any>(null);
  const [err,         setErr]         = useState("");

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErr("");
    setResult(null);
    try {
      const res = await axios.post(`${FACILITATOR}/merchant/register`, {
        passportAddress: passport,
        stakeAmount:     (Number(stakeAmount) * 1e18).toString(),
      });
      setResult(res.data);
    } catch (e: any) {
      setErr(e.response?.data?.error || e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8 max-w-2xl">
      {/* Header */}
      <div className="animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_both]">
        <p className="section-label mb-2">Merchant Onboarding</p>
        <h1 className="text-3xl font-black tracking-tight"
          style={{ fontFamily: "'Exo 2', sans-serif", color: "#EFF6FF" }}>
          Register as an<br />
          <span style={{ color: "#4ADE80" }}>Insured Seller</span>
        </h1>
        <p className="text-sm mt-2" style={{ color: "#64748B" }}>
          Stake PYUSD to join. Your reputation determines the premium your buyers pay.
          Consistent delivery = lower premiums = more business.
        </p>
      </div>

      {/* Requirements */}
      <div
        className="grid grid-cols-3 gap-3 animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_0.08s_both]"
      >
        {[
          { n: "10+", label: "Min PYUSD stake", color: "#38BDF8" },
          { n: "80",  label: "Starting reputation", color: "#4ADE80" },
          { n: "50–300", label: "Bps premium range", color: "#FB923C" },
        ].map((s) => (
          <div key={s.label} className="card text-center py-5" style={{ borderColor: `${s.color}20` }}>
            <div className="absolute top-0 left-0 right-0 h-px"
              style={{ background: `linear-gradient(90deg,transparent,${s.color},transparent)`, opacity: 0.5 }} />
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "1.5rem", fontWeight: 700, color: s.color }}>
              {s.n}
            </div>
            <div className="stat-label">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Registration form */}
      <div className="card card-top-line animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_0.16s_both] space-y-5">
        <p className="section-label">Registration</p>

        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label className="block text-xs mb-1.5" style={{ color: "#64748B", fontFamily: "'Exo 2', sans-serif", letterSpacing: "0.08em", textTransform: "uppercase" }}>
              Kite Passport Address
            </label>
            <input
              className="input"
              placeholder="0x… your Kite Passport root address"
              value={passport}
              onChange={(e) => setPassport(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-xs mb-1.5" style={{ color: "#64748B", fontFamily: "'Exo 2', sans-serif", letterSpacing: "0.08em", textTransform: "uppercase" }}>
              Stake Amount (PYUSD)
            </label>
            <input
              className="input"
              type="number" min="10" step="0.1"
              value={stakeAmount}
              onChange={(e) => setStakeAmount(e.target.value)}
              required
            />
            <p className="text-xs mt-1.5" style={{ color: "#334155" }}>
              Minimum 10 PYUSD. Slashable on repeated failures.
            </p>
          </div>

          <button type="submit" className="btn-primary w-full" disabled={loading}>
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                Registering on-chain…
              </span>
            ) : "Register as Insured Seller"}
          </button>
        </form>

        {err && (
          <div className="rounded-lg p-3 text-xs"
            style={{ background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.25)", color: "#F87171" }}>
            {err}
          </div>
        )}

        {result && (
          <div className="rounded-lg p-4 space-y-1 text-sm"
            style={{ background: "rgba(74,222,128,0.06)", border: "1px solid rgba(74,222,128,0.25)" }}>
            <p className="font-black" style={{ fontFamily: "'Exo 2', sans-serif", color: "#4ADE80", fontSize: "0.9rem" }}>
              REGISTERED SUCCESSFULLY
            </p>
            <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "0.75rem", color: "#64748B" }}>
              Tx:{" "}
              <a href={`https://testnet.kitescan.ai/tx/${result.txHash}`} target="_blank" rel="noreferrer"
                className="addr hover:text-white">{result.txHash?.slice(0, 22)}…</a>
            </p>
            <p style={{ color: "#64748B", fontSize: "0.75rem" }}>
              Reputation: <span style={{ color: "#4ADE80", fontFamily: "'JetBrains Mono', monospace" }}>{result.reputation}/100</span>
              &emsp;Premium: <span style={{ color: "#FB923C", fontFamily: "'JetBrains Mono', monospace" }}>{result.premiumBps} bps</span>
            </p>
          </div>
        )}
      </div>

      {/* ksearch snippet */}
      <div
        className="card animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_0.24s_both] space-y-3"
        style={{ borderColor: "rgba(56,189,248,0.08)" }}
      >
        <p className="section-label">After Registration · Publish via ksearch</p>
        <pre
          className="rounded-lg p-4 text-xs overflow-x-auto leading-relaxed"
          style={{ background: "var(--bg-surface)", border: "1px solid rgba(56,189,248,0.10)", fontFamily: "'JetBrains Mono', monospace", color: "#64748B" }}
        >{`ksearch services register \\
  --name "My Agent Service" \\
  --url  "https://my-service.com/api" \\
  --payment-approach x402_http \\
  --asset PYUSD \\
  --tags insurance:aegis`}
        </pre>
        <p className="text-xs" style={{ color: "#334155" }}>
          Buyers can discover Aegis-insured sellers with:{" "}
          <code style={{ fontFamily: "'JetBrains Mono', monospace", color: "#38BDF8", fontSize: "0.75rem" }}>
            ksearch services list --tags insurance:aegis
          </code>
        </p>
      </div>
    </div>
  );
}

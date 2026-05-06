"use client";
import { useState } from "react";
import useSWR from "swr";
import axios from "axios";
import { getQuote } from "../../lib/api";

const ORACLE = process.env.NEXT_PUBLIC_ORACLE_URL || "http://localhost:3002";

export default function BuyerPage() {
  const [sellerAddr, setSellerAddr] = useState("");
  const [amount,     setAmount]     = useState("1");
  const [fetchSeller, setFetchSeller] = useState<string | null>(null);

  const amountWei = (Number(amount) * 1e18).toString();
  const { data: quote, isLoading: quoteLoading } = useSWR(
    fetchSeller ? ["quote", fetchSeller, amountWei] : null,
    () => getQuote(fetchSeller!, amountWei),
    { shouldRetryOnError: false }
  );

  const [claimHash,   setClaimHash]   = useState("");
  const [claimSeller, setClaimSeller] = useState("");
  const [claimBuyer,  setClaimBuyer]  = useState("");
  const [claimSLA,    setClaimSLA]    = useState("Provide current weather conditions including temperature, humidity, and a short briefing for San Francisco");
  const [claimOutput, setClaimOutput] = useState("");
  const [loading,     setLoading]     = useState(false);
  const [result,      setResult]      = useState<any>(null);
  const [err,         setErr]         = useState("");

  async function handleFileClaim(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErr("");
    setResult(null);
    try {
      const res = await axios.post(`${ORACLE}/verify`, {
        paymentHash:     claimHash,
        seller:          claimSeller,
        buyer:           claimBuyer,
        constraint:      claimSLA,
        deliveredOutput: claimOutput,
        submitOnChain:   true,
      }, { timeout: 60_000 });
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
        <p className="section-label mb-2">Buyer Interface</p>
        <h1 className="text-3xl font-black tracking-tight"
          style={{ fontFamily: "'Exo 2', sans-serif", color: "#EFF6FF" }}>
          Insurance Quotes<br />
          <span style={{ color: "#38BDF8" }}>& Claims</span>
        </h1>
        <p className="text-sm mt-2" style={{ color: "#64748B" }}>
          Check premiums before purchasing. File a claim if the seller's output fails the constraint.
        </p>
      </div>

      {/* Quote widget */}
      <div className="card card-top-line animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_0.08s_both] space-y-4">
        <p className="section-label">Insurance Quote</p>
        <div className="flex gap-2">
          <input
            className="input flex-1"
            placeholder="Seller address 0x…"
            value={sellerAddr}
            onChange={(e) => setSellerAddr(e.target.value)}
          />
          <input
            className="input w-24"
            type="number" min="0.01" step="0.01" placeholder="PYUSD"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <button
            className="btn-primary"
            onClick={() => setFetchSeller(sellerAddr)}
            disabled={!sellerAddr || quoteLoading}
          >
            {quoteLoading ? "…" : "Quote"}
          </button>
        </div>

        {quote && (
          <div className="space-y-2 pt-2" style={{ borderTop: "1px solid rgba(56,189,248,0.08)" }}>
            <QuoteRow label="Registered">
              {quote.isRegistered
                ? <span className="badge-green">Yes</span>
                : <span className="badge-red">No</span>}
            </QuoteRow>
            <QuoteRow label="Reputation">
              <span style={{ fontFamily: "'JetBrains Mono', monospace", color: "#EFF6FF" }}>
                {quote.reputation}
                <span style={{ color: "#334155" }}>/100</span>
              </span>
            </QuoteRow>
            <QuoteRow label="Premium rate">
              <span style={{ fontFamily: "'JetBrains Mono', monospace", color: "#FB923C" }}>
                {quote.premiumBps} bps
              </span>
            </QuoteRow>
            <div style={{ borderTop: "1px solid rgba(56,189,248,0.08)", paddingTop: "0.5rem" }}>
              <QuoteRow label="You pay">
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: "#38BDF8" }}>
                  {quote.premiumFormatted}
                </span>
              </QuoteRow>
              <QuoteRow label="Coverage">
                <span style={{ color: "#4ADE80", fontSize: "0.8rem" }}>
                  Full refund · {amount} PYUSD
                </span>
              </QuoteRow>
            </div>
          </div>
        )}
      </div>

      {/* File a claim */}
      <div className="card animate-[fade-up_0.45s_cubic-bezier(0.22,1,0.36,1)_0.16s_both] space-y-4"
        style={{ borderColor: "rgba(248,113,113,0.15)" }}>
        <div className="absolute top-0 left-0 right-0 h-px"
          style={{ background: "linear-gradient(90deg,transparent,#F87171,transparent)", opacity: 0.4 }} />

        <p className="section-label">File a Claim</p>
        <p className="text-xs" style={{ color: "#64748B" }}>
          Submit the seller's output. The oracle scores delivery against the constraint. On failure:
          seller is slashed, pool auto-refunds you.
        </p>

        <form onSubmit={handleFileClaim} className="space-y-3">
          <input className="input" placeholder="Payment hash (0x…)" value={claimHash}
            onChange={(e) => setClaimHash(e.target.value)} required />
          <div className="grid grid-cols-2 gap-3">
            <input className="input" placeholder="Seller address (0x…)" value={claimSeller}
              onChange={(e) => setClaimSeller(e.target.value)} required />
            <input className="input" placeholder="Your address (0x…)" value={claimBuyer}
              onChange={(e) => setClaimBuyer(e.target.value)} required />
          </div>
          <input className="input" placeholder="SLA constraint" value={claimSLA}
            onChange={(e) => setClaimSLA(e.target.value)} required />
          <textarea className="input h-28" placeholder="Paste the seller's output here…"
            value={claimOutput} onChange={(e) => setClaimOutput(e.target.value)} required />

          <button type="submit" className="btn-primary w-full" disabled={loading}
            style={{ background: loading ? undefined : "#F87171", color: "#0A0000" }}>
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                Oracle verifying…
              </span>
            ) : "Submit to Oracle"}
          </button>
        </form>

        {err && (
          <div className="rounded-lg p-3 text-xs"
            style={{ background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.25)", color: "#F87171" }}>
            {err}
          </div>
        )}

        {result && (
          <div
            className="rounded-lg p-4 space-y-2 text-sm"
            style={{
              background: result.success ? "rgba(74,222,128,0.06)" : "rgba(248,113,113,0.06)",
              border: `1px solid ${result.success ? "rgba(74,222,128,0.25)" : "rgba(248,113,113,0.25)"}`,
            }}
          >
            <p className="font-black text-base" style={{ fontFamily: "'Exo 2', sans-serif", color: result.success ? "#4ADE80" : "#F87171" }}>
              {result.success ? "DELIVERY VERIFIED — No claim needed" : "CLAIM APPROVED — Seller slashed"}
            </p>
            <div className="space-y-1 text-xs" style={{ color: "#64748B" }}>
              <p>
                Oracle score: <span style={{ fontFamily: "'JetBrains Mono', monospace", color: "#EFF6FF" }}>{result.score}/100</span>
              </p>
              <p>Judge: {result.details?.llmJudgeReason}</p>
              {result.txHash && (
                <p>
                  On-chain:{" "}
                  <a
                    href={`https://testnet.kitescan.ai/tx/${result.txHash}`}
                    target="_blank" rel="noreferrer"
                    className="addr hover:text-white"
                  >
                    {result.txHash.slice(0, 18)}…
                  </a>
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function QuoteRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span style={{ color: "#64748B", fontFamily: "'Exo 2', sans-serif", fontSize: "0.75rem" }}>{label}</span>
      <span>{children}</span>
    </div>
  );
}

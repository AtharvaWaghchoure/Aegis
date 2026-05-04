import axios from "axios";

const facilitator = axios.create({
  baseURL: process.env.NEXT_PUBLIC_FACILITATOR_URL || "http://localhost:3001",
  timeout: 15_000,
});

export async function getStatus() {
  const res = await facilitator.get("/status");
  return res.data;
}

export async function getQuote(seller: string, amount: string) {
  const res = await facilitator.get("/quote", { params: { seller, amount } });
  return res.data;
}

export async function insurePayment(params: {
  paymentHash: string;
  seller: string;
  buyer: string;
  amount: string;
  slaDescription?: string;
}) {
  const res = await facilitator.post("/insure", params);
  return res.data;
}

const GOLDSKY_URL = process.env.NEXT_PUBLIC_GOLDSKY_URL || "";

export async function querySubgraph(query: string, variables?: Record<string, unknown>) {
  if (!GOLDSKY_URL) {
    throw new Error("NEXT_PUBLIC_GOLDSKY_URL not configured");
  }
  const res = await axios.post(GOLDSKY_URL, { query, variables });
  return res.data.data;
}

export const LEADERBOARD_QUERY = `
  query Leaderboard {
    sellers(orderBy: reputation, orderDirection: desc, first: 50) {
      id
      reputation
      stakeAmount
      totalDeliveries
      totalSlashes
      active
    }
    poolStat(id: "global") {
      totalPremiumCollected
      totalClaimsPaid
      totalClaimsCount
      poolBalance
    }
  }
`;

export const RECENT_PAYMENTS_QUERY = `
  query RecentPayments {
    paymentRecords(orderBy: timestamp, orderDirection: desc, first: 20) {
      id
      seller { id reputation }
      buyer
      amount
      premium
      status
      oracleSuccess
      timestamp
    }
  }
`;

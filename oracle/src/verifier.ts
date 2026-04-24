import Groq from "groq-sdk";
import * as crypto from "crypto";

export interface VerificationRequest {
  paymentHash:    string;
  seller:         string;
  buyer:          string;
  constraint:     string;   // human-readable SLA (e.g. "500-word weather briefing, 95% accuracy")
  deliveredOutput: string;  // the actual content the seller returned
  expectedSchema?: object;  // optional JSON schema to validate against
}

export interface VerificationResult {
  paymentHash: string;
  success:     boolean;
  score:       number;   // 0–100
  evidence:    string;   // summary posted on-chain
  details:     {
    schemaValid:      boolean;
    llmJudgeVerdict:  boolean;
    llmJudgeReason:   string;
    deterministicPass: boolean;
  };
}

/// Deterministic checks: schema validation, non-empty output, hash match if provided.
function deterministicCheck(
  output: string,
  expectedSchema?: object,
  expectedHash?: string
): { pass: boolean; reason: string } {
  if (!output || output.trim().length === 0) {
    return { pass: false, reason: "Empty output" };
  }

  if (expectedHash) {
    const actualHash = crypto.createHash("sha256").update(output).digest("hex");
    if (actualHash !== expectedHash) {
      return { pass: false, reason: `Hash mismatch: expected ${expectedHash}, got ${actualHash}` };
    }
  }

  if (expectedSchema) {
    try {
      JSON.parse(output); // at minimum must be parseable JSON
    } catch {
      return { pass: false, reason: "Output is not valid JSON (schema check failed)" };
    }
  }

  return { pass: true, reason: "Deterministic checks passed" };
}

/// LLM-as-judge: uses Claude to evaluate whether the delivery satisfies the SLA.
async function llmJudge(
  constraint: string,
  deliveredOutput: string
): Promise<{ verdict: boolean; reason: string; score: number }> {
  const prompt = `You are a strict quality arbiter for an AI agent insurance protocol.

A seller agent promised to deliver the following:
<constraint>${constraint}</constraint>

The seller returned this output:
<output>${deliveredOutput.slice(0, 4000)}</output>

Evaluate whether the output satisfies the constraint. Be strict but fair.

Respond with a JSON object only (no other text):
{
  "verdict": true | false,
  "score": <integer 0-100 representing quality>,
  "reason": "<one concise sentence explaining the verdict>"
}`;

  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  const response = await groq.chat.completions.create({
    model: "llama-3.1-8b-instant",
    max_tokens: 256,
    messages: [{ role: "user", content: prompt }],
  });

  const text = response.choices[0]?.message?.content ?? "";

  try {
    // Strip markdown code fences if present
    const cleaned = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    const parsed  = JSON.parse(cleaned);
    return {
      verdict: Boolean(parsed.verdict),
      score:   Number(parsed.score) || 0,
      reason:  String(parsed.reason) || "No reason provided",
    };
  } catch {
    // If JSON parse fails, treat as failure
    return { verdict: false, score: 0, reason: "Oracle could not parse LLM response" };
  }
}

/// Full verification pipeline: deterministic checks + LLM-as-judge.
/// Returns a VerificationResult ready to be submitted as an on-chain attestation.
export async function verify(req: VerificationRequest): Promise<VerificationResult> {
  const det = deterministicCheck(req.deliveredOutput, req.expectedSchema);

  // Run LLM judge (only if deterministic check didn't hard-fail with empty output)
  const llm = req.deliveredOutput.trim().length > 0
    ? await llmJudge(req.constraint, req.deliveredOutput)
    : { verdict: false, score: 0, reason: "Empty output — skipped LLM judge" };

  // Both checks must pass for success
  const success = det.pass && llm.verdict;
  const score   = success ? llm.score : Math.min(llm.score, 40);

  const evidence = JSON.stringify({
    deterministicPass: det.pass,
    deterministicReason: det.reason,
    llmVerdict: llm.verdict,
    llmScore: llm.score,
    llmReason: llm.reason,
    timestamp: new Date().toISOString(),
  });

  return {
    paymentHash: req.paymentHash,
    success,
    score,
    evidence,
    details: {
      schemaValid:       det.pass,
      llmJudgeVerdict:   llm.verdict,
      llmJudgeReason:    llm.reason,
      deterministicPass: det.pass,
    },
  };
}

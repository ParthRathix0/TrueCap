import type { CaptureKind, SnifferResult, SnifferScores, TrustTier } from "@truecap/core";
import type { Config } from "../config.js";
import { extractSignals, type Signals } from "../services/signals.js";

export interface SnifferProvider {
  analyze(data: Uint8Array, kind: CaptureKind): Promise<SnifferResult>;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Map extracted signals to the four tamper scores. Thresholds are documented inline. */
function scoreFromSignals(s: Signals, kind: CaptureKind): SnifferScores {
  const ela = Number(s.elaMeanResidual ?? 0);
  const entropy = Number(s.entropy ?? 0);
  if (kind !== "image") {
    // Phase 1 has no audio/video model; stay conservative.
    return { diffusion: 0, voiceClone: 0, screenRecapture: 0, textEdit: 0 };
  }
  // High ELA residual ⇒ recompression / photo-of-screen. ela≲2 clean, ela≳10 strong.
  const screenRecapture = clamp01((ela - 2) / 8);
  // Localized edits also inflate ELA; treat as a weaker text-edit signal.
  const textEdit = clamp01((ela - 3) / 10);
  // Near-maximal uniform entropy is mildly diffusion-like; keep the weight low.
  const diffusion = round(clamp01((entropy - 7.5) / 0.5) * 0.4);
  return { diffusion, voiceClone: 0, screenRecapture: round(screenRecapture), textEdit: round(textEdit) };
}

function verdictFromScores(scores: SnifferScores): SnifferResult["verdict"] {
  const max = Math.max(scores.diffusion, scores.voiceClone, scores.screenRecapture, scores.textEdit);
  if (max >= 0.75) return "fake";
  if (max >= 0.45) return "suspicious";
  return "clean";
}

/** Offline, deterministic sniffer — the default and the universal fallback. */
export class LocalHeuristicSniffer implements SnifferProvider {
  async analyze(data: Uint8Array, kind: CaptureKind): Promise<SnifferResult> {
    const signals = await extractSignals(data, kind);
    const scores = scoreFromSignals(signals, kind);
    return {
      verdict: verdictFromScores(scores),
      scores,
      signals,
      modelId: "truecap-heuristic-v1",
      provider: "local",
      teeVerified: false,
    };
  }
}

const SYSTEM_PROMPT =
  "You are a media-forensics classifier. You receive numeric signals extracted from a captured file. " +
  'Respond ONLY with strict JSON of the form {"verdict":"clean|suspicious|fake","scores":' +
  '{"diffusion":0..1,"voiceClone":0..1,"screenRecapture":0..1,"textEdit":0..1},"reason":"short"}. No prose.';

function buildPrompt(signals: Signals, kind: CaptureKind): string {
  return `kind=${kind}\nsignals=${JSON.stringify(signals)}\nClassify tampering likelihood.`;
}

/** Extract the first JSON object from a model response and coerce a verdict. */
function parseVerdict(content: string): { verdict?: SnifferResult["verdict"]; scores?: SnifferScores; reason?: string } {
  const match = content.match(/\{[\s\S]*\}/);
  if (!match) return {};
  try {
    const obj = JSON.parse(match[0]) as Record<string, unknown>;
    const verdictRaw = String(obj.verdict ?? "");
    const verdict = (["clean", "suspicious", "fake"].includes(verdictRaw) ? verdictRaw : undefined) as
      | SnifferResult["verdict"]
      | undefined;
    const sc = (obj.scores ?? {}) as Record<string, unknown>;
    const scores: SnifferScores | undefined =
      obj.scores != null
        ? {
            diffusion: clamp01(Number(sc.diffusion ?? 0)),
            voiceClone: clamp01(Number(sc.voiceClone ?? 0)),
            screenRecapture: clamp01(Number(sc.screenRecapture ?? 0)),
            textEdit: clamp01(Number(sc.textEdit ?? 0)),
          }
        : undefined;
    return { verdict, scores, reason: typeof obj.reason === "string" ? obj.reason : undefined };
  } catch {
    return {};
  }
}

/**
 * 0G Compute sniffer (Router path). Sends the locally-extracted signals to an
 * OpenAI-compatible 0G Compute endpoint and parses a JSON verdict. The `openai`
 * SDK is lazy-imported. Any failure falls back to the local verdict, so
 * notarization is never blocked.
 *
 * Note: TEE signature verification against `TEE_SIGNER_ADDRESS` is the Direct-SDK
 * (Path B) enhancement; the Router path here reports `teeVerified=false`.
 */
export class OgComputeSniffer implements SnifferProvider {
  constructor(
    private readonly cfg: Config,
    private readonly fallback: SnifferProvider,
  ) {}

  async analyze(data: Uint8Array, kind: CaptureKind): Promise<SnifferResult> {
    const local = await this.fallback.analyze(data, kind);
    try {
      const { default: OpenAI } = await import("openai");
      const client = new OpenAI({
        baseURL: this.cfg.zerog.computeBaseUrl,
        apiKey: this.cfg.zerog.computeApiKey || "x",
        maxRetries: 0,
        timeout: 12000,
      });
      const completion = await client.chat.completions.create({
        model: this.cfg.zerog.computeModel,
        temperature: 0,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: buildPrompt(local.signals, kind) },
        ],
      });
      const content = completion.choices[0]?.message?.content ?? "";
      const parsed = parseVerdict(content);
      return {
        verdict: parsed.verdict ?? local.verdict,
        scores: parsed.scores ?? local.scores,
        signals: { ...local.signals, model: this.cfg.zerog.computeModel, reason: parsed.reason ?? "" },
        modelId: this.cfg.zerog.computeModel,
        provider: "og-compute-router",
        teeVerified: false,
      };
    } catch (e) {
      return {
        ...local,
        signals: { ...local.signals, computeError: String((e as Error).message).slice(0, 200) },
      };
    }
  }
}

/** Derive the trust tier from a sniffer verdict and the capture source. */
export function tierFrom(result: SnifferResult, source: "native" | "imported"): TrustTier {
  if (result.scores.screenRecapture > 0.6 || result.verdict === "fake") return "recapture";
  return source;
}

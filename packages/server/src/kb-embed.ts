// eslint-disable-next-line @typescript-eslint/no-require-imports
import { pipeline } from "@huggingface/transformers";

// ============================================================
// EmbedService — singleton pipeline wrapper
// ============================================================

// Use unknown to avoid the complex union type representation error from @huggingface/transformers
let embedder: unknown = null;

/**
 * Lazy-loads the all-MiniLM-L6-v2 ONNX pipeline on first use.
 * Singleton to avoid loading the model multiple times per process.
 * TRANSFORMERS_CACHE env var controls download location (important for Docker).
 */
export async function getEmbedder(): Promise<unknown> {
  if (!embedder) {
    embedder = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
  }
  return embedder;
}

/**
 * Embed an array of texts using all-MiniLM-L6-v2.
 * Returns number[][] with 384 dimensions per input text.
 */
export async function embed(texts: string[]): Promise<number[][]> {
  const extractor = await getEmbedder() as (texts: string[], opts: Record<string, unknown>) => Promise<{ tolist(): unknown }>;
  const output = await extractor(texts, { pooling: "mean", normalize: true });
  return output.tolist() as number[][];
}

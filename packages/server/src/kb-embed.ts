import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";

// ============================================================
// EmbedService — singleton pipeline wrapper
// ============================================================

let embedder: FeatureExtractionPipeline | null = null;

/**
 * Lazy-loads the all-MiniLM-L6-v2 ONNX pipeline on first use.
 * Singleton to avoid loading the model multiple times per process.
 * TRANSFORMERS_CACHE env var controls download location (important for Docker).
 */
export async function getEmbedder(): Promise<FeatureExtractionPipeline> {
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
  const extractor = await getEmbedder();
  const output = await extractor(texts, { pooling: "mean", normalize: true });
  return output.tolist() as number[][];
}

/**
 * static-analysis.ts
 *
 * Safety gate for agent-generated code.
 * Scans generated TypeScript/JavaScript source for dangerous patterns
 * and returns a structured result with warnings.
 *
 * Used in the /explorer/generate-mcp route before returning code to the client.
 */

// ============================================================
// Types
// ============================================================

export type StaticAnalysisWarning = {
  line: number;
  pattern: string;
  snippet: string;
};

export type StaticAnalysisResult = {
  safe: boolean;
  warnings: StaticAnalysisWarning[];
};

// ============================================================
// Dangerous patterns
// ============================================================

/**
 * Each entry: { name (human-readable label), regex (per-line match) }
 *
 * Note: process.env.FOO (dot access) is safe — only bracket access is flagged.
 */
const DANGEROUS_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: "eval()", regex: /\beval\s*\(/ },
  { name: "execSync()", regex: /\bexecSync\s*\(/ },
  { name: "exec()", regex: /\bexec\s*\(/ },
  { name: "spawn()", regex: /\bspawn\s*\(/ },
  { name: "require(child_process)", regex: /require\s*\(.*child_process/ },
  { name: "shell: true", regex: /\bshell\s*:\s*true/ },
  { name: "__proto__", regex: /__proto__/ },
  { name: "process.env[dynamic]", regex: /process\.env\s*\[/ },
  { name: "process.exit()", regex: /\bprocess\.exit\s*\(/ },
];

// ============================================================
// analyzeGeneratedCode
// ============================================================

/**
 * Scan each line of the source string against the dangerous patterns.
 * Returns a StaticAnalysisResult with all warnings found.
 */
export function analyzeGeneratedCode(source: string): StaticAnalysisResult {
  const warnings: StaticAnalysisWarning[] = [];
  const lines = source.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const { name, regex } of DANGEROUS_PATTERNS) {
      if (regex.test(line)) {
        warnings.push({
          line: i + 1, // 1-indexed
          pattern: name,
          snippet: line.trim(),
        });
      }
    }
  }

  return {
    safe: warnings.length === 0,
    warnings,
  };
}

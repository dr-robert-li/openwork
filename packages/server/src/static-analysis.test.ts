/**
 * static-analysis.test.ts
 * Unit tests for the static analysis safety gate.
 * Written in RED phase (TDD) — tests run before implementation exists.
 */

import { describe, test, expect } from "bun:test";
import { analyzeGeneratedCode } from "./static-analysis.js";

describe("analyzeGeneratedCode", () => {
  test("returns safe:true with no warnings for clean code", () => {
    const code = `
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
const server = new McpServer({ name: "test", version: "1.0.0" });
server.tool("get_users", "Get users", {}, async () => {
  const response = await fetch("https://api.example.com/users");
  return { content: [{ type: "text", text: await response.text() }] };
});
    `.trim();
    const result = analyzeGeneratedCode(code);
    expect(result.safe).toBe(true);
    expect(result.warnings).toHaveLength(0);
  });

  test("flags eval() usage", () => {
    const code = `const x = eval("1 + 1");`;
    const result = analyzeGeneratedCode(code);
    expect(result.safe).toBe(false);
    expect(result.warnings.length).toBeGreaterThan(0);
    const w = result.warnings[0];
    expect(w.line).toBe(1);
    expect(w.pattern).toContain("eval");
    expect(w.snippet).toContain("eval");
  });

  test("flags exec() usage", () => {
    const code = `import { exec } from "child_process";\nexec("rm -rf /");`;
    const result = analyzeGeneratedCode(code);
    expect(result.safe).toBe(false);
    const patterns = result.warnings.map((w) => w.pattern);
    expect(patterns.some((p) => p.includes("exec") || p.includes("child_process"))).toBe(true);
  });

  test("flags spawn() usage", () => {
    const code = `spawn("bash", ["-c", "whoami"]);`;
    const result = analyzeGeneratedCode(code);
    expect(result.safe).toBe(false);
    expect(result.warnings.some((w) => w.pattern.includes("spawn"))).toBe(true);
  });

  test("flags execSync() usage", () => {
    const code = `const out = execSync("ls");`;
    const result = analyzeGeneratedCode(code);
    expect(result.safe).toBe(false);
    expect(result.warnings.some((w) => w.pattern.includes("execSync"))).toBe(true);
  });

  test("flags require('child_process')", () => {
    const code = `const cp = require('child_process');`;
    const result = analyzeGeneratedCode(code);
    expect(result.safe).toBe(false);
    expect(result.warnings.some((w) => w.pattern.includes("child_process"))).toBe(true);
  });

  test("flags shell: true", () => {
    const code = `spawn("ls", [], { shell: true });`;
    const result = analyzeGeneratedCode(code);
    expect(result.safe).toBe(false);
    expect(result.warnings.some((w) => w.pattern.includes("shell"))).toBe(true);
  });

  test("flags __proto__ access", () => {
    const code = `obj.__proto__ = {};`;
    const result = analyzeGeneratedCode(code);
    expect(result.safe).toBe(false);
    expect(result.warnings.some((w) => w.pattern.includes("__proto__"))).toBe(true);
  });

  test("flags dynamic process.env access", () => {
    const code = `const val = process.env[someKey];`;
    const result = analyzeGeneratedCode(code);
    expect(result.safe).toBe(false);
    expect(result.warnings.some((w) => w.pattern.includes("process.env"))).toBe(true);
  });

  test("flags process.exit()", () => {
    const code = `process.exit(1);`;
    const result = analyzeGeneratedCode(code);
    expect(result.safe).toBe(false);
    expect(result.warnings.some((w) => w.pattern.includes("process.exit"))).toBe(true);
  });

  test("reports correct line numbers", () => {
    const code = `const a = 1;\nconst b = eval("2 + 2");\nconst c = 3;`;
    const result = analyzeGeneratedCode(code);
    expect(result.warnings.some((w) => w.line === 2)).toBe(true);
  });

  test("reports trimmed snippet", () => {
    const code = `   const x = eval("bad");   `;
    const result = analyzeGeneratedCode(code);
    expect(result.warnings[0].snippet).not.toMatch(/^\s/);
    expect(result.warnings[0].snippet).not.toMatch(/\s$/);
  });

  test("flags multiple patterns in same file", () => {
    const code = [
      `eval("1");`,
      `spawn("ls");`,
      `process.exit(0);`,
    ].join("\n");
    const result = analyzeGeneratedCode(code);
    expect(result.safe).toBe(false);
    expect(result.warnings.length).toBeGreaterThanOrEqual(3);
  });

  test("static process.env.FOO is NOT flagged (only dynamic bracket access)", () => {
    const code = `const apiKey = process.env.API_KEY;`;
    const result = analyzeGeneratedCode(code);
    expect(result.safe).toBe(true);
    expect(result.warnings).toHaveLength(0);
  });
});

/**
 * registry-source.ts
 *
 * MCP Discovery backend: aggregates MCP server entries from four sources:
 *   1. CuratedSource   — hardcoded officially-vetted list (trust: "official")
 *   2. RegistrySource  — proxy to registry.modelcontextprotocol.io with TTL caching (trust: "registry")
 *   3. UserUploadedSource — user-mcp-catalog.json in data dir (trust: "user")
 *   4. AgentGeneratedSource — agent-mcp-servers.json in data dir (trust: "agent")
 *
 * discoverAll() merges all sources, deduplicates (curated wins over registry by name),
 * and annotates entries with installedAs from the workspace's opencode.json.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { listMcp } from "./mcp.js";

// ============================================================
// Types
// ============================================================

export type TrustTier = "official" | "registry" | "user" | "agent";

export type DiscoveryTransport = "remote" | "local" | "both";

export type McpDiscoveryEntry = {
  id: string;
  name: string;
  title?: string;
  description: string;
  trustTier: TrustTier;
  source: "curated" | "registry" | "user" | "agent";
  transportType: DiscoveryTransport;
  remoteUrl?: string;
  localCommand?: string[];
  requiresAuth: boolean;
  requiredHeaders?: Array<{ name: string; description: string; isSecret: boolean }>;
  tools?: Array<{ name: string; description: string }>;
  installedAs?: string;
  iconUrl?: string;
  tags?: string[];
  version?: string;
  repositoryUrl?: string;
  websiteUrl?: string;
};

// ============================================================
// DiscoverySource interface
// ============================================================

export interface DiscoverySource {
  discover(query?: string): Promise<McpDiscoveryEntry[]>;
}

// ============================================================
// Curated list (mirrors MCP_QUICK_CONNECT from app/constants.ts)
// ============================================================

type CuratedEntry = {
  id?: string;
  name: string;
  description: string;
  url?: string;
  type?: "remote" | "local";
  command?: string[];
  oauth: boolean;
  trustTier?: TrustTier;
  iconUrl?: string;
  tags?: string[];
};

const CURATED_SERVERS: CuratedEntry[] = [
  {
    name: "Notion",
    description: "Pages, databases, and project docs in sync.",
    url: "https://mcp.notion.com/mcp",
    type: "remote",
    oauth: true,
    trustTier: "official",
    tags: ["productivity", "docs"],
  },
  {
    name: "Linear",
    description: "Plan sprints and ship tickets faster.",
    url: "https://mcp.linear.app/mcp",
    type: "remote",
    oauth: true,
    trustTier: "official",
    tags: ["project-management", "issues"],
  },
  {
    name: "Sentry",
    description: "Track releases and resolve production errors.",
    url: "https://mcp.sentry.dev/mcp",
    type: "remote",
    oauth: true,
    trustTier: "official",
    tags: ["monitoring", "errors"],
  },
  {
    name: "Stripe",
    description: "Inspect payments, invoices, and subscriptions.",
    url: "https://mcp.stripe.com",
    type: "remote",
    oauth: true,
    trustTier: "official",
    tags: ["payments", "billing"],
  },
  {
    name: "Context7",
    description: "Search product docs with richer context.",
    url: "https://mcp.context7.com/mcp",
    type: "remote",
    oauth: false,
    trustTier: "official",
    tags: ["search", "docs"],
  },
  {
    id: "chrome-devtools",
    name: "Control Chrome",
    description: "Drive Chrome tabs with browser automation.",
    type: "local",
    command: ["npx", "-y", "chrome-devtools-mcp@latest"],
    oauth: false,
    trustTier: "official",
    tags: ["browser", "automation"],
  },
  {
    id: "github",
    name: "GitHub",
    description: "Search repos, read files, manage issues and pull requests.",
    url: "https://api.githubcopilot.com/mcp/",
    type: "remote",
    oauth: true,
    trustTier: "official",
    tags: ["git", "code", "collaboration"],
  },
  {
    id: "slack",
    name: "Slack",
    description: "Read channels, send messages, and search Slack workspaces.",
    type: "local",
    command: ["npx", "-y", "@modelcontextprotocol/server-slack"],
    oauth: false,
    trustTier: "official",
    tags: ["communication", "messaging"],
  },
  {
    id: "figma",
    name: "Figma",
    description: "Access design files, components, and dev assets from Figma.",
    url: "https://mcp.figma.com/mcp",
    type: "remote",
    oauth: true,
    trustTier: "official",
    tags: ["design", "ui"],
  },
  {
    id: "brave-search",
    name: "Brave Search",
    description: "Search the web with privacy-first Brave Search.",
    type: "local",
    command: ["npx", "-y", "@modelcontextprotocol/server-brave-search"],
    oauth: false,
    trustTier: "official",
    tags: ["search", "web"],
  },
  {
    id: "postgres",
    name: "PostgreSQL",
    description: "Query and inspect PostgreSQL databases with read-only access.",
    type: "local",
    command: ["npx", "-y", "@modelcontextprotocol/server-postgres"],
    oauth: false,
    trustTier: "official",
    tags: ["database", "sql"],
  },
  {
    id: "filesystem",
    name: "Filesystem",
    description: "Read and write files in specified directories on the local machine.",
    type: "local",
    command: ["npx", "-y", "@modelcontextprotocol/server-filesystem"],
    oauth: false,
    trustTier: "official",
    tags: ["files", "local"],
  },
  {
    id: "fetch",
    name: "Fetch",
    description: "Fetch web pages and convert them to markdown for the agent.",
    type: "local",
    command: ["npx", "-y", "@modelcontextprotocol/server-fetch"],
    oauth: false,
    trustTier: "official",
    tags: ["web", "http"],
  },
];

function curatedToEntry(c: CuratedEntry): McpDiscoveryEntry {
  return {
    id: c.id ?? c.name.toLowerCase().replace(/\s+/g, "-"),
    name: c.name,
    description: c.description,
    trustTier: c.trustTier ?? "official",
    source: "curated",
    transportType: c.type === "local" ? "local" : "remote",
    remoteUrl: c.url,
    localCommand: c.command,
    requiresAuth: c.oauth,
    iconUrl: c.iconUrl,
    tags: c.tags,
  };
}

// ============================================================
// CuratedSource
// ============================================================

export class CuratedSource implements DiscoverySource {
  async discover(query?: string): Promise<McpDiscoveryEntry[]> {
    const entries = CURATED_SERVERS.map(curatedToEntry);
    if (!query || query.trim() === "") {
      return entries;
    }
    const q = query.toLowerCase();
    return entries.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.tags?.some((t) => t.toLowerCase().includes(q))
    );
  }
}

// ============================================================
// RegistrySource
// ============================================================

const REGISTRY_BASE_URL = "https://registry.modelcontextprotocol.io/v0.1/servers";
const REGISTRY_TTL_MS = 15 * 60 * 1000; // 15 minutes
const REGISTRY_BACKOFF_MS = 60 * 1000; // 60 seconds on 429
const FETCH_TIMEOUT_MS = 10_000; // 10 seconds

// Cache: key -> { data, expiresAt, staleData }
type CacheEntry = {
  data: McpDiscoveryEntry[];
  expiresAt: number;
  staleData?: McpDiscoveryEntry[];
};

type RegistryServerEntry = {
  id: string;
  name: string;
  description?: string;
  vendor_name?: string;
  packages?: Array<{
    registry?: string;
    name?: string;
    command?: string;
  }>;
  remotes?: Array<{
    url?: string;
    headers?: Array<{ name: string; description?: string; isSecret?: boolean }>;
  }>;
  repository?: { url?: string };
  version_detail?: { version?: string };
};

export class RegistrySource implements DiscoverySource {
  private cache: Map<string, CacheEntry> = new Map();

  /**
   * Force expiry of a cache key (for testing / noCache mode).
   */
  ["_forceExpireCache"](key: string): void {
    const entry = this.cache.get(key);
    if (entry) {
      entry.staleData = entry.data;
      entry.expiresAt = 0;
      entry.data = [];
    }
  }

  /**
   * Clear all TTL data but retain stale data so degraded mode is testable.
   */
  clearCache(): void {
    for (const [key, entry] of this.cache.entries()) {
      entry.staleData = entry.data;
      entry.expiresAt = 0;
      entry.data = [];
    }
  }

  private cacheKey(query: string): string {
    return query.trim().toLowerCase() || "__all__";
  }

  async discover(query?: string): Promise<McpDiscoveryEntry[]> {
    // We always fetch without a server-side search query (fetch all then filter locally)
    // to maximize cache effectiveness. Cache key is always "__all__".
    const allKey = "__all__";
    const now = Date.now();
    const cached = this.cache.get(allKey);

    if (cached && cached.expiresAt > now) {
      // Cache hit — filter locally if needed
      return this.filterByQuery(cached.data, query);
    }

    // Fetch from registry
    let freshData: McpDiscoveryEntry[] | null = null;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      const url = `${REGISTRY_BASE_URL}?limit=100`;
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (response.status === 429) {
        // Backoff: cache empty result for 60 seconds
        this.cache.set(allKey, {
          data: [],
          expiresAt: now + REGISTRY_BACKOFF_MS,
          staleData: cached?.staleData,
        });
        return [];
      }

      if (!response.ok) {
        throw new Error(`Registry API returned ${response.status}`);
      }

      const json = await response.json() as { servers?: RegistryServerEntry[] };
      const servers = json.servers ?? [];
      freshData = servers.map((s) => this.mapEntry(s));
    } catch {
      // Degraded mode: serve stale data if available
      if (cached?.staleData && cached.staleData.length > 0) {
        // Extend expiry briefly to avoid hammering on every request
        this.cache.set(allKey, {
          data: cached.staleData,
          expiresAt: now + 60_000,
          staleData: cached.staleData,
        });
        return this.filterByQuery(cached.staleData, query);
      }
      return [];
    }

    // Store in cache
    this.cache.set(allKey, {
      data: freshData,
      expiresAt: now + REGISTRY_TTL_MS,
    });

    return this.filterByQuery(freshData, query);
  }

  private filterByQuery(data: McpDiscoveryEntry[], query?: string): McpDiscoveryEntry[] {
    if (!query || query.trim() === "") return data;
    const q = query.toLowerCase();
    return data.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.tags?.some((t) => t.toLowerCase().includes(q))
    );
  }

  private mapEntry(s: RegistryServerEntry): McpDiscoveryEntry {
    const hasRemotes = Array.isArray(s.remotes) && s.remotes.length > 0;
    const hasPackages = Array.isArray(s.packages) && s.packages.length > 0;

    let transportType: DiscoveryTransport = "local";
    let remoteUrl: string | undefined;
    let localCommand: string[] | undefined;
    let requiredHeaders: Array<{ name: string; description: string; isSecret: boolean }> | undefined;
    let requiresAuth = false;

    if (hasRemotes && s.remotes) {
      const remote = s.remotes[0];
      transportType = hasPackages ? "both" : "remote";
      remoteUrl = remote.url;
      if (remote.headers && remote.headers.length > 0) {
        const secretHeaders = remote.headers.filter((h) => h.isSecret);
        if (secretHeaders.length > 0) {
          requiresAuth = true;
          requiredHeaders = secretHeaders.map((h) => ({
            name: h.name,
            description: h.description ?? "",
            isSecret: true,
          }));
        }
      }
    }

    if (hasPackages && s.packages) {
      const pkg = s.packages[0];
      if (pkg.command) {
        localCommand = pkg.command.split(" ");
      }
    }

    return {
      id: s.id ?? s.name,
      name: s.name,
      description: s.description ?? "",
      trustTier: "registry",
      source: "registry",
      transportType,
      remoteUrl,
      localCommand,
      requiresAuth,
      requiredHeaders,
      repositoryUrl: s.repository?.url,
      version: s.version_detail?.version,
    };
  }
}

// ============================================================
// UserUploadedSource
// ============================================================

export class UserUploadedSource implements DiscoverySource {
  constructor(private readonly dataDir: string) {}

  async discover(query?: string): Promise<McpDiscoveryEntry[]> {
    const filePath = join(this.dataDir, "user-mcp-catalog.json");
    try {
      const raw = await readFile(filePath, "utf-8");
      const entries = JSON.parse(raw) as McpDiscoveryEntry[];
      const typed = entries.map((e) => ({ ...e, trustTier: "user" as TrustTier, source: "user" as const }));
      if (!query || query.trim() === "") return typed;
      const q = query.toLowerCase();
      return typed.filter(
        (e) => e.name.toLowerCase().includes(q) || e.description.toLowerCase().includes(q)
      );
    } catch {
      return [];
    }
  }
}

// ============================================================
// AgentGeneratedSource
// ============================================================

export class AgentGeneratedSource implements DiscoverySource {
  constructor(private readonly dataDir: string) {}

  async discover(query?: string): Promise<McpDiscoveryEntry[]> {
    const filePath = join(this.dataDir, "agent-mcp-servers.json");
    try {
      const raw = await readFile(filePath, "utf-8");
      const entries = JSON.parse(raw) as McpDiscoveryEntry[];
      const typed = entries.map((e) => ({ ...e, trustTier: "agent" as TrustTier, source: "agent" as const }));
      if (!query || query.trim() === "") return typed;
      const q = query.toLowerCase();
      return typed.filter(
        (e) => e.name.toLowerCase().includes(q) || e.description.toLowerCase().includes(q)
      );
    } catch {
      return [];
    }
  }
}

// ============================================================
// discoverAll aggregator
// ============================================================

export async function discoverAll(
  query: string,
  source: string,
  workspaceRoot: string,
  dataDir: string,
  options: { noCache?: boolean } = {},
): Promise<McpDiscoveryEntry[]> {
  const curated = new CuratedSource();
  const registry = new RegistrySource();
  const userUploaded = new UserUploadedSource(dataDir);
  const agentGenerated = new AgentGeneratedSource(dataDir);

  if (options.noCache) {
    registry.clearCache();
  }

  // Run all sources in parallel, tolerate individual failures
  const [curatedResult, registryResult, userResult, agentResult] = await Promise.allSettled([
    curated.discover(query),
    registry.discover(query),
    userUploaded.discover(query),
    agentGenerated.discover(query),
  ]);

  const curatedEntries = curatedResult.status === "fulfilled" ? curatedResult.value : [];
  const registryEntries = registryResult.status === "fulfilled" ? registryResult.value : [];
  const userEntries = userResult.status === "fulfilled" ? userResult.value : [];
  const agentEntries = agentResult.status === "fulfilled" ? agentResult.value : [];

  // Build a set of curated names for deduplication
  const curatedNames = new Set(curatedEntries.map((e) => e.name.toLowerCase()));

  // Filter registry entries that are already covered by curated (curated wins)
  const deduplicatedRegistry = registryEntries.filter(
    (e) => !curatedNames.has(e.name.toLowerCase())
  );

  // Merge all
  let merged = [...curatedEntries, ...deduplicatedRegistry, ...userEntries, ...agentEntries];

  // Apply source filter
  if (source && source !== "all") {
    const sourceMap: Record<string, McpDiscoveryEntry["source"]> = {
      official: "curated",
      curated: "curated",
      registry: "registry",
      user: "user",
      agent: "agent",
    };
    const targetSource = sourceMap[source];
    if (targetSource) {
      merged = merged.filter((e) => e.source === targetSource);
    }
  }

  // Annotate with installedAs from workspace
  try {
    const installed = await listMcp(workspaceRoot);
    const installedByUrl = new Map<string, string>();
    const installedByName = new Map<string, string>();

    for (const item of installed) {
      const cfg = item.config as Record<string, unknown>;
      const url = typeof cfg.url === "string" ? cfg.url : undefined;
      if (url) {
        installedByUrl.set(url.toLowerCase(), item.name);
      }
      installedByName.set(item.name.toLowerCase(), item.name);
    }

    merged = merged.map((entry) => {
      // Match by remote URL
      if (entry.remoteUrl) {
        const installedAs = installedByUrl.get(entry.remoteUrl.toLowerCase());
        if (installedAs) {
          return { ...entry, installedAs };
        }
      }
      // Match by name
      const installedAs = installedByName.get(entry.name.toLowerCase());
      if (installedAs) {
        return { ...entry, installedAs };
      }
      return entry;
    });
  } catch {
    // If listMcp fails, return without annotation
  }

  return merged;
}

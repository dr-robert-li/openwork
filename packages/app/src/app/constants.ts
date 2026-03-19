import type { ModelRef, SuggestedPlugin, TrustTier } from "./types";

export const MODEL_PREF_KEY = "openwork.defaultModel";
export const SESSION_MODEL_PREF_KEY = "openwork.sessionModels";
export const THINKING_PREF_KEY = "openwork.showThinking";
export const VARIANT_PREF_KEY = "openwork.modelVariant";
export const LANGUAGE_PREF_KEY = "openwork.language";
export const HIDE_TITLEBAR_PREF_KEY = "openwork.hideTitlebar";
export const AUTO_COMPACT_CONTEXT_PREF_KEY = "openwork.autoCompactContext";

export const DEFAULT_MODEL: ModelRef = {
  providerID: "opencode",
  modelID: "big-pickle",
};

export const SUGGESTED_PLUGINS: SuggestedPlugin[] = [
  {
    name: "opencode-scheduler",
    packageName: "opencode-scheduler",
    description: "Run scheduled jobs with the OpenCode scheduler plugin.",
    tags: ["automation", "jobs"],
    installMode: "simple",
  },
];

export type McpDirectoryInfo = {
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

export const MCP_QUICK_CONNECT: McpDirectoryInfo[] = [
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

import type { McpDiscoveryEntry } from "../types";
import type { OpenworkServerClient } from "./openwork-server";

/**
 * Fetches discovery entries from the openwork server.
 */
export async function fetchDiscoveryEntries(
  client: OpenworkServerClient,
  workspaceId: string,
  params?: { search?: string; source?: string },
): Promise<McpDiscoveryEntry[]> {
  const result = await client.discoverMcp(workspaceId, params);
  return result.items;
}

/**
 * Attempts to connect to a remote MCP server and list its tools.
 * Returns tools array on success, null on failure.
 *
 * For stdio servers with requiresAuth, returns null with a user-facing message.
 */
export async function listToolsForServer(
  entry: McpDiscoveryEntry,
  _headers?: Record<string, string>,
): Promise<Array<{ name: string; description: string }> | null> {
  // For local servers requiring auth, tools aren't available until credentials entered
  if (entry.transportType === "local" && entry.requiresAuth) {
    return null;
  }

  // If tools already populated (curated/registry), return them directly
  if (entry.tools && entry.tools.length > 0) {
    return entry.tools;
  }

  // For remote servers, attempt live tool listing via MCP SDK
  if (entry.transportType !== "remote" && entry.transportType !== "both") {
    return null;
  }

  if (!entry.remoteUrl) {
    return null;
  }

  try {
    // Attempt to live-fetch tool list from the remote server using the MCP SDK
    // when it is available in the environment at runtime. The SDK is an optional
    // peer dependency — if absent the dynamic import rejects and we return null.
    //
    // Module paths are intentionally constructed at runtime so that TypeScript
    // does not attempt to resolve them as compile-time module references.
    const sdkPkg = ["@modelcontextprotocol", "sdk", "client", "index.js"].join("/");
    const httpPkg = ["@modelcontextprotocol", "sdk", "client", "streamableHttp.js"].join("/");

    const [sdkModule, httpModule] = await Promise.all([
      (Function("p", "return import(p)")(sdkPkg) as Promise<unknown>).catch(() => null),
      (Function("p", "return import(p)")(httpPkg) as Promise<unknown>).catch(() => null),
    ]);

    if (!sdkModule || !httpModule) return null;

    type McpClient = {
      connect: (transport: unknown) => Promise<void>;
      listTools: () => Promise<{ tools: Array<{ name: string; description?: string }> }>;
      close: () => Promise<void>;
    };

    const { Client } = sdkModule as { Client: new (opts: { name: string; version: string }) => McpClient };
    const { StreamableHTTPClientTransport } = httpModule as {
      StreamableHTTPClientTransport: new (url: URL) => unknown;
    };

    const transport = new StreamableHTTPClientTransport(new URL(entry.remoteUrl));
    const client = new Client({ name: "openwork-discovery", version: "1.0.0" });

    const timeoutId = setTimeout(() => {
      void client.close().catch(() => {});
    }, 10_000);

    try {
      await client.connect(transport);
      const result = await client.listTools();
      clearTimeout(timeoutId);
      await client.close().catch(() => {});

      return result.tools.map((tool) => ({
        name: tool.name,
        description: tool.description ?? "",
      }));
    } catch {
      clearTimeout(timeoutId);
      await client.close().catch(() => {});
      return null;
    }
  } catch {
    // SDK not available or import failed
    return null;
  }
}

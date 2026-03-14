import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { kestraFetch, KestraApiError } from "../api.js";
import { textResult, errorResult } from "../format.js";

interface PluginEntry {
  name: string;
  title?: string;
  group?: string;
  manifest?: Record<string, string>;
}

export function registerVersions(server: McpServer) {
  server.registerTool(
    "versions",
    {
      description:
        "List current versions of all Kestra plugins. Shows each plugin's name, group, and version number.",
      inputSchema: {
        plugin: z
          .string()
          .optional()
          .describe("Filter by plugin name (e.g. 'aws', 'gcp'). Omit to list all."),
      },
    },
    async ({ plugin }) => {
      try {
        const plugins = await kestraFetch<PluginEntry[]>("/v1/plugins");

        let filtered = plugins.map((p) => ({
          name: p.name,
          title: p.title ?? p.name,
          group: p.group ?? "",
          version: p.manifest?.["X-Kestra-Version"] ?? "—",
        }));

        if (plugin) {
          const q = plugin.toLowerCase();
          filtered = filtered.filter(
            (p) =>
              p.name.toLowerCase().includes(q) ||
              p.group.toLowerCase().includes(q)
          );
        }

        if (filtered.length === 0) {
          return errorResult(
            `No plugins found matching "${plugin}". Use list_plugins to see all available plugins.`
          );
        }

        const lines = filtered.map(
          (p) => `- **${p.title}** (${p.group}) — v${p.version}`
        );

        return textResult(
          `# Plugin Versions (${filtered.length})\n\n${lines.join("\n")}`
        );
      } catch (e) {
        if (e instanceof KestraApiError && e.status >= 500) {
          return errorResult("Kestra API temporarily unavailable. Try again later.");
        }
        throw e;
      }
    }
  );
}

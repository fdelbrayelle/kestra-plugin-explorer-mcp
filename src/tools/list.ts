import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { kestraFetch, KestraApiError } from "../api.js";
import { textResult, errorResult, truncate } from "../format.js";

interface Plugin {
  name: string;
  title?: string;
  group?: string;
  description?: string;
  categories?: string[];
  tasks?: unknown[];
  triggers?: unknown[];
  conditions?: unknown[];
  taskRunners?: unknown[];
}

export function registerListPlugins(server: McpServer) {
  server.registerTool(
    "list_plugins",
    {
      description:
        "List available Kestra plugins with summary info (name, title, group, description, categories, task/trigger counts). Use this to discover what plugins exist.",
      inputSchema: {
        category: z
          .enum(["AI", "BUSINESS", "CLOUD", "CORE", "DATA", "INFRASTRUCTURE"])
          .optional()
          .describe("Filter by category"),
      },
    },
    async ({ category }) => {
      try {
        const plugins = await kestraFetch<Plugin[]>(
          "/v1/plugins",
          category ? { category } : undefined
        );

        const lines = plugins.map((p) => {
          const cats = p.categories?.join(", ") ?? "";
          const tasks = p.tasks?.length ?? 0;
          const triggers = p.triggers?.length ?? 0;
          const desc = truncate(p.description ?? "", 100);
          return `- **${p.title ?? p.name}** (${p.group ?? p.name})\n  ${desc}\n  Categories: ${cats} | Tasks: ${tasks} | Triggers: ${triggers}`;
        });

        return textResult(`# Kestra Plugins (${plugins.length})\n\n${lines.join("\n\n")}`);
      } catch (e) {
        if (e instanceof KestraApiError && e.status >= 500) {
          return errorResult("Kestra API temporarily unavailable. Try again later.");
        }
        throw e;
      }
    }
  );
}

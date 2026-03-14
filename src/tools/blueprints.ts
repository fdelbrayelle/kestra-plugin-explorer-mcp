import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { kestraFetch, kestraFetchText, KestraApiError } from "../api.js";
import { textResult, errorResult, truncate } from "../format.js";

interface Blueprint {
  id: string;
  title?: string;
  description?: string;
  tags?: string[];
  includedTasks?: string[];
}

interface BlueprintPage {
  results?: Blueprint[];
  total?: number;
  page?: number;
  size?: number;
}

export function registerBlueprints(server: McpServer) {
  server.registerTool(
    "blueprints",
    {
      description:
        "Search Kestra flow blueprints — ready-made flow templates. Returns matching blueprints with id, title, description, tags.",
      inputSchema: {
        query: z.string().optional().describe("Search query"),
        tags: z.string().optional().describe("Comma-separated tags to filter by"),
        page: z.number().optional().default(1).describe("Page number (default: 1)"),
        size: z.number().optional().default(10).describe("Results per page (default: 10)"),
      },
    },
    async ({ query, tags, page, size }) => {
      try {
        const data = await kestraFetch<BlueprintPage>(
          "/v1/blueprints/versions/latest",
          {
            q: query,
            tags,
            page: String(page ?? 1),
            size: String(size ?? 10),
          }
        );

        const results = data.results ?? [];
        if (results.length === 0) {
          return textResult(`No blueprints found${query ? ` for "${query}"` : ""}.`);
        }

        const lines = results.map((b, i) => {
          const desc = truncate(b.description ?? "", 150);
          const btags = b.tags?.join(", ") ?? "";
          const tasks = b.includedTasks?.join(", ") ?? "";
          return `${i + 1}. **${b.title ?? b.id}** (id: ${b.id})\n  ${desc}\n  Tags: ${btags}\n  Tasks: ${tasks}`;
        });

        const total = data.total ?? results.length;
        const currentPage = data.page ?? page ?? 1;
        return textResult(
          `# Blueprints${query ? ` matching "${query}"` : ""} — page ${currentPage} (${total} total)\n\n${lines.join("\n\n")}\n\nUse get_blueprint_flow with a blueprint id to get the full YAML flow.`
        );
      } catch (e) {
        if (e instanceof KestraApiError && e.status >= 500) {
          return errorResult("Kestra API temporarily unavailable. Try again later.");
        }
        throw e;
      }
    }
  );

  server.registerTool(
    "get_blueprint_flow",
    {
      description:
        "Get the full YAML flow definition for a specific Kestra blueprint. Use the blueprint id from the blueprints tool.",
      inputSchema: {
        id: z.string().describe("Blueprint ID"),
      },
    },
    async ({ id }) => {
      try {
        const yaml = await kestraFetchText(`/v1/blueprints/${id}/versions/latest/flow`);
        return textResult(`# Blueprint Flow: ${id}\n\n\`\`\`yaml\n${yaml}\n\`\`\``);
      } catch (e) {
        if (e instanceof KestraApiError && e.status === 404) {
          return errorResult(
            `Blueprint "${id}" not found. Use the blueprints tool to search for available blueprints.`
          );
        }
        if (e instanceof KestraApiError && e.status >= 500) {
          return errorResult("Kestra API temporarily unavailable. Try again later.");
        }
        throw e;
      }
    }
  );
}

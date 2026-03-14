import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { kestraFetch, KestraApiError } from "../api.js";
import { textResult, errorResult, stripHtml, truncate } from "../format.js";

interface SearchResult {
  title?: string;
  cls?: string;
  url?: string;
  type?: string;
  highlights?: string[];
}

interface SearchResponse {
  results: SearchResult[];
  total: number;
  facets?: Record<string, number>;
}

export function registerSearch(server: McpServer) {
  server.registerTool(
    "search",
    {
      description:
        "Search Kestra plugins, docs, blueprints, or blogs. Returns matching results with highlights.",
      inputSchema: {
        query: z.string().describe("Search query"),
        type: z
          .enum(["PLUGINS", "DOCS", "BLUEPRINTS", "BLOGS"])
          .optional()
          .default("PLUGINS")
          .describe("Type of content to search (default: PLUGINS)"),
      },
    },
    async ({ query, type }) => {
      try {
        const data = await kestraFetch<SearchResponse>("/v1/search", {
          q: query,
          type: type ?? "PLUGINS",
        });

        const capped = data.results.slice(0, 20);
        if (capped.length === 0) {
          return textResult(`No results found for "${query}" in ${type ?? "PLUGINS"}.`);
        }

        const lines = capped.map((r, i) => {
          const title = r.title ?? r.cls ?? "Untitled";
          const highlights = (r.highlights ?? [])
            .map((h) => stripHtml(h))
            .map((h) => truncate(h, 200))
            .join(" | ");
          const url = r.url ? `\n  URL: ${r.url}` : "";
          const cls = r.cls ? `\n  Class: ${r.cls}` : "";
          return `${i + 1}. **${title}**${cls}${url}\n  ${highlights}`;
        });

        return textResult(
          `# Search: "${query}" (${type ?? "PLUGINS"}) — ${capped.length} of ${data.total} results\n\n${lines.join("\n\n")}`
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

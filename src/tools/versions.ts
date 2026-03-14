import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { kestraFetch, githubFetch, KestraApiError } from "../api.js";
import { textResult, errorResult } from "../format.js";

interface PluginEntry {
  name: string;
  title?: string;
  group?: string;
  manifest?: Record<string, string>;
}

interface GitHubRelease {
  tag_name: string;
  name: string;
  published_at: string;
  prerelease: boolean;
  draft: boolean;
}

interface GitHubContent {
  content: string;
  encoding: string;
}

function parseGradleProperties(base64Content: string): Record<string, string> {
  const text = Buffer.from(base64Content, "base64").toString("utf-8");
  const props: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const match = line.match(/^(\w+)\s*=\s*(.+)$/);
    if (match) props[match[1]] = match[2].trim();
  }
  return props;
}

export function registerVersions(server: McpServer) {
  // Tool 1: current versions of all plugins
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

  // Tool 2: full version history for a specific plugin from GitHub
  server.registerTool(
    "plugin_versions",
    {
      description:
        "Get the full release history of a Kestra plugin from GitHub, including which Kestra version each release targets. Uses the kestra-io GitHub org.",
      inputSchema: {
        plugin: z
          .string()
          .describe("Plugin repo name (e.g. 'plugin-aws', 'plugin-gcp'). Must match the GitHub repo name under kestra-io."),
        limit: z
          .number()
          .optional()
          .default(10)
          .describe("Max releases to return (default: 10, use 0 for all)"),
      },
    },
    async ({ plugin, limit }) => {
      const repo = plugin.startsWith("plugin-") ? plugin : `plugin-${plugin}`;

      try {
        // Fetch releases (GitHub returns newest first, paginated at 30)
        const perPage = limit && limit > 0 ? Math.min(limit, 100) : 100;
        const releases = await githubFetch<GitHubRelease[]>(
          `/repos/kestra-io/${repo}/releases?per_page=${perPage}`
        );

        if (releases.length === 0) {
          return errorResult(
            `No releases found for kestra-io/${repo}. Check the repo name with list_plugins.`
          );
        }

        const capped = limit && limit > 0 ? releases.slice(0, limit) : releases;

        // Fetch gradle.properties for each release to get kestraVersion
        const entries = await Promise.all(
          capped.map(async (rel) => {
            let kestraVersion = "—";
            try {
              const content = await githubFetch<GitHubContent>(
                `/repos/kestra-io/${repo}/contents/gradle.properties?ref=${rel.tag_name}`
              );
              const props = parseGradleProperties(content.content);
              kestraVersion = props.kestraVersion ?? "—";
            } catch {
              // gradle.properties may not exist for very old releases
            }
            const date = rel.published_at?.slice(0, 10) ?? "";
            return { tag: rel.tag_name, date, kestraVersion };
          })
        );

        const lines = [
          "| Version | Date | Kestra Version |",
          "| --- | --- | --- |",
          ...entries.map((e) => `| ${e.tag} | ${e.date} | ${e.kestraVersion} |`),
        ];

        return textResult(
          `# ${repo} — Release History (${capped.length} of ${releases.length}+)\n\n${lines.join("\n")}`
        );
      } catch (e) {
        if (e instanceof KestraApiError && e.status === 404) {
          return errorResult(
            `Repository kestra-io/${repo} not found. Make sure the plugin name matches the GitHub repo (e.g. 'plugin-aws', 'plugin-gcp').`
          );
        }
        if (e instanceof KestraApiError && e.status === 403) {
          return errorResult(
            "GitHub API rate limit reached. Set a GITHUB_TOKEN environment variable to increase the limit."
          );
        }
        if (e instanceof KestraApiError && e.status >= 500) {
          return errorResult("GitHub API temporarily unavailable. Try again later.");
        }
        throw e;
      }
    }
  );
}

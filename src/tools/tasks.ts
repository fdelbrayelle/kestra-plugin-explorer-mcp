import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { kestraFetch, KestraApiError } from "../api.js";
import { textResult, errorResult, truncate } from "../format.js";

interface TaskEntry {
  cls: string;
  title?: string;
  description?: string;
}

interface PluginListEntry {
  name: string;
  title?: string;
  group?: string;
  categories?: string[];
  tasks?: TaskEntry[];
  triggers?: TaskEntry[];
  conditions?: TaskEntry[];
  taskRunners?: TaskEntry[];
}

function formatEntries(label: string, entries: TaskEntry[]): string {
  if (entries.length === 0) return "";
  const lines = entries.map((t) => {
    const desc = truncate(t.description ?? "", 120);
    return `  - \`${t.cls}\` — ${t.title ?? ""} ${desc}`;
  });
  return `**${label}** (${entries.length})\n${lines.join("\n")}`;
}

function groupByCls(entries: TaskEntry[]): Map<string, TaskEntry[]> {
  const groups = new Map<string, TaskEntry[]>();
  for (const e of entries) {
    // Extract subgroup from cls: io.kestra.plugin.aws.s3.Upload -> s3
    const parts = e.cls.split(".");
    const subgroup = parts.length >= 2 ? parts[parts.length - 2] : "other";
    if (!groups.has(subgroup)) groups.set(subgroup, []);
    groups.get(subgroup)!.push(e);
  }
  return groups;
}

export function registerPluginTasks(server: McpServer) {
  server.registerTool(
    "plugin_tasks",
    {
      description:
        "List all tasks, triggers, and conditions for a specific Kestra plugin, grouped by subpackage. Use plugin name like 'plugin-aws' or group like 'io.kestra.plugin.aws'.",
      inputSchema: {
        plugin: z
          .string()
          .describe("Plugin name (e.g. 'plugin-aws', 'core') or group (e.g. 'io.kestra.plugin.aws')"),
      },
    },
    async ({ plugin }) => {
      try {
        const plugins = await kestraFetch<PluginListEntry[]>("/v1/plugins");

        // Find matching plugin by name or group
        const query = plugin.toLowerCase();
        const match = plugins.find(
          (p) =>
            p.name?.toLowerCase() === query ||
            p.group?.toLowerCase() === query ||
            p.name?.toLowerCase().includes(query) ||
            p.group?.toLowerCase().includes(query)
        );

        if (!match) {
          const suggestions = plugins
            .filter((p) =>
              p.name?.toLowerCase().includes(query.split("-").pop() ?? query) ||
              p.group?.toLowerCase().includes(query.split(".").pop() ?? query)
            )
            .slice(0, 5)
            .map((p) => `  - ${p.name} (${p.group})`);

          const sugText = suggestions.length > 0
            ? `\n\nDid you mean:\n${suggestions.join("\n")}`
            : "\n\nUse list_plugins to see all available plugins.";

          return errorResult(`Plugin "${plugin}" not found.${sugText}`);
        }

        const sections: string[] = [];
        sections.push(
          `# ${match.title ?? match.name}\nGroup: ${match.group}\nCategories: ${match.categories?.join(", ") ?? "none"}`
        );

        // Group tasks by subpackage
        if (match.tasks?.length) {
          const grouped = groupByCls(match.tasks);
          for (const [sg, tasks] of grouped) {
            sections.push(`## ${sg}\n${formatEntries("Tasks", tasks)}`);
          }
        }

        if (match.triggers?.length) {
          sections.push(formatEntries("Triggers", match.triggers));
        }
        if (match.conditions?.length) {
          sections.push(formatEntries("Conditions", match.conditions));
        }
        if (match.taskRunners?.length) {
          sections.push(formatEntries("Task Runners", match.taskRunners));
        }

        return textResult(sections.join("\n\n"));
      } catch (e) {
        if (e instanceof KestraApiError && e.status >= 500) {
          return errorResult("Kestra API temporarily unavailable. Try again later.");
        }
        throw e;
      }
    }
  );
}

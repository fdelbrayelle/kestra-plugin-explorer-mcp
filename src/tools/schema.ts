import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { kestraFetch, KestraApiError } from "../api.js";
import { textResult, errorResult, formatProperties, stripHtml } from "../format.js";

interface SchemaExample {
  code: string;
  title?: string;
  full?: boolean;
  lang?: string;
}

interface SchemaContainer {
  title?: string;
  description?: string;
  required?: string[];
  properties?: Record<string, any>;
  $examples?: SchemaExample[];
  $schema?: string;
}

interface SchemaResponse {
  markdown?: string;
  schema?: {
    outputs?: {
      $schema?: string;
      properties?: Record<string, any>;
      required?: string[];
    };
    properties?: SchemaContainer;
  };
}

export function registerTaskSchema(server: McpServer) {
  server.registerTool(
    "task_schema",
    {
      description:
        "Get the full schema/documentation for a specific Kestra task class. Returns docs, properties table, examples, and outputs. Use the full class name like 'io.kestra.plugin.core.log.Log'.",
      inputSchema: {
        cls: z
          .string()
          .describe("Full class name (e.g. 'io.kestra.plugin.core.log.Log')"),
        all: z
          .boolean()
          .optional()
          .default(false)
          .describe("Include all properties including inherited ones (default: false)"),
      },
    },
    async ({ cls, all }) => {
      try {
        const data = await kestraFetch<SchemaResponse>(
          `/v1/plugins/definitions/${cls}`,
          { all: all ? "true" : undefined }
        );

        const sections: string[] = [];
        const container = data.schema?.properties;

        // Title & description from markdown frontmatter or schema
        const title = container?.title ?? cls;
        sections.push(`# ${title}`);

        // Use markdown if available, strip frontmatter and icons
        if (data.markdown) {
          const cleaned = stripMarkdownFrontmatter(data.markdown);
          if (cleaned.length > 0) {
            sections.push(cleaned);
          }
        } else if (container?.description) {
          sections.push(stripHtml(container.description));
        }

        // Properties table
        const props = container?.properties;
        if (props) {
          const propsTable = formatProperties(props, container?.required);
          if (propsTable) {
            sections.push(`## Properties\n\n${propsTable}`);
          }
        }

        // Examples
        const examples = container?.$examples;
        if (examples?.length) {
          sections.push("## Examples\n");
          for (const ex of examples) {
            const lang = ex.lang ?? "yaml";
            if (ex.title) sections.push(`### ${ex.title}`);
            sections.push("```" + lang + "\n" + ex.code + "\n```");
          }
        }

        // Outputs
        const outputs = data.schema?.outputs;
        if (outputs?.properties && Object.keys(outputs.properties).length > 0) {
          const outputTable = formatProperties(outputs.properties, outputs.required);
          if (outputTable) {
            sections.push(`## Outputs\n\n${outputTable}`);
          }
        }

        return textResult(sections.join("\n\n"));
      } catch (e) {
        if (e instanceof KestraApiError && e.status === 404) {
          return errorResult(
            `Task class "${cls}" not found. Make sure you use the full class name (e.g. io.kestra.plugin.core.log.Log). Use search or plugin_tasks to find the correct class name.`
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

function stripMarkdownFrontmatter(md: string): string {
  // Remove YAML frontmatter
  let text = md.replace(/^---[\s\S]*?---\n*/m, "");
  // Remove HTML tags (img, span, h1, div, style attributes, etc.)
  text = text.replace(/<[^>]+>/g, "");
  // Collapse multiple blank lines
  text = text.replace(/\n{3,}/g, "\n\n");
  return text.trim();
}

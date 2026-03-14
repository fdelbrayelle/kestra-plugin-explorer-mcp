import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerListPlugins } from "./tools/list.js";
import { registerSearch } from "./tools/search.js";
import { registerPluginTasks } from "./tools/tasks.js";
import { registerTaskSchema } from "./tools/schema.js";
import { registerBlueprints } from "./tools/blueprints.js";
import { registerVersions } from "./tools/versions.js";

const server = new McpServer({
  name: "kestra-plugin-explorer",
  version: "0.1.0",
});

registerListPlugins(server);
registerSearch(server);
registerPluginTasks(server);
registerTaskSchema(server);
registerBlueprints(server);
registerVersions(server);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Kestra Plugin Explorer MCP server running");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});

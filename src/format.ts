export function stripHtml(s: string): string {
  return s.replace(/<[^>]+>/g, "");
}

export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max - 3) + "...";
}

interface SchemaProperty {
  title?: string;
  type?: string | string[];
  description?: string;
  default?: unknown;
  required?: boolean;
  $required?: boolean;
  enum?: string[];
  items?: { type?: string };
  oneOf?: { type?: string; $ref?: string }[];
}

export function formatProperties(
  properties: Record<string, SchemaProperty> | undefined,
  required?: string[]
): string {
  if (!properties || Object.keys(properties).length === 0) return "";

  const requiredSet = new Set(required ?? []);
  const lines: string[] = ["| Name | Type | Required | Default | Description |", "| --- | --- | --- | --- | --- |"];

  for (const [name, prop] of Object.entries(properties)) {
    if (name.startsWith("$") || name === "type") continue;
    let type = Array.isArray(prop.type) ? prop.type.join(" | ") : (prop.type ?? "object");
    if (prop.enum) type = prop.enum.join(" | ");
    if (prop.items?.type) type = `${prop.items.type}[]`;
    const isRequired = requiredSet.has(name) || prop.required || prop.$required ? "Yes" : "No";
    const def = prop.default !== undefined ? String(prop.default) : "-";
    const desc = truncate(stripHtml(prop.description ?? "-"), 120).replace(/\|/g, "\\|").replace(/\n/g, " ");
    lines.push(`| ${name} | ${type} | ${isRequired} | ${def} | ${desc} |`);
  }

  return lines.join("\n");
}

export function textResult(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

export function errorResult(text: string) {
  return { content: [{ type: "text" as const, text }], isError: true };
}

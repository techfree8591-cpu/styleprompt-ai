import { logEvent } from "./logger";
import { trackEvent } from "./analytics";
import type { StyleAnalysis, StyleComparison } from "../types";

function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function analysisToTxt(a: StyleAnalysis): string {
  return [
    `STYLE: ${a.style_name}`,
    `CATEGORY: ${a.style_category}`,
    `CONFIDENCE: ${Math.round(a.confidence_score * 100)}%`,
    "",
    "SUMMARY",
    a.style_summary,
    "",
    "STYLE DNA",
    `Palette: ${a.style_dna.color_palette.join(", ")}`,
    `Mood: ${a.style_dna.mood.join(", ")}`,
    `Lighting: ${a.style_dna.lighting}`,
    `Composition: ${a.style_dna.composition}`,
    `Camera: ${a.style_dna.camera}`,
    `Typography: ${a.style_dna.typography || "—"}`,
    `Textures: ${a.style_dna.textures.join(", ") || "—"}`,
    `Visual effects: ${a.style_dna.visual_effects.join(", ") || "—"}`,
    `Art movement: ${a.style_dna.art_movement || "—"}`,
    `Design language: ${a.style_dna.design_language || "—"}`,
    "",
    "PROMPT",
    a.generated_prompt,
    "",
    "NEGATIVE PROMPT",
    a.negative_prompt,
    ...(a.model_prompts
      ? [
          "",
          "MODEL PROMPTS",
          `Midjourney:\n${a.model_prompts.midjourney}`,
          `FLUX:\n${a.model_prompts.flux}`,
          `Ideogram:\n${a.model_prompts.ideogram}`,
          `GPT / Gemini:\n${a.model_prompts.gpt_image}`,
        ]
      : []),
    "",
  ].join("\n");
}

export function analysisToMarkdown(a: StyleAnalysis): string {
  const li = (xs: string[]) => (xs.length ? xs.map((x) => `- ${x}`).join("\n") : "—");
  return [
    `# ${a.style_name}`,
    "",
    `**Category:** ${a.style_category} · **Confidence:** ${Math.round(a.confidence_score * 100)}% · **AI:** ${a.ai_provider}`,
    "",
    a.style_summary,
    "",
    "## Style DNA",
    "",
    `- **Palette:** ${a.style_dna.color_palette.join(", ")}`,
    `- **Mood:** ${a.style_dna.mood.join(", ")}`,
    `- **Lighting:** ${a.style_dna.lighting}`,
    `- **Composition:** ${a.style_dna.composition}`,
    `- **Camera:** ${a.style_dna.camera}`,
    `- **Typography:** ${a.style_dna.typography || "—"}`,
    `- **Art movement:** ${a.style_dna.art_movement || "—"}`,
    `- **Design language:** ${a.style_dna.design_language || "—"}`,
    "",
    "### Textures",
    li(a.style_dna.textures),
    "",
    "### Visual effects",
    li(a.style_dna.visual_effects),
    "",
    "## Generation Prompt",
    "",
    "```",
    a.generated_prompt,
    "```",
    "",
    "## Negative Prompt",
    "",
    "```",
    a.negative_prompt,
    "```",
    ...(a.model_prompts
      ? [
          "",
          "## Model Prompts",
          "",
          `### Midjourney\n\n${a.model_prompts.midjourney}`,
          `### FLUX\n\n${a.model_prompts.flux}`,
          `### Ideogram\n\n${a.model_prompts.ideogram}`,
          `### GPT / Gemini\n\n${a.model_prompts.gpt_image}`,
        ]
      : []),
    "",
  ].join("\n");
}

export function analysisToJson(a: StyleAnalysis): string {
  return JSON.stringify(a, null, 2);
}

export type ExportFormat = "txt" | "md" | "json";

function comparisonName(c: StyleComparison): string {
  return `${c.style_a.style_name} vs ${c.style_b.style_name}`;
}

export function comparisonToTxt(c: StyleComparison): string {
  const lines = [
    `COMPARISON: ${comparisonName(c)}`,
    `SIMILARITY: ${Math.round(c.similarity_score)}%`,
    `AI: ${c.ai_provider}`,
    "",
    "SUMMARY",
    c.ai_summary,
    "",
    "DIMENSIONS",
  ];
  for (const d of c.dimensions) {
    lines.push(
      `${d.label} — ${d.similar ? "similar" : "different"}`,
      `  A: ${d.value_a || "—"}`,
      `  B: ${d.value_b || "—"}`,
      d.note ? `  Note: ${d.note}` : "",
    );
  }
  lines.push(
    "",
    "STYLE A",
    `  Name: ${c.style_a.style_name}`,
    `  Category: ${c.style_a.style_category}`,
    `  ${c.style_a.style_summary}`,
    "",
    "STYLE B",
    `  Name: ${c.style_b.style_name}`,
    `  Category: ${c.style_b.style_category}`,
    `  ${c.style_b.style_summary}`,
    "",
    "MERGED PROMPT",
    c.merged_prompt,
    "",
    "NEGATIVE PROMPT",
    c.negative_prompt,
    "",
  );
  return lines.join("\n");
}

export function comparisonToMarkdown(c: StyleComparison): string {
  const rows = c.dimensions
    .map(
      (d) =>
        `| ${d.label} | ${d.value_a || "—"} | ${d.value_b || "—"} | ${d.similar ? "✅ Similar" : "❌ Different"} | ${d.note} |`,
    )
    .join("\n");
  return [
    `# ${comparisonName(c)}`,
    "",
    `**Overall similarity: ${Math.round(c.similarity_score)}%** · AI: ${c.ai_provider}`,
    "",
    "## Summary",
    c.ai_summary,
    "",
    "## Dimension comparison",
    "",
    "| Dimension | Style A | Style B | Verdict | Note |",
    "| --- | --- | --- | --- | --- |",
    rows,
    "",
    "## Style A",
    "",
    `**${c.style_a.style_name}** — ${c.style_a.style_category}`,
    "",
    c.style_a.style_summary,
    "",
    "## Style B",
    "",
    `**${c.style_b.style_name}** — ${c.style_b.style_category}`,
    "",
    c.style_b.style_summary,
    "",
    "## Merged prompt",
    "",
    "```",
    c.merged_prompt,
    "```",
    "",
    "## Negative prompt",
    "",
    "```",
    c.negative_prompt,
    "```",
    "",
  ].join("\n");
}

export function comparisonToJson(c: StyleComparison): string {
  return JSON.stringify(c, null, 2);
}

export function exportComparison(c: StyleComparison, format: ExportFormat): void {
  logEvent("info", "export", { kind: "comparison", format, name: comparisonName(c) });
  trackEvent("export", { kind: "comparison", format });
  const slug =
    comparisonName(c)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "style-comparison";
  switch (format) {
    case "txt":
      download(`${slug}.txt`, comparisonToTxt(c), "text/plain;charset=utf-8");
      break;
    case "md":
      download(`${slug}.md`, comparisonToMarkdown(c), "text/markdown;charset=utf-8");
      break;
    case "json":
      download(`${slug}.json`, comparisonToJson(c), "application/json;charset=utf-8");
      break;
  }
}

export function exportAnalysis(a: StyleAnalysis, format: ExportFormat): void {
  logEvent("info", "export", { kind: "analysis", format, name: a.style_name });
  trackEvent("export", { kind: "analysis", format });
  const slug = a.style_name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "style";
  switch (format) {
    case "txt":
      download(`${slug}.txt`, analysisToTxt(a), "text/plain;charset=utf-8");
      break;
    case "md":
      download(`${slug}.md`, analysisToMarkdown(a), "text/markdown;charset=utf-8");
      break;
    case "json":
      download(`${slug}.json`, analysisToJson(a), "application/json;charset=utf-8");
      break;
  }
}

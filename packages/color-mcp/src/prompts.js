/**
 * MCP prompts for templet-color-mcp.
 *
 * Prompts are user-invokable recipes (slash commands in most clients). They do
 * not compute anything themselves; they tell the agent which tools to call, in
 * which order, and which gates to enforce — the same contract as AGENTS.md.
 */
import { z } from "zod";

const user = (text) => ({ role: "user", content: { type: "text", text } });

export function registerPrompts(server, { presets }) {
  const presetIds = presets.map((preset) => preset.id).join(", ");

  server.registerPrompt(
    "design_palette",
    {
      title: "Design a colour palette",
      description: "Turn a design brief into a contrast-safe theme and ready-to-paste CSS variables.",
      argsSchema: {
        brief: z.string().describe("What are we designing? e.g. 'coffee shop landing page, warm and cozy'."),
        mode: z.string().optional().describe("light or dark (optional)."),
        format: z.string().optional().describe("css, scss, tailwind, tokens or all (default css)."),
      },
    },
    ({ brief, mode, format }) => ({
      description: `Palette for: ${brief}`,
      messages: [
        user(
          [
            `Design a colour palette for this brief: "${brief}".`,
            mode ? `Requested mode: ${mode}.` : "Pick light or dark mode from the brief; default to the preset's mode.",
            "",
            "Use the templet-color tools; never invent hex values.",
            `1. Call recommend_palette with {"brief": ${JSON.stringify(brief)}${mode ? `, "mode": "${mode}"` : ""}}. Read matched, tags, tokens and alternatives.`,
            `   If the user wants curated 4-colour palettes (Color Hunt style) or the match is weak, call browse_colorhunt (filter by tags from list_colorhunt_tags) and pass the chosen palette_code, or call list_presets. Available presets: ${presetIds}.`,
            `2. Call generate_theme with the same arguments and {"format": "${format || "css"}"}.`,
            "3. Check gatesPass in the summary. Gates: body text ≥ 7:1 (never < 4.5), primary/muted text ≥ 4.5, accent and UI borders ≥ 3.",
            "   If any gate fails, call check_contrast on that pair and use suggestion.hex, then report the trade-off.",
            "4. Reply with: the chosen preset and why (1–2 sentences), the token table for the default mode, the contrast ratios, and the code block.",
          ].join("\n"),
        ),
      ],
    }),
  );

  server.registerPrompt(
    "design_system",
    {
      title: "Compose a mini design system",
      description: "Colour first, then icons: palette + contrast gates + brand icons + export, using both Templet servers.",
      argsSchema: {
        brief: z.string().describe("Product and mood, e.g. 'developer dashboard for a Postgres SaaS, dark'."),
        stack: z.string().optional().describe("Comma-separated brands or intent tags to show as icons, e.g. 'postgres, redis, docker' or 'payment'."),
        usage: z.string().optional().describe("Where icons appear: ui (mono), marketing (color) or header (wordmark)."),
      },
    },
    ({ brief, stack, usage }) => {
      const style = usage === "marketing" ? "color" : usage === "header" ? "wordmark" : "mono";
      return {
        description: `Design system for: ${brief}`,
        messages: [
          user(
            [
              `Build a small design system for: "${brief}".`,
              "",
              "Colour (templet-color):",
              `1. recommend_palette {"brief": ${JSON.stringify(brief)}} → note matched preset, mode and tokens.`,
              "2. generate_theme with the same brief and format \"css\" → this is the source of truth for colours.",
              "3. Enforce gates from the summary (text ≥ 7, primary/muted ≥ 4.5, accent/borders ≥ 3). Fix failures with check_contrast.",
              "",
              "Icons (templet-icon):",
              stack
                ? `4. For each of [${stack}]: if it is an intent tag (database, cloud, auth, payment, social, devops, frontend, backend, ai, testing…) call recommend_icons, otherwise get_brand. Use style "${style}".`
                : `4. Infer 3–6 relevant brands or intent tags from the brief, then call recommend_icons / get_brand with style "${style}".`,
              "5. If a brand repeats across the page, call get_brand_kit once and reuse the same variant.",
              "6. Read license and attributionRequired for every icon; fa6-brands (CC-BY-4.0) needs attribution.",
              "   Wordmarks only at ≥ 120 px wide; never at 16–24 px.",
              "",
              "Reply using the output contract from skills/design-system/SKILL.md: theme tokens, contrast ratios, icon list (brand, collection, name, style, license), attribution list, then the CSS block.",
            ].join("\n"),
          ),
        ],
      };
    },
  );

  server.registerPrompt(
    "fix_contrast",
    {
      title: "Fix a contrast problem",
      description: "Check a foreground/background pair against the right WCAG gate and propose the nearest passing colour.",
      argsSchema: {
        foreground: z.string().describe("Foreground hex, e.g. #9aa0a6."),
        background: z.string().describe("Background hex, e.g. #ffffff."),
        use: z.string().optional().describe("body (≥ 7), text (≥ 4.5) or large/ui (≥ 3). Default text."),
      },
    },
    ({ foreground, background, use }) => {
      const target = use === "body" ? 7 : use === "large" || use === "ui" ? 3 : 4.5;
      return {
        description: `Contrast fix for ${foreground} on ${background}`,
        messages: [
          user(
            [
              `Check ${foreground} on ${background} for ${use || "text"} use (target ${target}:1).`,
              `1. Call check_contrast {"foreground": "${foreground}", "background": "${background}", "target": ${target}}.`,
              "2. If pass is false, propose suggestion.hex and show its ratio. Keep the hue; only lightness should change.",
              "3. If the colour is a brand colour, keep it for large surfaces and use the suggestion for text; state the trade-off.",
            ].join("\n"),
          ),
        ],
      };
    },
  );
}

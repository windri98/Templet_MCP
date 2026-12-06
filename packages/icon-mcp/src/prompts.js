/**
 * MCP prompts for templet-icon-mcp.
 *
 * Recipes that tell the agent which icon tools to call and which rules from
 * AGENTS.md to follow (style choice, wordmark size, licences).
 */
import { z } from "zod";

const user = (text) => ({ role: "user", content: { type: "text", text } });

const STYLE_FOR_USAGE = { ui: "mono", marketing: "color", header: "wordmark" };

export function registerPrompts(server, { tags }) {
  const tagList = tags.join(", ");

  server.registerPrompt(
    "pick_stack_icons",
    {
      title: "Pick icons for a tech stack",
      description: "Resolve brands or intent tags to real icons with the right style and licence info.",
      argsSchema: {
        stack: z.string().describe("Comma-separated brands or intent tags, e.g. 'postgres, redis, docker' or 'payment, auth'."),
        usage: z.string().optional().describe("ui (mono, default), marketing (color) or header (wordmark)."),
      },
    },
    ({ stack, usage }) => {
      const style = STYLE_FOR_USAGE[usage] || "mono";
      return {
        description: `Icons for: ${stack}`,
        messages: [
          user(
            [
              `Pick icons for: ${stack}. Usage: ${usage || "ui"} → style "${style}".`,
              "",
              "Use the templet-icon tools; never invent icon names or file paths.",
              `1. Split the list. Items that are intent tags (${tagList}) → recommend_icons {"intent": <tag>, "style": "${style}"}.`,
              `   Everything else is a brand → get_brand {"brand": <name>, "style": "${style}"} (aliases like postgres, k8s, vscode work).`,
              "2. If a brand is not found, try search_icons; if still missing, say so instead of guessing.",
              "3. If get_brand reports tooLarge, use one of lighterAlternatives or reference the file path.",
              "4. Style rules: mono for UI chrome (inherits currentColor), color for marketing/logo walls, wordmark only at ≥ 120 px wide.",
              "5. Report a table: brand, collection, name, style, license, attributionRequired. fa6-brands (CC-BY-4.0) needs attribution.",
              "6. If the user wants code, call build_sprite once per collection instead of many get_icon calls.",
            ].join("\n"),
          ),
        ],
      };
    },
  );

  server.registerPrompt(
    "logo_wall",
    {
      title: "Build a logo wall",
      description: "Consistent full-colour logos for an 'integrations' or 'trusted by' section.",
      argsSchema: {
        brands: z.string().describe("Comma-separated brand names, e.g. 'stripe, github, slack, notion'."),
        background: z.string().optional().describe("light or dark page background (default light)."),
      },
    },
    ({ brands, background }) => ({
      description: `Logo wall: ${brands}`,
      messages: [
        user(
          [
            `Build a logo wall for: ${brands} on a ${background || "light"} background.`,
            "1. For each brand call get_brand_kit {\"brand\": <name>, \"style\": \"color\"}.",
            `2. Prefer groups.color; on a ${background || "light"} background prefer the ${background === "dark" ? "light" : "dark"} variant when the colour logo would disappear.`,
            "3. Keep every logo from the same pack where possible so stroke weight and padding match.",
            "4. Use wordmarks only if each tile is ≥ 120 px wide.",
            "5. Return the chosen collection/name per brand, licences, attribution list, then a build_sprite call per collection.",
          ].join("\n"),
        ),
      ],
    }),
  );
}

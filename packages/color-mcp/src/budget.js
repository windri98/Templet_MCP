/**
 * Output budget helpers.
 *
 * MCP tool results land straight in an agent's context window, so every
 * response is kept under a character budget (≈ 4 chars per token):
 *   - JSON lists are trimmed to fit and report `truncated` + `nextOffset`.
 *   - Long text (code, templates) is paged at line boundaries; a second
 *     content item carries `{ truncated, nextOffset, totalChars }`.
 *
 * Default budget: 24 000 chars (~6k tokens). Override per call with
 * `max_chars`, or globally with TEMPLET_OUTPUT_BUDGET.
 */
import { z } from "zod";

export const DEFAULT_BUDGET = Math.max(2000, Number(process.env.TEMPLET_OUTPUT_BUDGET) || 24000);
export const MAX_BUDGET = 200000;

export const budgetParam = z
  .number()
  .int()
  .min(1000)
  .max(MAX_BUDGET)
  .optional()
  .describe(`Response size budget in characters (default ${DEFAULT_BUDGET}, ~4 chars per token).`);

export function resolveBudget(maxChars) {
  return Math.min(MAX_BUDGET, Math.max(1000, Number(maxChars) || DEFAULT_BUDGET));
}

/** Serialise JSON: pretty when it fits the budget, compact otherwise. */
export function serialise(value, budget = DEFAULT_BUDGET) {
  const pretty = JSON.stringify(value, null, 2);
  return pretty.length <= budget ? pretty : JSON.stringify(value);
}

export function jsonResult(value, budget = DEFAULT_BUDGET) {
  return { content: [{ type: "text", text: serialise(value, budget) }] };
}

/**
 * Trim `payload[key]` (an array) so the compact JSON fits `budget`.
 * Adds `returned`, `truncated` and, when trimmed, `nextOffset` and a hint.
 */
export function fitList(payload, key, { budget = DEFAULT_BUDGET, offset = 0 } = {}) {
  const items = payload[key] || [];
  const build = (n) => {
    const truncated = n < items.length;
    return {
      ...payload,
      returned: n,
      truncated,
      ...(truncated
        ? {
            nextOffset: offset + n,
            budget: { maxChars: budget, hint: "Response trimmed to fit the budget. Call again with offset=nextOffset, a smaller limit, or a larger max_chars." },
          }
        : {}),
      [key]: items.slice(0, n),
    };
  };
  const size = (n) => JSON.stringify(build(n)).length;
  if (size(items.length) <= budget) return build(items.length);
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (size(mid) <= budget) lo = mid;
    else hi = mid - 1;
  }
  return build(Math.max(lo, Math.min(1, items.length)));
}

/** Page a long text at line boundaries. Returns an MCP tool result. */
export function textPage(body, { offset = 0, budget = DEFAULT_BUDGET } = {}) {
  const total = body.length;
  const start = Math.max(0, Math.min(offset, total));
  if (start === 0 && total <= budget) return { content: [{ type: "text", text: body }] };
  let end = Math.min(total, start + budget);
  if (end < total) {
    const newline = body.lastIndexOf("\n", end);
    if (newline > start) end = newline + 1;
  }
  const truncated = end < total;
  const meta = {
    truncated,
    offset: start,
    nextOffset: truncated ? end : null,
    returnedChars: end - start,
    totalChars: total,
    hint: truncated ? "Text was paged to fit the budget. Call again with offset=nextOffset to continue, or pass a larger max_chars." : "End of text.",
  };
  return {
    content: [
      { type: "text", text: body.slice(start, end) },
      { type: "text", text: JSON.stringify(meta) },
    ],
  };
}

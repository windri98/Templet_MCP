/**
 * Generic icon wrapper.
 *
 * `svg` is the raw markup returned by the icon-mcp `get_icon` tool. Prefer the
 * `jsx` format when you want to paste a real element into a component; this
 * wrapper is handy when the SVG arrives at runtime (for example from an API).
 */
export function Icon({ svg, size = 24, title, className = "", color = "currentColor" }) {
  return (
    <span
      role="img"
      aria-label={title}
      className={className}
      style={{ display: "inline-flex", width: size, height: size, color }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

// Example:
// const github = await mcp.call("get_icon", {
//   collection: "simple-icons",
//   name: "github",
//   format: "svg",
// });
// <Icon svg={github} title="GitHub" size={32} />

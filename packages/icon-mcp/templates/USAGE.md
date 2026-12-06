# icon-mcp usage

All tools return text. `get_icon` and `build_sprite` return raw SVG; the rest
return JSON.

## Discover

```json
{ "tool": "list_brand_packs" }
```

```json
{ "tool": "list_collections", "arguments": { "category": "Logos", "limit": 20 } }
```

`local: true` means the pack is already on disk. Add another pack with:

```bash
node scripts/sync-icons.mjs <prefix>
```

## Search

```json
{ "tool": "search_icons", "arguments": { "query": "docker", "limit": 10 } }
```

```json
{ "tool": "search_icons", "arguments": { "query": "react", "collection": "devicon" } }
```

## Fetch one icon

```json
{ "tool": "get_icon", "arguments": { "collection": "simple-icons", "name": "github", "format": "svg" } }
```

Formats:

- `svg` — raw `<svg>` markup
- `datauri` — `data:image/svg+xml;base64,…` for `<img src>` or CSS
- `jsx` — JSX-ready markup (camel-cased attributes, self-closing tags)

## Brand resolver

```json
{ "tool": "get_brand", "arguments": { "brand": "visual studio code" } }
```

It tries `simple-icons`, `logos`, `cib`, `fa6-brands`, `skill-icons` and
`devicon`, and returns the best match plus alternatives such as
`devicon/visualstudio-plain` or `skill-icons/vscode-dark`.

## Sprite

```json
{
  "tool": "build_sprite",
  "arguments": {
    "collection": "simple-icons",
    "names": ["github", "figma", "docker"]
  }
}
```

Paste the result once in your document, then use:

```html
<svg width="24" height="24"><use href="#simple-icons-github"></use></svg>
```

## Licence reminder

Each pack keeps its own licence. Check `data/brands/<prefix>/index.json` and
`docs/SOURCES.md` before redistributing icons. Font Awesome Brands is CC-BY-4.0
and requires attribution.

# gnoweb Render(), Interactive Links, and CSP-Safe SVGs

## 1. Subpath Routing in `Render(path string) string`
Every `r/` realm should expose a crisp `Render(path string) string` supporting clean subpath views:
```go
func Render(path string) string {
    clean := strings.Trim(path, "/")
    if clean == "" {
        return renderHome()
    }
    if strings.HasPrefix(clean, "item/") {
        idStr := strings.TrimPrefix(clean, "item/")
        return renderItem(idStr)
    }
    return "# Not Found\n\nReturn to [Home](/r/namespace/app)."
}
```
Use `:subpath` relative links inside Markdown (`[View Details](:item/1)`) so `gnoweb` navigates smoothly regardless of host (`onyx.testnets.gno.land` vs `localhost:8888`).

## 2. Interactive 1-Click Action Links in `gnoweb`
- Built-in `gnoweb` action links work with zero external dependencies:
  `[+ Create Entry](?help&__func=CreateEntry)`
- When a realm wants pre-filled transaction links with `gno.land/p/moul/txlink` (verify availability on Onyx if used), import `gno.land/p/moul/txlink` and call `txlink.Call("CreateEntry", "arg", value)`. Prefer `?help&__func=...` when maximizing self-contained compilation in isolated sandboxes unless `txlink` is explicitly requested.

## 3. CSP-Safe Base64 SVG Diagrams & Status Badges
`gnoweb` enforces Content Security Policy rules that block raw inline `<script>` or `<svg>` tags in some renderers. Always encode SVG markup via `"encoding/base64"` into a Markdown image:
```go
svg := `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="28" viewBox="0 0 200 28">` +
    `<rect width="200" height="28" rx="6" fill="#0f172a"/>` +
    `<text x="100" y="18" fill="#34d399" font-family="monospace" font-size="12" text-anchor="middle">ACTIVE</text>` +
    `</svg>`
encoded := base64.StdEncoding.EncodeToString([]byte(svg))
mdImage := "![Status](data:image/svg+xml;base64," + encoded + ")"
```
Always XML-escape dynamic text (`&`, `<`, `>`, `"`, `'`) before interpolating into SVG strings!

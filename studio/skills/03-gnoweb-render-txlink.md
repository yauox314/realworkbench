---
id: gnoweb-render-txlink
title: gnoweb Render(), Actions & CSP-Safe SVGs
version: 2.0.0
layer: auto
priority: 85
chains: onyx-1, gno-0.9
axis: primitive
tags: ui, gnoweb, render, svg, dashboard
requires: 
excludes: 
summary: Subpath routing, 1-click ?help&__func= transaction links, and CSP-safe base64 SVG banners/charts.
triggers: ui, render, page, dashboard, table, chart, badge, svg, card, profile, board, guestbook, blog, shop, ticket, poll, gallery, button, link, 화면, 대시보드, 차트, 미리보기
---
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
    return "# Not Found\n\nReturn to [Home](:)."
}
```
Use `:subpath` relative links inside Markdown (`[View Details](:item/1)`) so `gnoweb` navigates smoothly regardless of host (`onyx.testnets.gno.land` vs Studio Live Preview).

## 2. Interactive 1-Click Action Links in `gnoweb`
- Built-in `gnoweb` action links work with zero external imports:
  `[+ Create Entry](?help&__func=CreateEntry)`
- Group key CTAs near the top of `Render("")` on a single clean action bar (`[+ Post Note](?help&__func=PostNote) · [Approve](?help&__func=Approve)`).
- Only use `gno.land/p/moul/txlink` when the user specifically asks for pre-filled argument links and it is verified available; `?help&__func=...` compiles everywhere with zero dependencies.

## 3. CSP-Safe Base64 SVG Diagrams & KPI Banners
`gnoweb` enforces strict Content Security Policy rules that block raw inline `<script>` or `<svg>` tags in several renderers. Always encode SVG markup via `"encoding/base64"` into a Markdown image:
```go
func escapeXML(s string) string {
    s = strings.ReplaceAll(s, "&", "&amp;")
    s = strings.ReplaceAll(s, "<", "&lt;")
    s = strings.ReplaceAll(s, ">", "&gt;")
    s = strings.ReplaceAll(s, `"`, "&quot;")
    s = strings.ReplaceAll(s, "'", "&#39;")
    return s
}

func renderKPIBanner(title, metricLabel, metricVal string) string {
    svg := `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="72" viewBox="0 0 560 72">` +
        `<rect width="560" height="72" rx="10" fill="#0b1120" stroke="#1e293b"/>` +
        `<text x="20" y="30" fill="#38bdf8" font-family="sans-serif" font-size="13" font-weight="bold">` + escapeXML(title) + `</text>` +
        `<text x="20" y="52" fill="#94a3b8" font-family="monospace" font-size="12">` + escapeXML(metricLabel) + `</text>` +
        `<rect x="410" y="18" width="130" height="36" rx="8" fill="#064e3b" stroke="#10b981"/>` +
        `<text x="475" y="41" fill="#6ee7b7" font-family="monospace" font-size="14" font-weight="bold" text-anchor="middle">` + escapeXML(metricVal) + `</text>` +
        `</svg>`
    encoded := base64.StdEncoding.EncodeToString([]byte(svg))
    return "![Overview](data:image/svg+xml;base64," + encoded + ")"
}
```
Always XML-escape dynamic text before interpolating into SVG strings, and replace `|` with `/` inside Markdown table cells.

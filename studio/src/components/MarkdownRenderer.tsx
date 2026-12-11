"use client";

import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface MarkdownRendererProps {
  content: string;
  compact?: boolean;
}

/**
 * Custom URL sanitizer that permits standard web links, gnoweb relative action links,
 * and CSP-safe base64 SVG data URIs emitted by Gno realms while blocking scripts.
 */
function safeUrlTransform(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";

  if (
    trimmed.startsWith("data:image/svg+xml;base64,") ||
    trimmed.startsWith("data:image/png;base64,")
  ) {
    return trimmed;
  }

  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("mailto:") ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("?") ||
    trimmed.startsWith(":") ||
    trimmed.startsWith("#")
  ) {
    return trimmed;
  }

  return "";
}

export function MarkdownRenderer({ content, compact = false }: MarkdownRendererProps) {
  return (
    <div className={compact ? "space-y-2 text-xs leading-relaxed text-slate-200" : "space-y-3 text-sm leading-relaxed text-slate-200"}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeUrlTransform}
        components={{
          h1: ({ children }) => (
            <h1 className="border-b border-slate-800 pb-2 text-xl font-bold tracking-tight text-white">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-4 text-base font-semibold tracking-tight text-white">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-3 text-sm font-semibold text-slate-100">{children}</h3>
          ),
          p: ({ children }) => <p className="leading-relaxed text-slate-300">{children}</p>,
          a: ({ href, children }) => (
            <a
              href={href}
              target={href?.startsWith("http") ? "_blank" : undefined}
              rel={href?.startsWith("http") ? "noreferrer" : undefined}
              className="font-medium text-sky-400 underline decoration-sky-500/40 underline-offset-2 hover:text-sky-300"
            >
              {children}
            </a>
          ),
          ul: ({ children }) => (
            <ul className="list-disc space-y-1 pl-5 text-slate-300">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal space-y-1 pl-5 text-slate-300">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="rounded-r-lg border-l-2 border-sky-500/60 bg-slate-900/60 px-3 py-2 text-slate-300">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-3 border-slate-800" />,
          code: ({ className, children }) => {
            const isBlock = Boolean(className);
            if (isBlock) {
              return <code className="font-mono text-[11px] text-emerald-300">{children}</code>;
            }
            return (
              <code className="rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#060a12] p-3 font-mono text-[11px] text-slate-200">
              {children}
            </pre>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full border-collapse text-left text-xs">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-slate-800 bg-slate-900/90 text-slate-300">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-3 py-2 font-semibold text-slate-200">{children}</th>
          ),
          td: ({ children }) => (
            <td className="border-t border-slate-800/70 px-3 py-2 text-slate-300">{children}</td>
          ),
          img: ({ src, alt }) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src || ""}
              alt={alt || "Rendered badge"}
              className="my-1 inline-block max-w-full rounded"
            />
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

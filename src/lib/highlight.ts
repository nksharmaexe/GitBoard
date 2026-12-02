import hljs from "highlight.js/lib/core"
import typescript from "highlight.js/lib/languages/typescript"
import javascript from "highlight.js/lib/languages/javascript"
import xml from "highlight.js/lib/languages/xml"
import css from "highlight.js/lib/languages/css"
import scss from "highlight.js/lib/languages/scss"
import json from "highlight.js/lib/languages/json"
import yaml from "highlight.js/lib/languages/yaml"
import python from "highlight.js/lib/languages/python"
import go from "highlight.js/lib/languages/go"
import rust from "highlight.js/lib/languages/rust"
import java from "highlight.js/lib/languages/java"
import kotlin from "highlight.js/lib/languages/kotlin"
import swift from "highlight.js/lib/languages/swift"
import ruby from "highlight.js/lib/languages/ruby"
import php from "highlight.js/lib/languages/php"
import c from "highlight.js/lib/languages/c"
import cpp from "highlight.js/lib/languages/cpp"
import csharp from "highlight.js/lib/languages/csharp"
import bash from "highlight.js/lib/languages/bash"
import sql from "highlight.js/lib/languages/sql"
import markdown from "highlight.js/lib/languages/markdown"
import dockerfile from "highlight.js/lib/languages/dockerfile"
import graphql from "highlight.js/lib/languages/graphql"
import ini from "highlight.js/lib/languages/ini"

const LANGS = { typescript, javascript, xml, css, scss, json, yaml, python, go, rust, java, kotlin, swift, ruby, php, c, cpp, csharp, bash, sql, markdown, dockerfile, graphql, ini }
for (const [name, def] of Object.entries(LANGS)) hljs.registerLanguage(name, def)

const EXT: Record<string, string> = {
  ts: "typescript", tsx: "typescript", mts: "typescript", cts: "typescript",
  js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript",
  html: "xml", htm: "xml", xml: "xml", svg: "xml", vue: "xml", svelte: "xml",
  css: "css", scss: "scss", sass: "scss", less: "scss",
  json: "json", jsonc: "json", yml: "yaml", yaml: "yaml", toml: "ini", ini: "ini", env: "bash",
  py: "python", go: "go", rs: "rust", java: "java", kt: "kotlin", kts: "kotlin", swift: "swift",
  rb: "ruby", php: "php", c: "c", h: "c", cc: "cpp", cpp: "cpp", hpp: "cpp", cs: "csharp",
  sh: "bash", bash: "bash", zsh: "bash", sql: "sql", md: "markdown", mdx: "markdown",
  graphql: "graphql", gql: "graphql",
}
const ALIAS: Record<string, string> = { ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", py: "python", rb: "ruby", sh: "bash", shell: "bash", zsh: "bash", yml: "yaml", html: "xml", rs: "rust", kt: "kotlin", cs: "csharp", "c++": "cpp", diff: "" }

export function langFromPath(path: string | undefined): string | null {
  if (!path) return null
  const base = path.split("/").pop()!.toLowerCase()
  if (base === "dockerfile" || base.startsWith("dockerfile.")) return "dockerfile"
  if (base.startsWith(".env")) return "bash"
  const ext = base.includes(".") ? base.split(".").pop()! : ""
  return EXT[ext] ?? null
}
export function langFromFence(name: string | undefined): string | null {
  if (!name) return null
  const n = name.toLowerCase()
  const l = ALIAS[n] ?? n
  return l && hljs.getLanguage(l) ? l : null
}

const escape = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!)

/**
 * Highlights a block as a whole (so multi-line strings/comments colour correctly),
 * then splits the HTML back into per-line fragments, re-opening any spans that
 * were open across a line break. hljs escapes the source, so output is safe HTML.
 */
export function highlightLines(lines: string[], lang: string | null): string[] {
  if (!lang || !hljs.getLanguage(lang)) return lines.map(escape)
  let html: string
  try { html = hljs.highlight(lines.join("\n"), { language: lang, ignoreIllegals: true }).value } catch { return lines.map(escape) }
  const out: string[] = []
  const open: string[] = []
  let cur = ""
  const re = /(<span[^>]*>)|(<\/span>)|(\n)|([^<\n]+|<)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    if (m[1]) { open.push(m[1]); cur += m[1] }
    else if (m[2]) { open.pop(); cur += m[2] }
    else if (m[3]) { out.push(cur + "</span>".repeat(open.length)); cur = open.join("") }
    else cur += m[4]
  }
  out.push(cur + "</span>".repeat(open.length))
  return out
}

/** Remove the indentation shared by all non-blank lines (across every group passed in). */
export function dedent(...groups: string[][]): string[][] {
  let min = Infinity
  for (const g of groups) for (const l of g) {
    if (!l.trim()) continue
    min = Math.min(min, l.match(/^[ \t]*/)![0].length)
  }
  if (!isFinite(min) || min === 0) return groups
  return groups.map((g) => g.map((l) => l.slice(Math.min(min, l.match(/^[ \t]*/)![0].length))))
}

// Records the GitBoard demo: drives headless Chrome over CDP and saves screencast frames.
// usage: node record.mjs <url> <framesDir>
import { spawn } from "node:child_process"
import { mkdirSync, writeFileSync, rmSync } from "node:fs"

const [, , URL_, OUT] = process.argv
const W = 1280, H = 800, DSF = 2
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true })
const profile = OUT + "-profile"; rmSync(profile, { recursive: true, force: true })

const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--remote-debugging-port=9339", `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars",
  "--force-color-profile=srgb", `--force-device-scale-factor=${DSF}`, `--window-size=${W},${H}`, "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let ws
for (let i = 0; i < 50 && !ws; i++) {
  try {
    const list = await (await fetch("http://127.0.0.1:9339/json")).json()
    const page = list.find((t) => t.type === "page")
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl)
  } catch { await sleep(200) }
}
await new Promise((r) => ws.addEventListener("open", r))
let id = 0; const pending = new Map(); const frames = []
ws.addEventListener("message", (m) => {
  const msg = JSON.parse(m.data)
  if (msg.id && pending.has(msg.id)) { const { res, rej } = pending.get(msg.id); pending.delete(msg.id); msg.error ? rej(new Error(msg.error.message)) : res(msg.result) }
  if (msg.method === "Page.screencastFrame") {
    const { data, metadata, sessionId } = msg.params
    const f = `${OUT}/f${String(frames.length).padStart(5, "0")}.jpg`
    writeFileSync(f, Buffer.from(data, "base64"))
    frames.push({ f, t: metadata.timestamp })
    send("Page.screencastFrameAck", { sessionId })
  }
})
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })) })
const js = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result.value

await send("Page.enable"); await send("Runtime.enable")
await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DSF, mobile: false })
await send("Page.navigate", { url: URL_ })
await sleep(1500)

// overlay: cursor, click ripple, caption, end card
await js(`(() => {
  const s = document.createElement("style")
  s.textContent = \`
  #demo-cursor{position:fixed;left:0;top:0;width:22px;height:22px;z-index:2147483647;pointer-events:none;transition:transform .55s cubic-bezier(.4,0,.2,1);filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))}
  .demo-ripple{position:fixed;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;background:rgba(51,140,237,.35);z-index:2147483646;pointer-events:none;animation:demo-rip .5s ease-out forwards}
  @keyframes demo-rip{from{transform:scale(.3);opacity:1}to{transform:scale(1.6);opacity:0}}
  #demo-cap{position:fixed;left:50%;bottom:28px;transform:translate(-50%,12px);opacity:0;z-index:2147483645;pointer-events:none;background:#2563eb;color:#fff;font:600 17px/1.3 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;padding:12px 22px;border-radius:999px;box-shadow:0 8px 30px rgba(0,0,0,.25);transition:opacity .35s,transform .35s;white-space:nowrap;border:1px solid rgba(255,255,255,.25)}
  #demo-cap.on{opacity:1;transform:translate(-50%,0)}
  #demo-end{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:#0b0b0d;color:#fff;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;opacity:0;transition:opacity .6s}
  #demo-end.on{opacity:1}
  #demo-end h1{font-size:54px;font-weight:700;margin:0;letter-spacing:-.02em}
  #demo-end p{margin:0;font-size:22px;color:#a1a1aa}
  #demo-end .url{color:#84b9f3;font-weight:600;font-size:26px}
  \`
  document.head.appendChild(s)
  const c = document.createElement("div"); c.id = "demo-cursor"
  c.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2l15 10.5-6.6 1.2L9 20.5z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>'
  c.style.transform = "translate(900px,520px)"
  document.body.appendChild(c)
  const cap = document.createElement("div"); cap.id = "demo-cap"; document.body.appendChild(cap)
  window.__find = (text, root = document, sel = "button,a,[role=tab],[role=menuitem],label,input,h1,h2,div,span,li,p") => {
    const els = [...root.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && (e.innerText || e.value || e.getAttribute("aria-label") || "").trim().includes(text) })
    els.sort((a, b) => (a.innerText || "").length - (b.innerText || "").length)
    return els[0]
  }
})()`)

let cx = 900, cy = 520
const center = async (expr) => {
  const r = await js(`(() => { const e = ${expr}; if (!e) return null; e.scrollIntoView({block:"nearest",inline:"nearest"}); const r = e.getBoundingClientRect(); return [r.left + r.width/2, r.top + r.height/2] })()`)
  if (!r) throw new Error("not found: " + expr)
  return r
}
const move = async (x, y, ms = 650) => {
  await js(`(() => { const c = document.getElementById("demo-cursor"); c.style.transitionDuration = "${ms}ms"; c.style.transform = "translate(${x}px,${y}px)" })()`)
  cx = x; cy = y
  await sleep(ms)
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y })
}
const click = async (expr, { pause = 250, moveMs } = {}) => {
  const [x, y] = await center(expr)
  await move(x, y, moveMs)
  await sleep(pause)
  await js(`(() => { const r = document.createElement("div"); r.className = "demo-ripple"; r.style.left = "${x}px"; r.style.top = "${y}px"; document.body.appendChild(r); setTimeout(() => r.remove(), 600) })()`)
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 })
  await sleep(70)
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 })
}
const hover = async (expr, ms) => { const [x, y] = await center(expr); await move(x, y, ms) }
const type = async (text, delay = 55) => { for (const ch of text) { await send("Input.insertText", { text: ch }); await sleep(delay + Math.random() * 40) } }
const key = (k, code, vk, modifiers = 0) => send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers }).then(() => send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers }))
const caption = async (text) => {
  await js(`(() => { const c = document.getElementById("demo-cap"); c.classList.remove("on"); setTimeout(() => { c.textContent = ${JSON.stringify(text)}; ${text ? 'c.classList.add("on")' : ""} }, ${text ? 250 : 0}) })()`)
  await sleep(300)
}
const scrollTo = async (y, ms = 1200) => {
  await js(`(() => { const from = scrollY, to = ${typeof y === "number" ? y : y}, t0 = performance.now(); return new Promise((res) => { const step = (t) => { const p = Math.min(1, (t - t0) / ${ms}); const e = p < .5 ? 2*p*p : 1 - Math.pow(-2*p + 2, 2) / 2; scrollTo(0, from + (to - from) * e); p < 1 ? requestAnimationFrame(step) : res() }; requestAnimationFrame(step) }) })()`)
}
const scrollToEl = async (expr, offset = 90, ms) => {
  const y = await js(`(() => { const e = ${expr}; return e ? e.getBoundingClientRect().top + scrollY - ${offset} : scrollY })()`)
  await scrollTo(y, ms)
}
const F = (text, root = "document", sel) => `__find(${JSON.stringify(text)}, ${root}${sel ? ", " + JSON.stringify(sel) : ""})`
const thread = (tid) => `document.querySelector('[data-thread="${tid}"]')`

await send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: W * DSF, maxHeight: H * DSF, everyNthFrame: 1 })
await sleep(600)

try {
  // 1. sign in
  await caption("GitBoard: your GitHub work on one page")
  await sleep(1800)
  await click(`document.querySelector("input[type=password]")`)
  await type("ghp_demo_token_1234", 45)
  await sleep(300)
  await caption("Paste a token. It never leaves your browser.")
  await sleep(1200)
  await click(F("Load my dashboard", "document", "button"))
  await sleep(1800)

  // 2. overview
  await caption("Everything waiting on you, at a glance")
  await hover(F("Review requests", "document", "div"), 700)
  await sleep(500)
  await hover(F("Unresolved feedback", "document", "div"), 600)
  await sleep(500)
  await hover(F("Persist cart across sessions", "document", "a"), 800)
  await sleep(1400)
  await caption("Your year of contributions")
  await scrollToEl(F("Contributions", "document", "[data-slot=card-title]"), 80, 1400)
  await move(700, 420, 700)
  await sleep(2000)
  await scrollTo(0, 1000)
  await sleep(300)

  // 3. review feedback
  await click(F("Review feedback", "document", "[role=tab]"))
  await caption("Every unresolved review comment, blockers first")
  await sleep(2200)
  await scrollToEl(thread("t2"), 120, 1300)
  await caption("Suggested changes shown as real diffs")
  await hover(`${thread("t2")}.querySelector(".code")`, 700)
  await sleep(1600)

  // 4. reply & resolve
  await caption("Reply and resolve without opening GitHub")
  await click(F("Reply", thread("t2"), "button"))
  await sleep(400)
  await type("Good catch, switched it to a const.", 42)
  await sleep(500)
  await click(F("Reply & resolve", thread("t2"), "button"))
  await sleep(1300)
  await hover(F("Unresolve", thread("t2"), "button"), 700)
  await sleep(1800)
  await scrollTo(0, 900)

  // 5. merge conflicts
  await click(F("Pull requests", "document", "[role=tab]"))
  await sleep(1200)
  await caption("See exactly why a PR has merge conflicts")
  await click(F("Conflicts · view", "document", "button"))
  await sleep(2000)
  await scrollToEl(F("internal/router/router.go", "document", "span"), 140, 1400)
  await move(640, 430, 700)
  await sleep(1600)
  await caption("…who changed it, and the git commands to fix it")
  await scrollToEl(F("How to fix it locally", "document", "div"), 120, 1400)
  await sleep(2200)
  await scrollTo(0, 900)

  // 6. hide a PR
  await click(F("Overview", "document", "[role=tab]"))
  await sleep(900)
  await caption("Not important? Hide it until something changes")
  const row = `${F("Update README with setup steps", "document", "a")}.closest("li")`
  await hover(F("Update README with setup steps", "document", "a"), 700)
  await sleep(400)
  await click(`${row}.querySelector('[aria-label="Hide this PR"]')`)
  await sleep(700)
  await click(F("Until something changes", "document", "[role=menuitem]"))
  await sleep(900)
  await hover(F("1 hidden", "document", "button"), 700)
  await sleep(1600)

  // 7. inbox + dark mode
  await click(F("Inbox", "document", "[role=tab]"))
  await caption("Notifications, with mark as read")
  await sleep(2000)
  await caption("Light or dark, installable, works on your phone")
  await click(`document.querySelector('[aria-label="Toggle theme"]')`)
  await sleep(900)
  await click(F("Overview", "document", "[role=tab]"))
  await sleep(2400)
  await caption("")

  // 8. end card
  await js(`(() => { const e = document.createElement("div"); e.id = "demo-end"; e.innerHTML = \`${'<svg viewBox="0 0 512 512" width="110" height="110"><rect width="512" height="512" rx="115" fill="#18181b" stroke="#2a2a2e" stroke-width="8"/><path d="M366 170A136 136 0 1 0 392 266H272" fill="none" stroke="#338ced" stroke-width="56" stroke-linecap="round" stroke-linejoin="round"/><rect x="232" y="226" width="80" height="80" rx="20" fill="#84b9f3"/></svg><h1>GitBoard</h1><p>Free · no sign-up · runs in your browser</p><div class="url">usegitboard.vercel.app</div>'}\`; document.body.appendChild(e); requestAnimationFrame(() => requestAnimationFrame(() => e.classList.add("on"))) })()`)
  await sleep(3500)
} catch (e) {
  console.error("tour failed:", e.message)
}

await send("Page.stopScreencast")
await sleep(300)
// concat list: each frame lasts until the next one
const lines = ["ffconcat version 1.0"]
frames.forEach((fr, i) => {
  const d = i < frames.length - 1 ? Math.max(0.001, frames[i + 1].t - fr.t) : 1
  lines.push(`file '${fr.f}'`, `duration ${d.toFixed(4)}`)
})
lines.push(`file '${frames[frames.length - 1].f}'`)
writeFileSync(OUT + "/list.txt", lines.join("\n"))
console.log(`frames: ${frames.length}, seconds: ${(frames.at(-1).t - frames[0].t).toFixed(1)}`)
ws.close(); chrome.kill()
process.exit(0)

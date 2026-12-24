import { CLOSE_ICON_PATHS, PRESET_ICON_PATHS } from "@yourbot/theme/icons";
import { fetchConfig, type LauncherConfig } from "./config";
import { CSS } from "./styles";

/* Replaced at build time for production (cdn → api / app hosts); default: the script's own origin. */
declare const __YB_API__: string;
declare const __YB_APP__: string;

type Listener = (payload: unknown) => void;
export interface YourBotApi {
  open(): void;
  close(): void;
  toggle(): void;
  ask(text: string): void;
  setUserToken(token: string | null): void;
  on(event: "message" | "open" | "close" | "ready", cb: Listener): () => void;
  /** Remove the launcher, iframe and every listener (used by @yourbot/react on unmount). */
  destroy(): void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
function svg(paths: string[]): SVGSVGElement {
  const el = document.createElementNS(SVG_NS, "svg");
  el.setAttribute("viewBox", "0 0 24 24");
  el.setAttribute("fill", "none");
  el.setAttribute("stroke", "currentColor");
  el.setAttribute("stroke-width", "2");
  el.setAttribute("stroke-linecap", "round");
  el.setAttribute("stroke-linejoin", "round");
  el.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    el.appendChild(p);
  }
  return el;
}

export interface Options {
  key: string;
  apiBase: string;
  appBase: string;
  surface: string;
  userToken: string | null;
  openOnLoad: boolean;
  hideLauncher: boolean;
}

export function readOptions(script: HTMLScriptElement): Options | null {
  const d = script.dataset;
  if (!d.key) {
    console.error("[YourBot] Missing data-key on the widget script.");
    return null;
  }
  const own = new URL(script.src, location.href).origin;
  const api = typeof __YB_API__ === "string" && __YB_API__ ? __YB_API__ : own;
  const app = typeof __YB_APP__ === "string" && __YB_APP__ ? __YB_APP__ : own;
  return {
    key: d.key,
    apiBase: (d.api || api).replace(/\/$/, ""),
    appBase: (d.app || app).replace(/\/$/, ""),
    surface: d.surface || "web",
    userToken: d.userToken || null,
    openOnLoad: d.open === "true",
    hideLauncher: d.hideLauncher === "true",
  };
}

/** Mounts the launcher (from config, before any iframe) and wires the lazy chat iframe + JS API. */
export async function mount(opts: Options, win: Window = window): Promise<YourBotApi> {
  const listeners: Record<string, Listener[]> = {};
  const emit = (ev: string, payload?: unknown) => (listeners[ev] ?? []).forEach((cb) => cb(payload));
  const appOrigin = new URL(opts.appBase).origin;
  let token = opts.userToken;
  let isOpen = false;
  let ready = false;
  const queue: unknown[] = [];
  const cleanups: (() => void)[] = [];
  const listen = <K extends string>(target: EventTarget, type: K, fn: (e: never) => void) => {
    target.addEventListener(type, fn as EventListener);
    cleanups.push(() => target.removeEventListener(type, fn as EventListener));
  };

  const host = document.createElement("div");
  host.setAttribute("data-yourbot", "");
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = CSS;
  root.appendChild(style);
  document.body.appendChild(host);

  let cfg: LauncherConfig;
  try {
    cfg = await fetchConfig(opts.apiBase, opts.key);
  } catch {
    host.remove();
    throw new Error("YourBot: key or domain not allowed");
  }

  const wrap = document.createElement("div");
  wrap.className = `wrap ${cfg.position}`;
  wrap.style.bottom = `calc(${cfg.offset}px + env(safe-area-inset-bottom))`;
  if (opts.hideLauncher) wrap.style.display = "none";
  const label = document.createElement("span");
  label.className = "label";
  label.textContent = cfg.label;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn";
  btn.style.background = cfg.color;
  btn.style.color = cfg.fg;
  btn.setAttribute("aria-haspopup", "dialog");
  if (cfg.label) wrap.appendChild(label);
  wrap.appendChild(btn);
  root.appendChild(wrap);

  const drawIcon = () => {
    btn.textContent = "";
    btn.setAttribute("aria-label", isOpen ? "Close chat" : `Open chat with ${cfg.title}`);
    btn.setAttribute("aria-expanded", String(isOpen));
    label.style.visibility = isOpen ? "hidden" : "";
    if (isOpen) return void btn.appendChild(svg(CLOSE_ICON_PATHS));
    if (cfg.iconUrl) {
      const img = document.createElement("img");
      img.alt = "";
      img.src = cfg.iconUrl;
      img.onerror = () => {
        cfg = { ...cfg, iconUrl: null };
        drawIcon();
      };
      return void btn.appendChild(img);
    }
    btn.appendChild(svg(PRESET_ICON_PATHS[cfg.icon]));
  };
  drawIcon();

  let frame: HTMLIFrameElement | null = null;
  const preconnect = () => {
    if (document.querySelector(`link[rel=preconnect][href="${appOrigin}"]`)) return;
    const l = document.createElement("link");
    l.rel = "preconnect";
    l.href = appOrigin;
    document.head.appendChild(l);
  };
  btn.addEventListener("pointerenter", preconnect, { once: true });
  btn.addEventListener("touchstart", preconnect, { once: true, passive: true });

  const post = (msg: unknown) => {
    if (ready && frame?.contentWindow) frame.contentWindow.postMessage(msg, appOrigin);
    else queue.push(msg);
  };

  function ensureFrame(): HTMLIFrameElement {
    if (frame) return frame;
    frame = document.createElement("iframe");
    frame.className = "panel";
    frame.title = cfg.title;
    frame.setAttribute("referrerpolicy", "origin");
    frame.setAttribute("allow", "clipboard-write");
    const q = new URLSearchParams({ key: opts.key, surface: opts.surface });
    frame.src = `${opts.appBase}/embed?${q}`;
    root.appendChild(frame);
    placePanel();
    return frame;
  }

  // ≥ 640 px: floating panel above the launcher; below that the CSS makes it full screen.
  function placePanel() {
    if (!frame) return;
    const wide = win.matchMedia("(min-width: 640px)").matches;
    frame.style.left = frame.style.right = frame.style.bottom = "";
    if (wide) {
      frame.style[cfg.position] = "20px";
      frame.style.bottom = `calc(${cfg.offset + 56 + 16}px + env(safe-area-inset-bottom))`;
    }
  }
  listen(win, "resize", placePanel);

  let savedOverflow = "";
  const narrow = () => !win.matchMedia("(min-width: 640px)").matches;

  function open() {
    if (isOpen) return;
    const f = ensureFrame();
    isOpen = true;
    f.classList.add("open");
    requestAnimationFrame(() => requestAnimationFrame(() => f.classList.add("shown")));
    wrap.classList.add("hide-mobile");
    drawIcon();
    if (narrow()) {
      savedOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = "hidden";
      // Android back button closes the chat instead of leaving the page.
      history.pushState({ yourbot: true }, "");
    }
    f.focus();
    // Autofocus is blocked in cross-origin frames: ask the chat to focus its input itself.
    post({ type: "yourbot:focus" });
    emit("open");
  }

  function close(fromHistory = false) {
    if (!isOpen || !frame) return;
    isOpen = false;
    frame.classList.remove("shown");
    const f = frame;
    setTimeout(() => !isOpen && f.classList.remove("open"), 180);
    wrap.classList.remove("hide-mobile");
    document.documentElement.style.overflow = savedOverflow;
    if (!fromHistory && (history.state as { yourbot?: boolean } | null)?.yourbot) history.back();
    drawIcon();
    btn.focus();
    emit("close");
  }

  listen(win, "popstate", () => isOpen && close(true));
  btn.addEventListener("click", () => (isOpen ? close() : open()));
  listen(document, "keydown", (e: KeyboardEvent) => e.key === "Escape" && isOpen && close());

  listen(win, "message", (e: MessageEvent) => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== appOrigin) return;
    const data = e.data as { type?: string; message?: unknown };
    if (data?.type === "yourbot:ready") {
      ready = true;
      if (token) frame.contentWindow!.postMessage({ type: "yourbot:token", token }, appOrigin);
      for (const m of queue.splice(0)) frame.contentWindow!.postMessage(m, appOrigin);
      emit("ready");
    } else if (data?.type === "yourbot:close") close();
    else if (data?.type === "yourbot:message") emit("message", data.message);
  });

  const api: YourBotApi = {
    open,
    close: () => close(),
    toggle: () => (isOpen ? close() : open()),
    ask(text) {
      if (typeof text !== "string" || !text.trim()) return;
      open();
      post({ type: "yourbot:ask", text: text.slice(0, 2000) });
    },
    setUserToken(t) {
      token = t;
      if (frame) post({ type: "yourbot:token", token: t });
    },
    destroy() {
      if (isOpen) close();
      cleanups.splice(0).forEach((fn) => fn());
      host.remove();
    },
    on(event, cb) {
      (listeners[event] ??= []).push(cb);
      return () => {
        listeners[event] = (listeners[event] ?? []).filter((x) => x !== cb);
      };
    },
  };
  if (opts.openOnLoad) open();
  return api;
}

// Hana Tavern V2 Alpha widget route — same App Shell transport, compact layout.

import { handleV2ActionPost, buildV2BootData } from "./page-routes.js";
import { escapeHtml } from "../lib/message-renderer.js";
import { scriptJson } from "./page-data.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function noStore(c) {
  c.header("Cache-Control", "no-store, no-cache, must-revalidate");
}

function appJs(ctx = {}) {
  return readFileSync(join(ctx.pluginDir || process.cwd(), "assets", "v2-app.js"), "utf8");
}

function css(ctx = {}) {
  return readFileSync(join(ctx.pluginDir || process.cwd(), "assets", "v2-style.css"), "utf8");
}

export default function registerWidgetRoutes(app, ctx = {}) {
  app.get("/widget", async (c) => {
    noStore(c);
    const boot = await buildV2BootData(ctx);
    return c.html(`<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml("Tavern")}</title>
  <script>try{window.parent&&window.parent.postMessage({source:"hana-plugin",type:"ready"},"*");}catch(_){}</script>
  <style>${css(ctx)}</style>
</head>
<body class="v2-widget">
  <div id="app" class="app-shell widget-shell"><div class="boot-screen"><div class="boot-logo">Tavern</div></div></div>
  <script>window.__HANA_TAVERN_V2__=${scriptJson(boot)};window.__HANA_TAVERN_WIDGET__=true;</script>
  <script>${appJs(ctx)}\n//# sourceURL=hana-tavern-v2-widget.js</script>
</body>
</html>`);
  });

  app.post("/widget", async (c) => handleV2ActionPost(c, ctx));
}

// Cache-busted route entry for Hana Tavern page/widget/API routes.

import registerPageRoutes from "./page-routes.js";
import registerAssetRoutes from "./asset-routes.js";
import registerWidgetRoutes from "./widget-routes.js";

export default async function registerRoutes(app, ctx = {}) {
  ctx.log?.info?.("[tavern] registerRoutes starting...");
  try {
    registerPageRoutes(app, ctx);
    registerAssetRoutes(app, ctx);
    registerWidgetRoutes(app, ctx);
  } catch (e) {
    ctx.log?.error?.("[tavern] registerRoutes error:", e?.message || String(e));
    throw e;
  }
}

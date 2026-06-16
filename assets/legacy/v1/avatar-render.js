// avatar-render.js - avatar URL and HTML rendering helpers.
(function(){
  window.TavernModules = window.TavernModules || {};

  window.TavernModules.createAvatarRender = function(deps) {
    var routeUrl = deps.routeUrl;
    var escapeHtml = deps.escapeHtml;
    var escapeAttr = deps.escapeAttr;

    function avatarUrl(entity, kind) {
      if (entity && entity._avatarDataUri) return entity._avatarDataUri;
      if (kind === "user") {
        if (!entity || !entity.userAvatarPath) return "";
        return routeUrl("/avatar/user?v=" + encodeURIComponent(entity.userAvatarUpdatedAt || entity.userAvatarPath));
      }
      if (!entity || !entity.avatarPath) return "";
      return routeUrl("/avatar/" + encodeURIComponent(entity.id) + "?v=" + encodeURIComponent(entity.avatarUpdatedAt || entity.updatedAt || entity.avatarPath || ""));
    }

    function avatarImg(entity, options) {
      options = options || {};
      var kind = options.kind || "character";
      var size = options.size || "";
      var hideInitialText = !!options.hideInitialText;
      var name = kind === "user" ? ((entity && entity.userName) || "你") : ((entity && entity.name) || "?");
      var url = avatarUrl(entity, kind);
      var cls = "avatar" + (size ? " " + size : "");
      if (url) {
        var initial = escapeHtml(String(name || "?")[0]);
        var fbHtml = '<div class="' + cls + ' initial">' + initial + '</div>';
        return '<img class="' + cls + '" src="' + url + '" alt="" onerror="this.outerHTML=' + "'" + escapeAttr(fbHtml) + "'" + '">';
      }
      return '<div class="' + cls + ' initial"' + (hideInitialText ? ' aria-label="' + escapeAttr(name) + '"' : "") + '>' + (hideInitialText ? "" : escapeHtml(String(name || "?")[0])) + '</div>';
    }

    return {
      avatarImg: avatarImg,
      avatarUrl: avatarUrl
    };
  };
})();

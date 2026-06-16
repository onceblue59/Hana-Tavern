// settings-ui.js - model/settings panel interactions.
(function(){
  function apiPostForm(action, params) {
    var body = new URLSearchParams(params || {});
    body.set("action", action);
    body.set("ajax", "1");
    body.set("_dock", "settings");
    return fetch(window.Tavern.render.routeUrl("/page"), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString()
    }).then(function(response) {
      return response.json().catch(function() { return { ok: response.ok }; });
    });
  }

  function bindModelModal() {
    var closeBtn = document.getElementById("close-model-modal");
    var modal = document.getElementById("model-modal");
    if (!closeBtn || !modal) return;
    document.querySelectorAll("[data-open-model-modal], #open-model-modal").forEach(function(openBtn) {
      openBtn.addEventListener("click", function(e) {
        if (openBtn.closest && openBtn.closest(".quick-settings-summary")) return;
        e.preventDefault();
        e.stopPropagation();
        modal.showModal();
      });
    });
    closeBtn.addEventListener("click", function(e) { e.preventDefault(); modal.close(); });
    modal.addEventListener("click", function(e) { if (e.target === modal) modal.close(); });
  }

  function bindSamplingPresets() {
    var presets = {
      strict: { temperature: "0.5", topP: "0.75", frequencyPenalty: "0.1" },
      balanced: { temperature: "0.85", topP: "0.9", frequencyPenalty: "0.2" },
      wild: { temperature: "1.15", topP: "0.95", frequencyPenalty: "0.35" }
    };
    document.querySelectorAll("[data-preset-select]").forEach(function(select) {
      var form = select.closest("form");
      if (!form) return;
      select.addEventListener("change", function() {
        var preset = presets[select.value];
        if (!preset) return;
        Object.keys(preset).forEach(function(name) {
          var input = form.querySelector('[name="' + name + '"]');
          if (input) input.value = preset[name];
        });
      });
      ["temperature", "topP", "frequencyPenalty"].forEach(function(name) {
        var input = form.querySelector('[name="' + name + '"]');
        if (!input) return;
        input.addEventListener("input", function() {
          select.value = "custom";
        });
      });
    });
  }

  function bindStreamToggle() {
    document.querySelectorAll("[data-stream-toggle]").forEach(function(btn) {
      var form = btn.closest("form");
      var input = form ? form.querySelector("[data-stream-value]") : null;
      var label = btn.querySelector("[data-stream-label]");
      function setStream(on) {
        btn.classList.toggle("on", on);
        btn.classList.toggle("off", !on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
        if (input) input.value = on ? "1" : "0";
        if (label) label.textContent = on ? "开" : "关";
      }
      btn.addEventListener("click", function(e) {
        e.preventDefault();
        setStream(!btn.classList.contains("on"));
      });
    });
  }

  function modelPanelValues() {
    var panel = document.getElementById("model-panel");
    return {
      panel: panel,
      baseUrlInput: panel ? panel.querySelector('[name="baseUrl"]') : null,
      apiKeyInput: panel ? panel.querySelector('[name="apiKey"]') : null,
      modelField: panel ? panel.querySelector("[data-model-field]") : null
    };
  }

  function bindModelTest() {
    var testModelBtn = document.querySelector("[data-test-model-api]");
    var connectionLight = document.querySelector("[data-connection-light]");
    if (!testModelBtn || !connectionLight) return;
    testModelBtn.addEventListener("click", function(e) {
      e.preventDefault();
      var values = modelPanelValues();
      connectionLight.classList.remove("ok", "error");
      connectionLight.title = "测试中";
      apiPostForm("test-model", {
        baseUrl: values.baseUrlInput ? values.baseUrlInput.value : "",
        apiKey: values.apiKeyInput ? values.apiKeyInput.value : ""
      }).then(function(data) {
        var ok = data && data.ok !== false;
        connectionLight.classList.toggle("ok", ok);
        connectionLight.classList.toggle("error", !ok);
        connectionLight.title = ok ? "连接成功" : ((data && (data.error || data.message)) || "连接失败");
      }).catch(function(err) {
        connectionLight.classList.remove("ok");
        connectionLight.classList.add("error");
        connectionLight.title = err.message || "连接失败";
      });
    });
  }

  function bindModelRefresh() {
    var refreshModelsBtn = document.querySelector("[data-refresh-models]");
    if (!refreshModelsBtn) return;
    refreshModelsBtn.addEventListener("click", function(e) {
      e.preventDefault();
      var values = modelPanelValues();
      var currentModel = values.panel && values.panel.querySelector('[name="model"]')
        ? values.panel.querySelector('[name="model"]').value
        : "";
      refreshModelsBtn.disabled = true;
      refreshModelsBtn.textContent = "刷新中";
      apiPostForm("refresh-models", {
        baseUrl: values.baseUrlInput ? values.baseUrlInput.value : "",
        apiKey: values.apiKeyInput ? values.apiKeyInput.value : ""
      }).then(function(data) {
        if (!data || data.ok === false) throw new Error((data && (data.error || data.message)) || "刷新失败");
        var models = (data.data && data.data.models) || [];
        if (values.modelField && models.length) {
          var select = document.createElement("select");
          select.name = "model";
          var empty = document.createElement("option");
          empty.value = "";
          empty.textContent = "-- 选择模型 --";
          select.appendChild(empty);
          models.forEach(function(model) {
            var option = document.createElement("option");
            option.value = model.id || model.name || String(model);
            option.textContent = model.name || model.id || String(model);
            if (option.value === currentModel) option.selected = true;
            select.appendChild(option);
          });
          values.modelField.replaceChildren(select);
        }
        refreshModelsBtn.textContent = "刷新(" + models.length + ")";
      }).catch(function(err) {
        refreshModelsBtn.textContent = "刷新失败";
        refreshModelsBtn.title = err.message || "刷新失败";
      }).finally(function() {
        refreshModelsBtn.disabled = false;
      });
    });
  }

  function pageUrl() {
    if (window.Tavern && window.Tavern.render && window.Tavern.render.routeUrl) {
      return window.Tavern.render.routeUrl('/page');
    }
    return location.pathname + location.search;
  }
  function settingsUrl() {
    var url = new URL(pageUrl(), location.href);
    url.searchParams.set('dock', 'settings');
    return url.pathname + url.search;
  }

  // ── Unified AJAX helpers ──
  function postPage(params) {
    params.set('ajax', '1');
    params.set('_dock', 'settings');
    return fetch(pageUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    }).then(function(r) {
      return r.json();
    }).then(function(data) {
      if (!data || data.ok === false) {
        throw new Error((data && (data.error || data.message)) || '操作失败');
      }
      return data;
    });
  }

  function refreshSettingsFragments(opts) {
    opts = opts || {};
    var activeId = opts.activeRulesAccordionId || getOpenRulesAccordionId();
    return fetch(settingsUrl(), { method: 'GET' })
      .then(function(r) { return r.text(); })
      .then(function(html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var next = doc.getElementById('rules-panel');
        var current = document.getElementById('rules-panel');
        if (next && current) {
          current.replaceWith(next);
        }
        initRulesPanel({ activeRulesAccordionId: activeId });
        bindRegexModalPreview();
      });
  }

  function getOpenRulesAccordionId() {
    var open = document.querySelector('#rules-panel .rules-accordion[open]');
    return open ? open.getAttribute('data-rules-accordion-id') || '' : '';
  }

  function initRulesPanel(opts) {
    opts = opts || {};
    var activeId = opts.activeRulesAccordionId || '';
    if (activeId) {
      var panel = document.querySelector('#rules-panel [data-rules-accordion-id="' + activeId + '"]');
      if (panel) panel.open = true;
    }
  }

  // ── One-time settings event delegation ──
  var _settingsDelegatesBound = false;

  function bindSettingsDelegates() {
    if (_settingsDelegatesBound) return;
    _settingsDelegatesBound = true;

    // Click delegation for settings interactions
    document.addEventListener('click', function(e) {
      // Open dialogue add modal
      if (e.target.closest('[data-add-dialogue]')) {
        e.preventDefault();
        var ruleIdInput = document.getElementById('dialogue-rule-id');
        var modalTitle = document.getElementById('dialogue-modal-title');
        var nameInput = document.getElementById('dialogue-rule-name');
        var contentInput = document.getElementById('dialogue-rule-content');
        if (ruleIdInput) ruleIdInput.value = '';
        if (modalTitle) modalTitle.textContent = '➕ 添加预设';
        if (nameInput) nameInput.value = '';
        if (contentInput) contentInput.value = '';
        var modal = document.getElementById('dialogue-editor-modal');
        if (modal) modal.showModal();
        return;
      }

      // Import dialogue button
      if (e.target.closest('[data-import-dialogue]')) {
        e.preventDefault();
        var f = document.querySelector('[data-import-dialogue-file]');
        if (f) f.click();
        return;
      }

      // Import regex button
      if (e.target.closest('[data-import-regex]')) {
        e.preventDefault();
        var f = document.querySelector('[data-import-regex-file]');
        if (f) f.click();
        return;
      }

      // Open regex add modal
      if (e.target.closest('[data-open-regex-modal]')) {
        e.preventDefault();
        var modal = document.getElementById('regex-rule-modal');
        var form = document.querySelector('[data-regex-form]');
        if (modal && form) {
          var rid = form.querySelector('[name="ruleId"]');
          if (rid) rid.value = '';
          var nf = form.querySelector('[name="regexName"]');
          if (nf) nf.value = '';
          var sf = form.querySelector('[name="regexScope"]');
          if (sf) sf.value = 'ai';
          var se = form.querySelector('[name="regexSearch"]');
          if (se) se.value = '';
          var rf = form.querySelector('[name="regexReplace"]');
          if (rf) rf.value = '';
          var pf = form.querySelector('[name="regexPriority"]');
          if (pf) pf.value = '10';
          modal.showModal();
          var search = form.querySelector('[data-regex-search]');
          if (search) setTimeout(function() { search.focus(); }, 50);
        }
        return;
      }

      // Close dialogue modal
      if (e.target.closest('[data-close-dialogue-modal]')) {
        e.preventDefault();
        var modal = document.getElementById('dialogue-editor-modal');
        if (modal) modal.close();
        return;
      }

      // Close regex modal
      if (e.target.closest('[data-close-regex-modal]')) {
        e.preventDefault();
        var modal = document.getElementById('regex-rule-modal');
        if (modal) modal.close();
        return;
      }

      // Regex save
      var saveBtn = e.target.closest('[data-regex-save]');
      if (saveBtn && !saveBtn.disabled) {
        e.stopImmediatePropagation();
        e.preventDefault();
        var modal = document.getElementById('regex-rule-modal');
        var form = document.querySelector('[data-regex-form]');
        if (!modal || !form) return;
        var se = form.querySelector('[name="regexSearch"]');
        if (!se || !se.value.trim()) { se.focus(); return; }
        var rid = form.querySelector('[name="ruleId"]').value;
        var params = new URLSearchParams();
        params.set('action', rid ? 'update-regex-rule' : 'add-regex-rule');
        ['regexName','regexScope','regexSearch','regexReplace','regexPriority'].forEach(function(n) {
          var el = form.querySelector('[name="' + n + '"]');
          if (el) params.set(n, el.value);
        });
        if (rid) params.set('ruleId', rid);
        saveBtn.disabled = true; saveBtn.textContent = '保存中...';
        postPage(params)
          .then(function() {
            modal.close();
            return refreshSettingsFragments({ activeRulesAccordionId: 'regex' });
          })
          .catch(function(err) { alert(err.message || '保存失败'); })
          .finally(function() {
            saveBtn.disabled = false;
            saveBtn.textContent = '保存';
          });
        return;
      }

      // Click dialogue rule card → edit modal
      if (e.target.closest('button, form, input, textarea, select, .mini-switch')) return;
      var card = e.target.closest('.compact-rule-card');
      if (!card) return;
      var toggleForm = card.querySelector('.rule-toggle-form');
      if (!toggleForm) return;
      var action = toggleForm.querySelector('[name="action"]');
      if (!action) return;

      if (action.value === 'toggle-dialogue-rule') {
        e.preventDefault();
        var ruleId = toggleForm.querySelector('[name="ruleId"]').value;
        var ruleName = (card.querySelector('.rule-card-name') || {}).textContent || '';
        var ruleContent = card.dataset.ruleContent || '';
        if (!ruleId) return;
        var ri = document.getElementById('dialogue-rule-id');
        var ni = document.getElementById('dialogue-rule-name');
        var ci = document.getElementById('dialogue-rule-content');
        var mt = document.getElementById('dialogue-modal-title');
        if (ri) ri.value = ruleId;
        if (ni) ni.value = ruleName.trim();
        if (ci) ci.value = ruleContent;
        if (mt) mt.textContent = '✏️ 编辑规则';
        var modal = document.getElementById('dialogue-editor-modal');
        if (modal) modal.showModal();
        return;
      }

      if (action.value === 'toggle-regex-rule') {
        e.preventDefault();
        var modal = document.getElementById('regex-rule-modal');
        var form = document.querySelector('[data-regex-form]');
        if (!modal || !form) return;
        var ruleId = toggleForm.querySelector('[name="ruleId"]').value;
        var ruleName = (card.querySelector('.rule-card-name') || {}).textContent || '';
        if (!ruleId) return;
        form.querySelector('[name="ruleId"]').value = ruleId;
        var nf = form.querySelector('[name="regexName"]');
        var sf = form.querySelector('[name="regexScope"]');
        var se = form.querySelector('[name="regexSearch"]');
        var rf = form.querySelector('[name="regexReplace"]');
        var pf = form.querySelector('[name="regexPriority"]');
        if (nf) nf.value = ruleName.trim();
        if (sf) sf.value = card.dataset.regexScope || 'ai';
        if (se) { se.value = card.dataset.regexSearch || ''; se.dispatchEvent(new Event('input', { bubbles: true })); }
        if (rf) rf.value = card.dataset.regexReplace || '';
        if (pf) pf.value = parseInt(card.dataset.regexPriority, 10) || 10;
        modal.showModal();
        return;
      }
    });

    // Submit delegation for settings forms
    document.addEventListener('submit', function(e) {
      // Rule toggle / delete
      var form = e.target;
      if (form.matches('.rule-toggle-form, .rule-delete-form')) {
        e.preventDefault();
        var params = new URLSearchParams(new FormData(form));
        postPage(params)
          .then(function() {
            var action = params.get('action') || '';
            var activeId = action.indexOf('regex') >= 0 ? 'regex' : 'dialogue';
            return refreshSettingsFragments({ activeRulesAccordionId: activeId });
          })
          .catch(function(err) { alert(err.message || '操作失败'); });
        return;
      }

      // Dialogue rule form
      if (form.matches('#dialogue-rule-form')) {
        e.preventDefault();
        var nameInput = document.getElementById('dialogue-rule-name');
        var contentInput = document.getElementById('dialogue-rule-content');
        var ruleIdInput = document.getElementById('dialogue-rule-id');
        var name = nameInput ? nameInput.value.trim() : '';
        var content = contentInput ? contentInput.value.trim() : '';
        if (!name || !content) {
          if (nameInput && !name) { nameInput.focus(); return; }
          if (contentInput && !content) { contentInput.focus(); return; }
          return;
        }
        var id = ruleIdInput ? ruleIdInput.value.trim() : '';
        var params = new URLSearchParams(new FormData(form));
        params.set('action', id ? 'update-dialogue-rule' : 'add-dialogue-rule');
        postPage(params)
          .then(function() {
            var modal = document.getElementById('dialogue-editor-modal');
            if (modal) modal.close();
            return refreshSettingsFragments({ activeRulesAccordionId: 'dialogue' });
          })
          .catch(function(err) { alert(err.message || '保存失败'); });
        return;
      }
    });

    // Change delegation for file inputs
    document.addEventListener('change', function(e) {
      if (e.target.matches('[data-import-dialogue-file]')) {
        importRulesFile(e.target, '[data-import-dialogue-form]');
        return;
      }
      if (e.target.matches('[data-import-regex-file]')) {
        importRulesFile(e.target, '[data-import-regex-form]');
        return;
      }
    });
  }

  function importRulesFile(input, formSelector) {
    var file = input.files && input.files[0];
    if (!file) return;
    var form = document.querySelector(formSelector);
    var target = form ? form.querySelector('[name="rulesJson"]') : null;
    if (!form || !target) return;
    var reader = new FileReader();
    reader.onload = function() {
      target.value = String(reader.result || '');
      var params = new URLSearchParams(new FormData(form));
      var btn = input;
      postPage(params)
        .then(function() {
          var action = params.get('action') || '';
          var activeId = action.indexOf('regex') >= 0 ? 'regex' : 'dialogue';
          return refreshSettingsFragments({ activeRulesAccordionId: activeId });
        })
        .catch(function(err) {
          alert(err.message || '导入失败');
        })
        .finally(function() {
          input.value = '';
        });
    };
    reader.readAsText(file);
  }

  function bindDialogueModalBackdrop() {
    var modal = document.getElementById("dialogue-editor-modal");
    if (!modal) return;
    modal.addEventListener('click', function(e) {
      if (e.target === modal) modal.close();
    });
  }

  function bindRulePanels() {
    // One-time global delegation for all settings interactions
    bindSettingsDelegates();
    // Modal backdrop closes
    bindDialogueModalBackdrop();
    // Regex preview (persistent elements outside #rules-panel)
    bindRegexModalPreview();
    // Init current panel state (SSR may have one open already)
    initRulesPanel();
  }

  function bindRegexModalPreview() {
    var form = document.querySelector("[data-regex-form]");
    if (!form) return;
    var search = form.querySelector("[data-regex-search]");
    var replace = form.querySelector("[data-regex-replace]");
    var test = form.querySelector("[data-regex-test]");
    var preview = form.querySelector("[data-regex-preview]");
    var error = form.querySelector("[data-regex-error]");
    var save = form.querySelector("[data-regex-save]");

    function updatePreview() {
      var pattern = search ? search.value : "";
      var replacement = replace ? replace.value : "";
      var source = test ? test.value : "";
      if (!pattern.trim()) {
        if (preview) preview.value = source;
        if (error) error.hidden = true;
        if (save) save.disabled = true;
        return;
      }
      try {
        var regex = new RegExp(pattern, "gm");
        if (preview) preview.value = source.replace(regex, replacement);
        if (error) error.hidden = true;
        if (save) save.disabled = false;
      } catch (_) {
        if (preview) preview.value = "正则语法错误";
        if (error) error.hidden = false;
        if (save) save.disabled = true;
      }
    }

    [search, replace, test].forEach(function(input) {
      if (input) input.addEventListener("input", updatePreview);
    });
    // Modal backdrop close
    var modal = document.getElementById("regex-rule-modal");
    if (modal) {
      modal.addEventListener("click", function(e) {
        if (e.target === modal) modal.close();
      });
    }
    updatePreview();
  }

  function bindAccordionMutex() {
    var sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;
    var panels = Array.from(sidebar.querySelectorAll('.quick-settings, .rules-accordion'));

    function closeQuick(panel, anim) {
      var grid = panel.querySelector('.drawer-grid');
      if (!grid) { panel.open = false; return; }
      if (!anim) { grid.style.maxHeight = '0'; panel.open = false; return; }
      grid.style.maxHeight = '0';
      var onEnd = function() {
        grid.removeEventListener('transitionend', onEnd);
        panel.open = false;
      };
      grid.addEventListener('transitionend', onEnd);
    }

    function openQuick(panel) {
      var grid = panel.querySelector('.drawer-grid');
      if (!grid) { panel.open = true; return; }
      grid.style.maxHeight = '0';
      panel.open = true;
      requestAnimationFrame(function() {
        grid.style.maxHeight = grid.scrollHeight + 'px';
      });
    }

    function closeRule(panel) {
      panel.open = false;
    }

    function openRule(panel) {
      panel.open = true;
    }

    function closeAny(panel, anim) {
      if (panel.classList.contains('quick-settings')) closeQuick(panel, anim);
      else closeRule(panel);
    }

    function openAny(panel) {
      panels.forEach(function(other) {
        if (other !== panel && other.open) closeAny(other, true);
      });
      if (panel.classList.contains('quick-settings')) openQuick(panel);
      else openRule(panel);
    }

    // Init
    panels.forEach(function(panel) {
      var grid = panel.querySelector('.drawer-grid');
      if (!grid) return;
      if (panel.classList.contains('quick-settings')) {
        if (panel.open) {
          if (grid.offsetParent !== null) {
            grid.style.maxHeight = grid.scrollHeight + 'px';
          } else {
            panel.open = false;
            grid.style.maxHeight = '0';
          }
        }
      } else if (panel.open && grid.offsetParent === null) {
        panel.open = false;
      }
    });

    sidebar.addEventListener('click', function(e) {
      var summary = e.target.closest('summary');
      if (!summary) return;
      var panel = summary.parentElement;
      if (!panel || (!panel.classList.contains('quick-settings') && !panel.classList.contains('rules-accordion'))) return;
      if (e.target.closest('button, select, input, textarea, a')) return;
      e.preventDefault();

      if (panel.open) {
        closeAny(panel, true);
      } else {
        openAny(panel);
      }
    });
  }

  function bindSettings() {
    bindSettingsDelegates();
    bindModelModal();
    bindSamplingPresets();
    bindStreamToggle();
    bindModelTest();
    bindModelRefresh();
    bindRulePanels();
    bindAccordionMutex();
  }

  window.Tavern.settingsUI = { bind: bindSettings };
})();

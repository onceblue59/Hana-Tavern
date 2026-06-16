// tavern-shell.js - winged-layout UI state machine.
// Controls activeDock / activeOverlay / drawer open states.
// Content section visibility is handled by CSS (data-dock attribute),
// so accordion panels inside hidden sections retain their DOM state.
(function(){
  'use strict';

  // Read initial dock from SSR attribute
  var shellEl = document.querySelector('.tavern-shell');
  var initialDock = shellEl ? shellEl.getAttribute('data-dock') || 'single' : 'single';

  var state = {
    activeDock: initialDock,
    activeOverlay: null,
    leftDrawerOpen: true,
    rightInspectorOpen: initialDock !== 'settings'
  };

  var shell = null;
  var _settingsOpenedOnce = false;

  function getShell() {
    if (!shell) shell = document.querySelector('.tavern-shell');
    return shell;
  }

  function applyState() {
    var el = getShell();
    if (!el) return;
    el.setAttribute('data-dock', state.activeDock);
    el.setAttribute('data-overlay', state.activeOverlay || '');
    el.classList.toggle('left-open', state.leftDrawerOpen);
    el.classList.toggle('right-open', state.rightInspectorOpen);

    // Worldbook modal
    var wb = document.querySelector('.worldbook-modal');
    if (wb) wb.hidden = state.activeOverlay !== 'worldbook';
    document.body.classList.toggle('overlay-open', state.activeOverlay === 'worldbook');
  }

  function setDock(dock) {
    if (state.activeDock === dock) return;
    state.activeDock = dock;
    switch (dock) {
      case 'settings':
        state.leftDrawerOpen = true;
        state.rightInspectorOpen = false;
        break;
      case 'single':
        state.leftDrawerOpen = true;
        state.rightInspectorOpen = true;
        break;
      case 'room':
        state.leftDrawerOpen = true;
        state.rightInspectorOpen = true;
        break;
    }
    applyState();
    syncNavButtons();

    // Auto-open quick-settings on first visit only
    if (dock === 'settings' && !_settingsOpenedOnce) {
      _settingsOpenedOnce = true;
      var qs = document.querySelector('.quick-settings');
      if (qs && !qs.open) {
        var grid = qs.querySelector('.drawer-grid');
        if (grid) {
          qs.open = true;
          requestAnimationFrame(function() {
            grid.style.maxHeight = grid.scrollHeight + 'px';
          });
        }
      }
    }
  }

  function setOverlay(overlay) {
    state.activeOverlay = state.activeOverlay === overlay ? null : overlay;
    applyState();
  }

  function closeOverlay() {
    state.activeOverlay = null;
    applyState();
  }

  function syncNavButtons() {
    document.querySelectorAll('.nav-btn').forEach(function(btn) {
      var d = btn.getAttribute('data-dock');
      if (d) btn.classList.toggle('active', d === state.activeDock);
    });
  }

  function handleNavClick(e) {
    var btn = e.currentTarget;
    if (btn.hasAttribute('data-dock')) {
      setDock(btn.getAttribute('data-dock'));
    } else if (btn.hasAttribute('data-overlay')) {
      setOverlay(btn.getAttribute('data-overlay'));
    }
  }

  function handleKeydown(e) {
    if (e.key === 'Escape' && state.activeOverlay) {
      e.preventDefault();
      closeOverlay();
    }
  }

  function handleWorldbookClick(e) {
    if (e.target === e.currentTarget) closeOverlay();
  }

  // Popout mode: hide wings when URL contains popout=1
  (function() {
    if (location.search.indexOf('popout=1') >= 0) {
      var style = document.createElement('style');
      style.textContent = '.left-wing, .right-wing, .nav-rail { display: none !important; } .center-chat { grid-column: 1 / -1; border: none; }';
      document.head.appendChild(style);
    }
  })();

  function bind() {
    document.querySelectorAll('.nav-btn').forEach(function(btn) {
      btn.addEventListener('click', handleNavClick);
    });

    document.querySelectorAll('[data-close-worldbook]').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.preventDefault();
        closeOverlay();
      });
    });

    var wb = document.querySelector('.worldbook-modal');
    if (wb) wb.addEventListener('click', handleWorldbookClick);
    document.addEventListener('keydown', handleKeydown);

    // Initial state sync
    applyState();
    syncNavButtons();
  }

  window.TavernShell = {
    bind: bind,
    setDock: setDock,
    setOverlay: setOverlay,
    closeOverlay: closeOverlay,
    getState: function() { return {
      activeDock: state.activeDock,
      activeOverlay: state.activeOverlay,
      leftDrawerOpen: state.leftDrawerOpen,
      rightInspectorOpen: state.rightInspectorOpen
    }; }
  };
})();

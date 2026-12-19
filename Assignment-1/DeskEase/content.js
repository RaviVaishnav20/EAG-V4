/* DeskEase – content script: shows the break card in the current page. */
(function () {
  if (window.__deskeaseLoaded) return;
  window.__deskeaseLoaded = true;
  const DE = self.DeskEase;

  let lastKey = 0;
  const mark = () => { lastKey = Date.now(); };
  addEventListener('keydown', mark, true);
  addEventListener('input', mark, true);

  let host = null, card = null;

  function unmount() {
    if (host) host.remove();
    host = null; card = null;
  }

  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => { void chrome.runtime.lastError; resolve(res); });
      } catch (e) { resolve(null); }
    });
  }

  function mount(payload) {
    unmount();
    const ex = DE.getExercise(payload.exerciseId);
    if (!ex) return;
    host = document.createElement('deskease-host');
    const side = payload.settings.position === 'left' ? 'left:20px;' : 'right:20px;';
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;bottom:20px;' + side;
    const shadow = host.attachShadow({ mode: 'closed' });
    (document.body || document.documentElement).appendChild(host);
    card = DE.createCard(shadow, {
      kind: payload.kind,
      exercise: ex,
      stats: payload.stats,
      settings: payload.settings,
      onAction: (act, data) => send(Object.assign({ type: 'deskease:action', act, kind: payload.kind }, data)),
      onClose: unmount
    });
  }

  function scheduleShow(payload) {
    const started = Date.now();
    const attempt = () => {
      const typing = payload.settings.typingPause && Date.now() - lastKey < 4000;
      const hidden = document.visibilityState !== 'visible';
      // Wait for a natural pause in typing (max 2 minutes) so we never interrupt a sentence.
      if ((typing || hidden) && Date.now() - started < 120000) { setTimeout(attempt, 1000); return; }
      mount(payload);
    };
    attempt();
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'deskease:ping') sendResponse({ ok: true });
    else if (msg.type === 'deskease:show') { scheduleShow(msg.payload); sendResponse({ ok: true }); }
    else if (msg.type === 'deskease:hide') { unmount(); sendResponse({ ok: true }); }
  });
})();

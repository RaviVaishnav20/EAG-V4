const DE = self.DeskEase;
(async () => {
  const p = await chrome.runtime.sendMessage({ type: 'deskease:pending' });
  const shadow = document.getElementById('host').attachShadow({ mode: 'open' });
  DE.createCard(shadow, {
    kind: p.kind,
    exercise: DE.getExercise(p.exerciseId),
    stats: p.stats,
    settings: p.settings,
    onAction: (act, data) => chrome.runtime.sendMessage(Object.assign({ type: 'deskease:action', act, kind: p.kind }, data)),
    onClose: () => window.close()
  });
})();

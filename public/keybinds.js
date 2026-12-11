'use strict';

const laneBindings = (() => {
  const defaults = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
  const symbols = {Comma:',', Period:'.', Slash:'/', Semicolon:';', Quote:"'", BracketLeft:'[', BracketRight:']', Backslash:'\\', Minus:'-', Equal:'=', Backquote:'`', ArrowLeft:'←', ArrowRight:'→', ArrowUp:'↑', ArrowDown:'↓'};
  const allowed = code => typeof code === 'string' && code !== 'KeyR' && (/^Key[A-Z]$|^Digit\d$/.test(code) || Object.hasOwn(symbols, code));
  const codes = defaults.slice();
  const storageKey = 'pulse-lane-keys';
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved) && saved.length === 4 && new Set(saved).size === 4 && saved.every(allowed)) codes.splice(0, 4, ...saved);
  } catch {}
  const label = lane => symbols[codes[lane]] || codes[lane].replace(/^(Key|Digit)/, '');
  const buttons = Array.from(document.querySelectorAll('[data-bind-lane]'));
  const message = document.getElementById('keybindStatus');
  let listening = -1;
  function render() {
    const labels = codes.map((_, lane) => label(lane));
    buttons.forEach((button, lane) => {
      button.textContent = lane === listening ? 'Press key' : labels[lane];
      button.setAttribute('aria-label', 'Change lane ' + (lane + 1) + ' key, currently ' + labels[lane]);
      button.setAttribute('aria-pressed', String(lane === listening));
    });
    document.querySelectorAll('[data-key-list]').forEach(el => el.textContent = labels.join(' / '));
    document.querySelectorAll('.stage-bottom .key').forEach((el, lane) => el.textContent = labels[lane]);
    document.querySelectorAll('[data-record-lane]').forEach(el => {
      const lane = Number(el.dataset.recordLane);
      el.textContent = labels[lane];
      el.setAttribute('aria-label', 'Record lane ' + (lane + 1) + ' (' + labels[lane] + ')');
    });
  }
  function save(text) {
    listening = -1;
    try { localStorage.setItem(storageKey, JSON.stringify(codes)); }
    catch { text += ' Browser storage is unavailable. Keys apply for this session.'; }
    message.textContent = text;
    render();
    if (typeof BeatmapStudio !== 'undefined') BeatmapStudio.render();
  }
  buttons.forEach((button, lane) => {
    button.onclick = () => {
      listening = lane;
      message.textContent = 'Press a letter, number, punctuation key, or arrow. Esc cancels.';
      render();
    };
    button.onblur = () => {
      if (listening === lane) { listening = -1; message.textContent = ''; render(); }
    };
  });
  window.addEventListener('keydown', event => {
    if (listening < 0 || event.code === 'Tab') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat || event.isComposing) return;
    if (event.code === 'Escape') { listening = -1; message.textContent = 'Cancelled.'; render(); return; }
    if (event.ctrlKey || event.metaKey || event.altKey || !allowed(event.code)) {
      message.textContent = 'That key is reserved. Choose another key.';
      return;
    }
    const other = codes.indexOf(event.code);
    if (other >= 0 && other !== listening) {
      message.textContent = 'Lane ' + (other + 1) + ' already uses that key. Choose another.';
      return;
    }
    const lane = listening;
    codes[lane] = event.code;
    save('Lane ' + (lane + 1) + ' uses ' + label(lane) + '.');
  }, true);
  document.getElementById('resetKeybinds').onclick = () => {
    codes.splice(0, 4, ...defaults);
    save('Default lane keys restored.');
  };
  render();
  return {codes, label};
})();

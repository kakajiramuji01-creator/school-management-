import { PAINTS } from './car.js';

const hex = (n) => '#' + n.toString(16).padStart(6, '0');

/** DOM menus and HUD. All game state lives in main.js; this only shows it. */
export class UI {
  constructor({ onAction, onColor, onQuality, onCamera }) {
    this.screens = {
      menu: document.getElementById('menu'),
      pause: document.getElementById('pause'),
      garage: document.getElementById('garage'),
      settings: document.getElementById('settings'),
    };
    this.hudEl = document.getElementById('hud');
    this.touchEl = document.getElementById('touch');
    this.toastEl = document.getElementById('toast');
    this.crashEl = document.getElementById('crash');
    this.speedEl = document.getElementById('speed');
    this.distEl = document.getElementById('dist');
    this.bestEl = document.getElementById('best');
    this.weatherEl = document.getElementById('weather');
    this.toastTimer = 0;

    for (const b of document.querySelectorAll('[data-action]')) {
      b.addEventListener('click', () => onAction(b.dataset.action));
    }

    // Garage colour swatches
    const swatches = document.getElementById('swatches');
    this.swatchBtns = {};
    for (const [name, color] of Object.entries(PAINTS)) {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.title = name;
      b.style.background = hex(color);
      b.setAttribute('aria-label', name);
      b.addEventListener('click', () => onColor(name));
      swatches.appendChild(b);
      this.swatchBtns[name] = b;
    }

    this.qualityBtns = {};
    for (const b of document.querySelectorAll('[data-quality]')) {
      b.addEventListener('click', () => onQuality(b.dataset.quality));
      this.qualityBtns[b.dataset.quality] = b;
    }
    this.cameraBtns = {};
    for (const b of document.querySelectorAll('[data-camera]')) {
      b.addEventListener('click', () => onCamera(b.dataset.camera));
      this.cameraBtns[b.dataset.camera] = b;
    }
  }

  /** Show one overlay screen ('menu', 'pause', 'garage', 'settings') or none (null). */
  showScreen(name) {
    for (const [k, el] of Object.entries(this.screens)) el.hidden = k !== name;
  }

  setHud(visible) {
    this.hudEl.hidden = !visible;
  }

  /** While the car model loads, Play is disabled and a note is shown. */
  setLoading(loading) {
    const play = document.getElementById('play-btn');
    play.disabled = loading;
    document.getElementById('loading-note').hidden = !loading;
  }

  setSound(on) {
    document.getElementById('sound-btn').textContent = on ? '🔊 Sound: On' : '🔇 Sound: Off';
  }

  setTouch(visible) {
    this.touchEl.hidden = !visible;
  }

  setSelectedColor(name) {
    for (const [k, b] of Object.entries(this.swatchBtns)) b.classList.toggle('selected', k === name);
  }

  setSelectedQuality(name) {
    for (const [k, b] of Object.entries(this.qualityBtns)) b.classList.toggle('selected', k === name);
  }

  setSelectedCamera(name) {
    for (const [k, b] of Object.entries(this.cameraBtns)) b.classList.toggle('selected', k === name);
  }

  hud({ speedKmh, km, best, weather, crashed }) {
    this.speedEl.textContent = String(speedKmh);
    this.distEl.textContent = km;
    this.bestEl.textContent = best;
    this.weatherEl.textContent = weather;
    this.crashEl.hidden = !crashed;
  }

  toast(message, ms = 2200) {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }
}

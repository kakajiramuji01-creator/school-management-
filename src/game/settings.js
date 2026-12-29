// Saved in this browser only (localStorage). Nothing leaves the device.
const KEY = 'car-game:v1';
const QUALITIES = ['low', 'medium', 'high'];

export function loadSettings(defaultQuality) {
  const base = { quality: defaultQuality, color: 'red', camera: 'chase', best: 0, sound: true };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    const s = { ...base, ...saved };
    if (!QUALITIES.includes(s.quality)) s.quality = defaultQuality;
    if (s.camera !== 'chase' && s.camera !== 'cockpit') s.camera = 'chase';
    s.best = Number(s.best) || 0;
    s.sound = s.sound !== false;
    return s;
  } catch {
    return base;
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage can be blocked (private mode); the game still works without saving.
  }
}

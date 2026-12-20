// Display preferences belong to this browser, never to a watch or its tape.
// Audio permissions and channel switches are deliberately absent.
const key = 'rose.display.v1';

interface Display {
  amber: boolean;
  split: boolean;
  overhead: boolean;
  plain: boolean;
  contrast: string;
  volume: number;
  shortcuts?: boolean;
  walking?: boolean;
  pauseDoors?: boolean;
}
function valid(d: Partial<Display> | null): d is Display {
  return !!d && typeof d.amber === 'boolean' && typeof d.split === 'boolean' &&
    typeof d.overhead === 'boolean' && typeof d.plain === 'boolean' &&
    (d.contrast === 'auto' || d.contrast === 'regular' || d.contrast === 'high') &&
    (d.pauseDoors === undefined || typeof d.pauseDoors === 'boolean') &&
    (d.walking === undefined || typeof d.walking === 'boolean') &&
    (d.shortcuts === undefined || typeof d.shortcuts === 'boolean') &&
    typeof d.volume === 'number' && Number.isInteger(d.volume) && d.volume >= 0 && d.volume <= 100;
}

export function createDisplay(redraw: () => void) {
  const get = (id: string) => document.getElementById(id)!;
  const check = (id: string) => get(id) as HTMLInputElement;
  const remember = check('remember-display');
  const volume = check('volume');
  const plain = check('plain');
  const shortcuts = check('game-keys');
  const walking = check('walking');
  const pauseDoors = check('pause-doors');
  const theme = get('theme');
  const contrast = get('contrast') as HTMLSelectElement;
  const layout = get('layout');
  const status = get('display-status');
  if (location.protocol === 'file:') status.textContent = 'Local file. Settings may reset on reload. Sound starts off.';
  const caption = status.textContent;
  const wide = matchMedia('(min-width: 761px) and (min-height: 481px)');
  const high = matchMedia('(prefers-contrast: more)');

  let saved: Display | undefined;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const record = JSON.parse(raw);
      if (!valid(record)) throw new Error('Invalid display settings');
      saved = record;
    }
  } catch {
    status.textContent = 'Could not read display settings. Using defaults for this session.';
  }

  let amber = saved?.amber ?? false;
  let split = saved?.split ?? false;
  let overhead = saved?.overhead ?? true;
  plain.checked = saved?.plain ?? false;
  shortcuts.checked = saved?.shortcuts ?? true;
  walking.checked = saved?.walking ?? false;
  // Field view temporarily enables walking. Only explicit changes belong in preferences.
  let preference = walking.checked;
  pauseDoors.checked = saved?.pauseDoors ?? false;
  contrast.value = saved?.contrast ?? 'auto';
  volume.valueAsNumber = saved?.volume ?? 55;
  get('gain-readout').textContent = volume.value + '%';
  remember.checked = !!saved;

  function store() {
    if (!remember.checked) return;
    const settings: Display = {
      amber, split, overhead, plain: plain.checked, contrast: contrast.value, volume: volume.valueAsNumber,
    };
    if (!shortcuts.checked) settings.shortcuts = false;
    if (preference) settings.walking = true;
    if (pauseDoors.checked) settings.pauseDoors = true;
    try {
      localStorage.setItem(key, JSON.stringify(settings));
      status.textContent = caption;
    } catch {
      remember.checked = false;
      status.textContent = 'Could not save settings. Earlier preferences may return on reload.';
    }
  }
  remember.onchange = () => {
    if (remember.checked) return store();
    try {
      localStorage.removeItem(key);
      status.textContent = caption;
    } catch {
      remember.checked = true;
      status.textContent = 'Could not clear saved settings. Check browser storage.';
    }
  };
  window.addEventListener('storage', event => {
    if ((event.key === key || event.key === null) && event.newValue === null) {
      // Forget here too. A later volume change must not recreate the record.
      remember.checked = false;
    }
  });

  function phosphor() {
    document.body.classList.toggle('amber', amber);
    document.body.classList.toggle('contrast', contrast.value === 'high' ||
      (contrast.value === 'auto' && high.matches));
    document.body.classList.toggle('plain', plain.checked);
    theme.setAttribute('aria-pressed', String(amber));
    theme.textContent = amber ? 'Green' : 'Amber';
  }

  // Keep the preference through rotations. Narrow windows always need tabs.
  function syncLayout() {
    layout.hidden = !wide.matches;
    document.body.classList.toggle('split', split && wide.matches);
    layout.setAttribute('aria-pressed', String(split));
    layout.textContent = split ? 'Wide view' : 'Split view';
  }

  // The keyboard can resize the viewport after focus. Reveal the
  // current field again above the dialog footer. Never move focus.
  function revealEditor() {
    if (window.visualViewport && window.visualViewport.scale !== 1) return;
    const field = document.activeElement;
    if (field?.matches('#notes, #seed, #tape-name, #book-search')) {
      field.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  window.addEventListener('resize', revealEditor);
  window.visualViewport?.addEventListener('resize', revealEditor);

  syncLayout();
  phosphor();
  layout.onclick = () => { split = !split; syncLayout(); store(); };
  theme.onclick = () => { amber = !amber; phosphor(); redraw(); store(); };
  plain.onchange = contrast.onchange = () => { phosphor(); redraw(); store(); };
  high.addEventListener('change', () => { phosphor(); redraw(); });
  wide.addEventListener('change', syncLayout);
  volume.addEventListener('change', store);
  shortcuts.addEventListener('change', store);
  walking.addEventListener('change', () => { preference = walking.checked; store(); });
  pauseDoors.addEventListener('change', store);

  return {
    get overhead() { return overhead; },
    // Only the player's toggle changes the stored map. Missing assets or
    // a lost GPU context should stay temporary fallbacks.
    setOverhead(active: boolean) { overhead = active; store(); },
  };
}

// Shared by the continuous walk timer and the overhead stride.
export const strideTime = 250;

// One preference for the walk, phosphor tags, dial and power-on sequence.
// Changing it acts on the current frame as well as the next command.
const system = matchMedia('(prefers-reduced-motion: reduce)');
const plain = document.querySelector<HTMLInputElement>('#plain')!;

export function stillFrames() {
  return system.matches || plain.checked;
}

export function onMotionChange(change: () => void, signal?: AbortSignal) {
  system.addEventListener('change', change, { signal });
  plain.addEventListener('change', change, { signal });
}

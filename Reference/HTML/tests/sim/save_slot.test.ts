import { describe, expect, it } from 'vitest';
import {
  chooseFairBotStep,
  createGame,
  getPlayerView,
  SaveSlot,
  SaveValidationError,
  serializeState,
  sha256Hex,
  step,
  type SimState,
  type SlotStorage,
} from '../../src/sim';

class MemoryStorage implements SlotStorage {
  readonly files = new Map<string, string>();
  read(key: string): string | null {
    return this.files.get(key) ?? null;
  }
  write(key: string, text: string): void {
    this.files.set(key, text);
  }
}

function setup(...saves: string[]) {
  const storage = new MemoryStorage();
  for (const text of saves) expect(new SaveSlot(storage, 'slot.').saveText(text)).toBe(true);
  return { storage, slot: new SaveSlot(storage, 'slot.') };
}

function play(s: SimState, turns: number): SimState {
  for (let i = 0; i < turns && !s.ended; i++) step(s, chooseFairBotStep(getPlayerView(s), { social: true }));
  return s;
}

describe('SHA-256', () => {
  it('matches sha256sum, including multi-block and non-ASCII text', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
    expect(sha256Hex('Mac → 🔥 é')).toBe('192466561ad9308e270c31f42cc3c19b6de2151b4fce1d4a077761b37cd14e9d');
    expect(sha256Hex('\ud800')).toBe(sha256Hex('\ufffd'));
  });
});

describe('Two generations', () => {
  it('starts empty, then alternates entries and loads the newest', () => {
    const { storage, slot } = setup();
    expect(slot.loadText()).toBeNull();
    expect(slot.recovered).toBe(false);
    for (const [i, text] of ['one', 'two', 'three'].entries()) {
      expect(slot.saveText(text)).toBe(true);
      expect(slot.revision).toBe(i + 1);
      expect(slot.loadText()).toBe(text);
    }
    expect(storage.read('slot.0')).toContain('\nthree');
    expect(storage.read('slot.1')).toContain('\ntwo');
    expect(slot.saveText('')).toBe(false);
  });

  it("uses GameKit's file format", () => {
    const { storage, slot } = setup();
    storage.write('slot.1', '7 6c58e907068444d5fbdc02a051e87d995eff616f96ebe76bc6dffb08bb40fbc0\n{"a":"é"}');
    expect(slot.loadText()).toBe('{"a":"é"}');
    expect(slot.revision).toBe(7);
    slot.saveText('next');
    expect(storage.read('slot.0')).toBe(`8 ${sha256Hex('8\nnext')}\nnext`);
  });

  it('continues from what another instance saved', () => {
    const { storage, slot } = setup('one');
    slot.loadText();
    new SaveSlot(storage, 'slot.').saveText('two');
    slot.saveText('three');
    expect(slot.revision).toBe(3);
    expect(storage.read('slot.1')).toContain('\ntwo');
  });
});

describe('Damage recovery', () => {
  const damage: Record<string, (raw: string) => string> = {
    'cut short': (raw) => raw.slice(0, -3),
    emptied: () => '',
    'changed by one character': (raw) => raw.slice(0, -1) + (raw.endsWith('x') ? 'y' : 'x'),
    'given a higher revision': (raw) => raw.replace(/^\d+/, '99'),
    'replaced by other text': () => '{"not":"a slot"}\n',
  };

  for (const [how, apply] of Object.entries(damage)) {
    it(`survives either entry being ${how}, and the next save repairs it`, () => {
      // 'older' is slot.0 and 'newer' is slot.1.
      for (const [key, expected, revision] of [['slot.1', 'older', 2], ['slot.0', 'newer', 3]] as const) {
        const { storage, slot } = setup('older', 'newer');
        storage.write(key, apply(storage.read(key)!));
        expect(slot.loadText()).toBe(expected);
        expect(slot.recovered).toBe(true);
        expect(slot.saveText('repaired')).toBe(true);
        expect(slot.revision).toBe(revision);
        expect(storage.read(key)).toContain('\nrepaired');
        expect(slot.loadText()).toBe('repaired');
        expect(slot.recovered).toBe(false);
      }
    });
  }

  it('reports nothing to load when both entries are damaged, and can save again', () => {
    const { storage, slot } = setup('older', 'newer');
    storage.write('slot.0', 'junk');
    storage.write('slot.1', 'junk');
    expect(slot.loadGame()).toBeNull();
    expect(slot.recovered).toBe(true);
    expect(slot.saveText('fresh')).toBe(true);
    expect(slot.loadText()).toBe('fresh');
  });

  it('keeps the previous save when a write is interrupted, refused or silently dropped', () => {
    const failures: ((s: MemoryStorage, key: string, text: string) => void)[] = [
      (s, key, text) => {
        s.files.set(key, text.slice(0, text.length / 2));
        throw new Error('power cut');
      },
      () => {
        throw new Error('quota exceeded');
      },
      () => {},
      (s, key, text) => void s.files.set(key, text.slice(0, -1)),
    ];
    for (const fail of failures) {
      const { storage } = setup('older', 'newer');
      const broken: SlotStorage = {
        read: (key) => storage.read(key),
        write: (key, text) => fail(storage, key, text),
      };
      expect(new SaveSlot(broken, 'slot.').saveText('lost')).toBe(false);
      expect(new SaveSlot(storage, 'slot.').loadText()).toBe('newer');
    }
  });

  it('treats an unreadable entry as damaged', () => {
    const { storage } = setup('older', 'newer');
    const slot = new SaveSlot(
      {
        read: (key) => {
          if (key === 'slot.1') throw new Error('unreadable');
          return storage.read(key);
        },
        write: () => {},
      },
      'slot.',
    );
    expect(slot.loadText()).toBe('older');
    expect(slot.recovered).toBe(true);
  });
});

describe('Saved games', () => {
  it('stores the v10 save text unchanged', () => {
    const { slot } = setup();
    const s = play(createGame(1982), 20);
    expect(slot.saveGame(s)).toBe(true);
    expect(slot.loadText()).toBe(serializeState(s));
    expect(JSON.parse(slot.loadText()!).version).toBe(10);
  });

  it('continues identically, random draws included, after a load and after a recovery', () => {
    for (const adversary of ['classic', 'adaptive'] as const) {
      for (const seed of [0, 7, 1982]) {
        const { storage, slot } = setup();
        const live = play(createGame(seed, { adversary }), 8);
        slot.saveGame(live);
        play(live, 1);
        slot.saveGame(live);
        play(live, 200);
        const ending = serializeState(live);

        const loaded = slot.loadGame()!;
        expect(serializeState(play(loaded, 200))).toBe(ending);

        storage.write('slot.1', storage.read('slot.1')!.slice(0, 500));
        const recovered = slot.loadGame()!;
        expect(recovered.turn).toBeLessThanOrEqual(8);
        expect(slot.recovered).toBe(true);
        expect(serializeState(play(recovered, 200))).toBe(ending);
      }
    }
  });

  it('refuses an intact save from a newer version, and leaves it stored', () => {
    const { storage, slot } = setup();
    const s = createGame(1);
    slot.saveGame(s);
    slot.saveText(serializeState(s).replace('"version":10', '"version":11'));
    const before = new Map(storage.files);
    expect(() => slot.loadGame()).toThrow(SaveValidationError);
    expect(storage.files).toEqual(before);
  });
});

import { createTuning, TUNING_DEFS, type Tuning, type TuningDef } from '../config/tuning';

export interface DebugHooks {
  changed(): void;
  colliders(on: boolean): void;
  timeScale(v: number): void;
}

/** Live sliders for every tuning value. Only loaded with `?debug`. */
export class DebugPanel {
  private readonly readout: HTMLElement;
  private readonly sync: (() => void)[] = [];

  constructor(
    private readonly tuning: Tuning,
    hooks: DebugHooks,
  ) {
    const root = document.createElement('aside');
    root.className = 'debug';
    root.innerHTML = '<header>Debug</header><pre></pre><div class="debug-tools"></div>';
    this.readout = root.querySelector('pre') as HTMLElement;
    const tools = root.querySelector('.debug-tools') as HTMLElement;

    const button = (label: string, run: (b: HTMLButtonElement) => void): void => {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = () => {
        run(b);
        b.blur();
      };
      tools.append(b);
    };
    button('Copy values', (b) => {
      navigator.clipboard.writeText(JSON.stringify(this.tuning, null, 2)).then(
        () => (b.textContent = 'Copied'),
        () => (b.textContent = 'Copy failed'),
      );
    });
    button('Reset all', () => {
      const fresh = createTuning();
      for (const g of Object.keys(fresh) as (keyof Tuning)[]) Object.assign(this.tuning[g], fresh[g]);
      this.sync.forEach((f) => f());
      hooks.changed();
    });
    let shown = false;
    button('Colliders', () => hooks.colliders((shown = !shown)));
    let slow = false;
    button('Slow motion', () => hooks.timeScale((slow = !slow) ? 0.2 : 1));

    for (const [group, entries] of Object.entries(TUNING_DEFS)) {
      const section = document.createElement('details');
      section.innerHTML = `<summary>${group}</summary>`;
      const values = this.tuning[group as keyof Tuning] as Record<string, number>;
      for (const [key, def] of Object.entries(entries as Record<string, TuningDef>)) {
        const row = document.createElement('label');
        const slider = document.createElement('input');
        Object.assign(slider, { type: 'range', min: def.min, max: def.max, step: def.step });
        const value = document.createElement('output');
        const show = (): void => {
          slider.value = String(values[key]);
          value.textContent = String(values[key]);
          row.classList.toggle('changed', values[key] !== def.value);
        };
        slider.oninput = () => {
          values[key] = Number(slider.value);
          show();
          hooks.changed();
        };
        // Hand the arrow keys back to the truck once the slider is let go.
        slider.onchange = () => slider.blur();
        row.append(key, value, slider);
        section.append(row);
        this.sync.push(show);
        show();
      }
      root.append(section);
    }
    document.body.append(root);
  }

  update(text: string): void {
    this.readout.textContent = text;
  }
}

import type { CarSnapshot, SessionSnapshot } from '../game/types';
import { TYRES, tyreColor } from '../game/tyres';
import { formatLapTime } from '../core/format';

interface RowRefs {
  el: HTMLElement;
  pos: HTMLElement;
  delta: HTMLElement;
  code: HTMLElement;
  sectors: [HTMLElement, HTMLElement, HTMLElement];
  tyreLetter: HTMLElement;
  tyreAge: HTMLElement;
  gap: HTMLElement;
  note: HTMLElement;
}

/**
 * Broadcast-style running order. Rows are absolutely positioned and moved with
 * GPU transforms, so position changes animate like the real F1 tower.
 */
export class Leaderboard {
  private rows = new Map<string, RowRefs>();
  private driversKey = '';
  private compact: boolean | null = null;
  private expanded = false;
  private rowH = 28;
  private visibleCount = 0;
  private defaultH = 28;
  private total = 22;

  constructor(
    private root: HTMLElement,
    private opts: { toggle?: HTMLButtonElement | null; title?: HTMLElement | null; sub?: HTMLElement | null } = {},
  ) {
    opts.toggle?.addEventListener('click', () => {
      this.expanded = !this.expanded;
      if (this.opts.toggle) {
        this.opts.toggle.textContent = this.expanded ? 'TOP 6' : `ALL ${this.total}`;
        this.opts.toggle.setAttribute('aria-pressed', String(this.expanded));
      }
      this.relayout();
    });
  }

  reset(): void {
    this.rows.clear();
    this.driversKey = '';
    this.root.innerHTML = '';
    this.expanded = false;
    if (this.opts.toggle) {
      this.opts.toggle.hidden = true;
      this.opts.toggle.textContent = `ALL ${this.total}`;
      this.opts.toggle.setAttribute('aria-pressed', 'false');
    }
    if (this.opts.sub) this.opts.sub.textContent = 'INTERVAL';
  }

  private build(cars: CarSnapshot[]): void {
    this.total = cars.length;
    if (this.opts.toggle) this.opts.toggle.textContent = this.expanded ? 'TOP 6' : `ALL ${this.total}`;
    this.root.innerHTML = '';
    this.rows.clear();
    for (const car of cars) {
      const el = document.createElement('div');
      el.className = 'lb-row';
      el.dataset.driver = car.driverId;
      el.style.setProperty('--team', car.teamColor);
      el.innerHTML = `
        <span class="lb-pos">${car.position}</span>
        <span class="lb-bar"></span>
        <span class="lb-code">${car.code}</span>
        <span class="lb-sectors" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="lb-tyre"><b>${car.tyre}</b><small>0</small></span>
        <span class="lb-gap">—</span>
        <span class="lb-note"></span>
        <span class="lb-delta"></span>`;
      el.querySelector<HTMLElement>('.lb-bar')!.style.background = car.teamColor;
      this.root.appendChild(el);
      const sectors = [...el.querySelectorAll<HTMLElement>('.lb-sectors i')] as [HTMLElement, HTMLElement, HTMLElement];
      this.rows.set(car.driverId, {
        el,
        pos: el.querySelector<HTMLElement>('.lb-pos')!,
        delta: el.querySelector<HTMLElement>('.lb-delta')!,
        code: el.querySelector<HTMLElement>('.lb-code')!,
        sectors,
        tyreLetter: el.querySelector<HTMLElement>('.lb-tyre b')!,
        tyreAge: el.querySelector<HTMLElement>('.lb-tyre small')!,
        gap: el.querySelector<HTMLElement>('.lb-gap')!,
        note: el.querySelector<HTMLElement>('.lb-note')!,
      });
    }
    this.driversKey = cars.map((c) => c.driverId).join(',');
    this.measure();
  }

  private measure(): void {
    const first = this.root.firstElementChild as HTMLElement | null;
    const h = first ? first.getBoundingClientRect().height : 0;
    if (h > 4) this.defaultH = h;
    this.rowH = this.defaultH;
  }

  private shouldCompact(): boolean {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const touch = document.body.classList.contains('touch-device');
    return w < 900 || h < 760 || (touch && (w < 1280 || h < 900));
  }

  private applyMode(): void {
    const compact = this.shouldCompact();
    const medium = !compact && window.innerHeight < 910;
    if (compact !== this.compact) {
      this.compact = compact;
      this.root.classList.toggle('is-compact', compact);
      if (this.opts.toggle) this.opts.toggle.hidden = !compact;
      this.measure();
    }
    if (this.root.classList.contains('is-medium') !== medium) {
      this.root.classList.toggle('is-medium', medium);
      this.measure();
    }
    this.root.classList.toggle('is-expanded', this.expanded && compact);
  }

  update(snap: SessionSnapshot): void {
    const cars = snap.cars;
    const key = cars.map((c) => c.driverId).join(',');
    if (key !== this.driversKey) this.build(cars);
    this.applyMode();
    if (this.opts.title) this.opts.title.textContent = snap.mode === 'quali' ? 'QUALIFYING' : 'LIVE TIMING';
    if (this.opts.sub) this.opts.sub.textContent = snap.mode === 'quali' ? 'BEST LAP' : 'INTERVAL';
    const n = cars.length;
    const playerPos = snap.playerPosition || 1;
    const compact = !!this.compact;
    const showAll = !compact || this.expanded;

    // Choose which rows stay visible in compact mode: top 3, the player, and nearby cars.
    const visible = new Set<number>();
    if (showAll) {
      for (let i = 1; i <= n; i++) visible.add(i);
    } else {
      for (const p of [1, 2, 3, playerPos, playerPos - 1, playerPos + 1]) {
        if (p >= 1 && p <= n) visible.add(p);
      }
      for (let p = 4; visible.size < 6 && p <= n; p++) visible.add(p);
      // Keep the set contiguous enough to make sense in the tower.
    }
    const visiblePositions = [...visible].sort((a, b) => a - b);
    this.visibleCount = visiblePositions.length;
    const height = this.expanded
      ? Math.min(n * this.rowH, Math.max(160, Math.round(window.innerHeight * 0.62)))
      : this.visibleCount * this.rowH;
    this.root.style.height = `${height}px`;

    cars.forEach((car, index) => {
      const row = this.rows.get(car.driverId);
      if (!row) return;
      const hidden = !showAll && !visible.has(car.position);
      const slot = showAll || !hidden ? visiblePositions.indexOf(car.position) : -1;
      row.el.classList.toggle('is-away', hidden || slot < 0);
      row.el.classList.toggle('is-player', car.isPlayer);
      row.el.classList.toggle('is-fastest', car.fastest);
      row.el.classList.toggle('is-out', car.status === 'dsq' || car.status === 'retired');
      row.el.classList.toggle('is-pit', car.inPit);
      row.el.style.transform = `translate3d(0, ${(slot < 0 ? Math.min(index, n - 1) : slot) * this.rowH}px, 0)`;
      row.el.style.zIndex = car.isPlayer ? '3' : '1';

      row.el.dataset.pos = String(car.position);
      if (row.pos.textContent !== String(car.position)) row.pos.textContent = String(car.position);
      if (row.code.textContent !== car.code) row.code.textContent = car.code;

      // Position movement versus the starting grid.
      const change = snap.mode === 'race' && !car.inPit ? car.positionChange : 0;
      if (change !== 0 && car.status !== 'dsq') {
        const up = change > 0;
        row.delta.textContent = up ? '▲' : '▼';
        row.delta.className = `lb-delta ${up ? 'is-up' : 'is-down'}`;
        if (!compact || this.expanded) row.delta.title = `${up ? 'Gained' : 'Lost'} ${Math.abs(change)} place${Math.abs(change) > 1 ? 's' : ''} since the grid`;
      } else {
        row.delta.textContent = '';
        row.delta.className = 'lb-delta';
      }

      // Sector mini-strip.
      for (let s = 0; s < 3; s++) {
        const v = car.sectors[s];
        let cls = 's-none';
        if (v === 5) cls = 's-bad';
        else if (v === 2) cls = 's-purple';
        else if (v === 1) cls = 's-green';
        else if (v === 3) cls = 's-yellow';
        const target = row.sectors[s];
        if (target.className !== cls) target.className = cls;
      }

      // Tyre compound and age.
      const tColor = tyreColor(car.tyre);
      if (row.tyreLetter.textContent !== car.tyre) {
        row.tyreLetter.textContent = car.tyre;
        row.tyreLetter.style.color = tColor;
        row.tyreLetter.style.borderColor = tColor;
      }
      const ageText = car.isGhost ? '' : String(car.tyreAgeLaps);
      if (row.tyreAge.textContent !== ageText) row.tyreAge.textContent = ageText;
      row.tyreLetter.title = `${TYRES[car.tyre].name} — ${TYRES[car.tyre].short}`;

      // Gap / lap time.
      let gapText: string;
      if (snap.mode === 'quali') {
        gapText = car.bestLap != null ? formatLapTime(car.bestLap) : '—';
      } else {
        gapText = car.intervalText || '—';
      }
      if (row.gap.textContent !== gapText) row.gap.textContent = gapText;
      row.gap.classList.toggle('is-pit', car.inPit);

      // Pit / penalty / status badge.
      let note = '';
      let noteCls = 'lb-note';
      if (car.status === 'dsq') { note = 'DSQ'; noteCls += ' is-dsq'; }
      else if (car.status === 'retired') { note = 'OUT'; noteCls += ' is-dsq'; }
      else if (snap.mode === 'race') {
        if (car.inPit) { note = 'PIT'; noteCls += ' is-pit'; }
        else if (car.penaltySeconds > 0) { note = `+${car.penaltySeconds}s`; noteCls += ' is-pen'; }
        else if (car.finished) { note = 'FIN'; noteCls += ' is-fin'; }
      }
      if (row.note.textContent !== note) row.note.textContent = note;
      if (row.note.className !== noteCls) row.note.className = noteCls;
      row.el.title = `${car.position}. ${car.name} · ${car.teamName} · ${TYRES[car.tyre].name}`;
    });
  }

  /** Re-run layout without new data (used on window resize / expand). */
  relayout(): void {
    if (this.compact !== null) {
      this.compact = null; // force class + measurement refresh
    }
  }

  get isExpanded(): boolean {
    return this.expanded;
  }
}

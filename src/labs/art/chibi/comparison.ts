import { appearanceFor, CENTRE, FOOT, WIDTH, HEIGHT } from '../../../art/prototype/player';
import { noise2, PixelBuffer } from '../../../art/pixel';
import { showBusts } from './bust';
import { showLookbook } from './lookbook';
import { CARRIERS, chibiCarry, releasedCarry, type Resolution } from './carry';
import { STUDY_STRIPS } from './strips';

type Texture = (buf: PixelBuffer) => HTMLCanvasElement;

// One quiet, repeating patch of mown turf. Both versions stand over the same marks.
function turf(texture: Texture): string {
  const b = new PixelBuffer(192, 96);
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      const u = (x + y * 2) % b.w;
      b.set(x, y, u % 96 < 48 ? 0x578c52 : 0x50844f);
      if (u < 5) b.set(x, y, 0xbfdb95, 0.45);
      if (noise2(x, y, 1400) > 0.97) b.set(x, y, 0x274338, 0.24);
    }
  }
  return texture(b).toDataURL();
}

const options = [
  ['chibi', 'Drawing', { 44: '44 × 42', 88: '88 × 84', 176: '176 × 168' }],
  ['facing', 'Facing', { left: 'Left', right: 'Right' }],
  ['detail', 'Detail', { 4: '4×', 8: '8×' }],
] as const;

export function setupComparison(root: HTMLElement, texture: Texture) {
  const url = new URL(location.href);
  const direct = url.searchParams.has('chibi');
  const initial = url.searchParams.get('chibi');
  let resolution: Resolution = initial === '44' ? 44 : initial === '176' ? 176 : 88;
  let left = url.searchParams.get('facing') === 'left';
  let zoom = url.searchParams.get('detail') === '8' ? 8 : 4;

  const positions = CARRIERS.map(c => c.position).join(', ');
  const sprite = (index: number, study: boolean) => `<span class="carrier" data-player="${index}" data-version="${study ? 'chibi' : 'released'}"></span>`;
  const lineup = (study: boolean) => `
    <figure>
      <figcaption>${study ? 'Chibi' : 'Released'} <span>1×</span></figcaption>
      <div class="turf" role="img" aria-label="${study ? 'Chibi' : 'Released'} at match size, ${positions}">
        ${CARRIERS.map((_, i) => sprite(i, study)).join('')}
      </div>
    </figure>`;
  root.innerHTML = `
    <div class="drawing-options">
      ${options.map(([key, label, values]) => `
        <div role="group" aria-label="${label}"><span>${label}</span>
          ${Object.entries(values).map(([value, text]) => `<button data-${key}="${value}">${text}</button>`).join('')}
        </div>`).join('')}
    </div>
    <div class="actual-size">${lineup(false)}${lineup(true)}</div>
    <div class="detail-grid">${CARRIERS.map(({ position }, i) => `
      <figure>
        <figcaption>${position} <span class="detail-scale"></span></figcaption>
        <div class="turf" role="img" aria-label="${position}, released and chibi">${sprite(i, false)}${sprite(i, true)}</div>
      </figure>`).join('')}
    </div>
    <p class="note">Both sides wear Harbour navy and red. The chibi drawing adds pale shorts and a pale V, with the ball tucked under one arm. Use 176 × 168 to inspect the original pixels.</p>
    <details class="busts">
      <summary>Compare squad and card portraits</summary>
      <p>Compare the existing 48 × 52 face and the 80 × 80 study in the same row and card slots. The pitch shows the 88 px carry at half scale. Look for the different jaws, mouths and ear tape in the first two rows.</p>
      <div class="bust-grid"></div>
    </details>
    <details class="busts lookbook">
      <summary>Lookbook: hats, glasses, piercings and paint</summary>
      <p>About eight players in ten wear one of these. The art key decides which.</p>
      <div class="look-grid"></div>
    </details>`;

  const busts = root.querySelector<HTMLDetailsElement>('.busts')!;
  busts.ontoggle = () => {
    if (busts.open) showBusts(busts.querySelector<HTMLElement>('.bust-grid')!, texture);
  };

  const looks = root.querySelector<HTMLDetailsElement>('.lookbook')!;
  looks.ontoggle = () => {
    if (looks.open) showLookbook(looks.querySelector<HTMLElement>('.look-grid')!, appearanceFor('demo-978', 'prop'), STUDY_STRIPS[0]!.kit, texture);
  };

  root.style.setProperty('--centre', `${CENTRE}px`);
  root.style.setProperty('--foot', `${FOOT}px`);
  root.style.setProperty('--frame-w', `${WIDTH}px`);
  root.style.setProperty('--frame-h', `${HEIGHT}px`);

  function show() {
    root.hidden = false;
    if (!root.style.getPropertyValue('--grass')) root.style.setProperty('--grass', `url(${turf(texture)})`);
    root.classList.toggle('face-left', left);
    root.classList.toggle('magnified', zoom === 8);
    root.style.setProperty('--zoom', String(zoom));
    for (const span of root.querySelectorAll('.detail-scale')) span.textContent = `${zoom}×`;
    const choices = { chibi: String(resolution), facing: left ? 'left' : 'right', detail: String(zoom) };
    for (const [key, value] of Object.entries(choices)) {
      for (const button of root.querySelectorAll<HTMLButtonElement>(`[data-${key}]`)) {
        button.setAttribute('aria-pressed', String(button.dataset[key] === value));
      }
      url.searchParams.set(key, value);
    }
    // The normal and magnified views share the same drawing.
    const frames = new Map<string, PixelBuffer>();
    for (const field of root.querySelectorAll<HTMLElement>('.carrier')) {
      const player = CARRIERS[Number(field.dataset.player)];
      const study = field.dataset.version === 'chibi';
      if (field.querySelector('canvas')?.width !== (study ? resolution : WIDTH)) {
        const key = player.id + field.dataset.version;
        const pixels = frames.get(key) ?? (study ? chibiCarry(player, resolution) : releasedCarry(player));
        frames.set(key, pixels);
        field.replaceChildren(texture(pixels));
      }
    }
    if (location.protocol !== 'file:') history.replaceState(history.state, '', url);
  }

  for (const button of root.querySelectorAll('button')) {
    button.onclick = () => {
      if (button.dataset.chibi) resolution = Number(button.dataset.chibi) as Resolution;
      if (button.dataset.facing) left = button.dataset.facing === 'left';
      if (button.dataset.detail) zoom = Number(button.dataset.detail);
      show();
    };
  }

  function hide() {
    if (root.hidden) return;
    root.hidden = true;
    for (const [key] of options) url.searchParams.delete(key);
    if (location.protocol !== 'file:') history.replaceState(history.state, '', url);
  }
  return { direct, show, hide };
}

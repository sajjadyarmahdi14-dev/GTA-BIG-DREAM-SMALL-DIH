import * as THREE from 'three';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create 2D canvas context for procedural textures');
  }
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  srgb = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// Deterministic PRNG so textures look crisp & consistent across reloads
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface WorldTextures {
  asphalt: THREE.CanvasTexture;
  roadStripNS: THREE.CanvasTexture;
  roadStripEW: THREE.CanvasTexture;
  intersection: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  plaza: THREE.CanvasTexture;
  stuccoFacade: THREE.CanvasTexture;
  brickFacade: THREE.CanvasTexture;
  glassFacade: THREE.CanvasTexture;
  stuccoEmissive: THREE.CanvasTexture;
  brickEmissive: THREE.CanvasTexture;
  glassEmissive: THREE.CanvasTexture;
  industrialFacade: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  dispose: () => void;
}

export class TextureFactory {
  public static createAll(): WorldTextures {
    const all: THREE.CanvasTexture[] = [];
    const track = (t: THREE.CanvasTexture): THREE.CanvasTexture => {
      all.push(t);
      return t;
    };

    const asphalt = track(this.createAsphaltTexture());
    const roadStripNS = track(this.createRoadStripTexture(false));
    const roadStripEW = track(this.createRoadStripTexture(true));
    const intersection = track(this.createIntersectionTexture());
    const sidewalk = track(this.createSidewalkTexture());
    const grass = track(this.createGrassTexture());
    const plaza = track(this.createPlazaTexture());
    const stuccoFacade = track(this.createWindowFacadeTexture('#c9b08e', '#9c8364', 101));
    const brickFacade = track(this.createBrickFacadeTexture(202));
    const glassFacade = track(this.createGlassOfficeTexture(303));
    const stuccoEmissive = track(this.createWindowEmissiveMask(4, 4, 22, 24, 44, 46, 1101, 0.56));
    const brickEmissive = track(this.createWindowEmissiveMask(4, 4, 24, 22, 48, 44, 1202, 0.52));
    const glassEmissive = track(this.createGlassEmissiveMask(6, 6, 1303));
    const industrialFacade = track(this.createIndustrialTexture(404));
    const woodCrate = track(this.createCrateTexture(505));
    const concrete = track(this.createConcreteTexture(606));
    const bark = track(this.createBarkTexture(707));

    return {
      asphalt,
      roadStripNS,
      roadStripEW,
      intersection,
      sidewalk,
      grass,
      plaza,
      stuccoFacade,
      brickFacade,
      glassFacade,
      stuccoEmissive,
      brickEmissive,
      glassEmissive,
      industrialFacade,
      woodCrate,
      concrete,
      bark,
      dispose: () => {
        for (const t of all) t.dispose();
      },
    };
  }

  private static paintAsphaltBase(ctx: CanvasRenderingContext2D, size: number, seed: number): void {
    const rand = mulberry32(seed);
    ctx.fillStyle = '#2d3036';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 4500; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const shade = 36 + Math.floor(rand() * 34);
      ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  private static createAsphaltTexture(): THREE.CanvasTexture {
    const size = 256;
    const [canvas, ctx] = makeCanvas(size, size);
    this.paintAsphaltBase(ctx, size, 11);
    return finalizeTexture(canvas, 8, 8);
  }

  private static createRoadStripTexture(horizontal: boolean): THREE.CanvasTexture {
    const size = 256;
    const [canvas, ctx] = makeCanvas(size, size);
    this.paintAsphaltBase(ctx, size, horizontal ? 22 : 33);

    if (horizontal) {
      // Subtle tire wear bands
      ctx.fillStyle = 'rgba(18, 20, 24, 0.25)';
      ctx.fillRect(0, 48, size, 32);
      ctx.fillRect(0, 176, size, 32);
      // White shoulder edge lines
      ctx.fillStyle = '#d9dcd8';
      ctx.fillRect(0, 10, size, 6);
      ctx.fillRect(0, size - 16, size, 6);
      // Double dashed amber center line
      ctx.fillStyle = '#e5af35';
      for (let x = 12; x < size; x += 64) {
        ctx.fillRect(x, size / 2 - 7, 36, 5);
        ctx.fillRect(x, size / 2 + 2, 36, 5);
      }
    } else {
      ctx.fillStyle = 'rgba(18, 20, 24, 0.25)';
      ctx.fillRect(48, 0, 32, size);
      ctx.fillRect(176, 0, 32, size);
      ctx.fillStyle = '#d9dcd8';
      ctx.fillRect(10, 0, 6, size);
      ctx.fillRect(size - 16, 0, 6, size);
      ctx.fillStyle = '#e5af35';
      for (let y = 12; y < size; y += 64) {
        ctx.fillRect(size / 2 - 7, y, 5, 36);
        ctx.fillRect(size / 2 + 2, y, 5, 36);
      }
    }

    return finalizeTexture(canvas, 1, 1);
  }

  private static createIntersectionTexture(): THREE.CanvasTexture {
    const size = 256;
    const [canvas, ctx] = makeCanvas(size, size);
    this.paintAsphaltBase(ctx, size, 44);

    // Crosswalk zebra stripes on all 4 sides
    ctx.fillStyle = '#dedbd2';
    const stripeCount = 6;
    const margin = 34;
    const span = size - margin * 2;
    const step = span / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      const pos = margin + i * step + 5;
      // Top & bottom crosswalks
      ctx.fillRect(pos, 8, step * 0.56, 26);
      ctx.fillRect(pos, size - 34, step * 0.56, 26);
      // Left & right crosswalks
      ctx.fillRect(8, pos, 26, step * 0.56);
      ctx.fillRect(size - 34, pos, 26, step * 0.56);
    }

    // Subtle stop box markings
    ctx.strokeStyle = 'rgba(222, 219, 210, 0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(42, 42, size - 84, size - 84);

    return finalizeTexture(canvas, 1, 1);
  }

  private static createSidewalkTexture(): THREE.CanvasTexture {
    const size = 256;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(55);

    ctx.fillStyle = '#a49f94';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 2500; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const v = 140 + Math.floor(rand() * 38);
      ctx.fillStyle = `rgb(${v}, ${v - 4}, ${v - 10})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Concrete slab joints
    ctx.strokeStyle = 'rgba(65, 62, 56, 0.55)';
    ctx.lineWidth = 3;
    for (let p = 0; p <= size; p += 64) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    return finalizeTexture(canvas, 4, 4);
  }

  private static createGrassTexture(): THREE.CanvasTexture {
    const size = 256;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(66);

    ctx.fillStyle = '#537338';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 6000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const g = 92 + Math.floor(rand() * 50);
      const r = Math.floor(g * 0.72 + rand() * 14);
      const b = Math.floor(g * 0.45);
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(x, y, 2, 3);
    }

    return finalizeTexture(canvas, 12, 12);
  }

  private static createPlazaTexture(): THREE.CanvasTexture {
    const size = 256;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(77);

    ctx.fillStyle = '#c4a987';
    ctx.fillRect(0, 0, size, size);

    const tile = 32;
    for (let y = 0; y < size; y += tile) {
      for (let x = 0; x < size; x += tile) {
        const tint = (rand() - 0.5) * 18;
        ctx.fillStyle = `rgb(${194 + tint}, ${166 + tint}, ${132 + tint})`;
        ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
      }
    }

    ctx.strokeStyle = 'rgba(90, 72, 52, 0.45)';
    ctx.lineWidth = 2;
    for (let p = 0; p <= size; p += tile) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    return finalizeTexture(canvas, 6, 6);
  }

  private static createWindowFacadeTexture(
    baseHex: string,
    trimHex: string,
    seed: number,
  ): THREE.CanvasTexture {
    const size = 512;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(seed);

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    // Subtle plaster noise
    for (let i = 0; i < 3500; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(rand() * size, rand() * size, 3, 3);
    }

    const cols = 4;
    const rows = 4;
    const cellW = size / cols;
    const cellH = size / rows;

    for (let r = 0; r < rows; r++) {
      // Floor cornice stripe
      ctx.fillStyle = trimHex;
      ctx.fillRect(0, r * cellH, size, 10);

      for (let c = 0; c < cols; c++) {
        const wx = c * cellW + 22;
        const wy = r * cellH + 24;
        const ww = cellW - 44;
        const wh = cellH - 46;

        // Frame
        ctx.fillStyle = '#403932';
        ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);

        // Glass interior (warm lit or cool shaded)
        const lit = rand() > 0.65;
        ctx.fillStyle = lit ? '#e0b878' : '#2a3744';
        ctx.fillRect(wx, wy, ww, wh);

        // Reflection slash
        ctx.fillStyle = lit ? 'rgba(255, 245, 210, 0.35)' : 'rgba(145, 185, 215, 0.22)';
        ctx.fillRect(wx + 4, wy + 4, ww * 0.42, wh - 8);

        // Mullion crossbars
        ctx.fillStyle = '#332d28';
        ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh);
        ctx.fillRect(wx, wy + wh * 0.52, ww, 4);

        // Window sill
        ctx.fillStyle = '#d7cab6';
        ctx.fillRect(wx - 6, wy + wh + 2, ww + 12, 7);
      }
    }

    return finalizeTexture(canvas, 1, 1);
  }

  private static createBrickFacadeTexture(seed: number): THREE.CanvasTexture {
    const size = 512;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(seed);

    ctx.fillStyle = '#8b4a3a';
    ctx.fillRect(0, 0, size, size);

    // Brick courses
    const bh = 16;
    const bw = 32;
    for (let y = 0; y < size; y += bh) {
      const offset = (y / bh) % 2 === 0 ? 0 : bw / 2;
      for (let x = -bw; x < size + bw; x += bw) {
        const shade = Math.floor((rand() - 0.5) * 26);
        ctx.fillStyle = `rgb(${140 + shade}, ${72 + Math.floor(shade * 0.5)}, ${55 + Math.floor(shade * 0.4)})`;
        ctx.fillRect(x + offset + 1, y + 1, bw - 2, bh - 2);
      }
    }

    // Arched/lintel windows
    const cols = 4;
    const rows = 4;
    const cellW = size / cols;
    const cellH = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx = c * cellW + 24;
        const wy = r * cellH + 22;
        const ww = cellW - 48;
        const wh = cellH - 44;

        ctx.fillStyle = '#bfb4a4';
        ctx.fillRect(wx - 5, wy - 9, ww + 10, 9);
        ctx.fillRect(wx - 5, wy + wh, ww + 10, 6);

        ctx.fillStyle = rand() > 0.72 ? '#e5be7d' : '#242e38';
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = '#473c35';
        ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh);
      }
    }

    return finalizeTexture(canvas, 1, 1);
  }

  private static createGlassOfficeTexture(seed: number): THREE.CanvasTexture {
    const size = 512;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(seed);

    ctx.fillStyle = '#243542';
    ctx.fillRect(0, 0, size, size);

    const cols = 6;
    const rows = 6;
    const cw = size / cols;
    const ch = size / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 4;
        const y = r * ch + 4;
        const w = cw - 8;
        const h = ch - 8;

        const grad = ctx.createLinearGradient(x, y, x + w, y + h);
        const warm = rand() > 0.75;
        grad.addColorStop(0, warm ? '#98a69e' : '#4a7088');
        grad.addColorStop(1, warm ? '#5b6b73' : '#233b4d');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, w, h);

        // Spandrel band
        ctx.fillStyle = '#18222b';
        ctx.fillRect(x, y + h - 12, w, 12);
      }
    }

    return finalizeTexture(canvas, 1, 1);
  }

  private static createIndustrialTexture(seed: number): THREE.CanvasTexture {
    const size = 256;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(seed);

    ctx.fillStyle = '#6f757c';
    ctx.fillRect(0, 0, size, size);

    for (let x = 0; x < size; x += 16) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(x, 0, 6, size);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
      ctx.fillRect(x + 8, 0, 5, size);
    }

    // Weathering grime
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(40, 36, 32, ${0.05 + rand() * 0.1})`;
      ctx.fillRect(rand() * size, rand() * size, 6, 18);
    }

    // Safety yellow-black stripe near bottom
    ctx.fillStyle = '#d49a2a';
    ctx.fillRect(0, size - 22, size, 16);
    ctx.fillStyle = '#202226';
    for (let x = -20; x < size + 20; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, size - 22);
      ctx.lineTo(x + 14, size - 22);
      ctx.lineTo(x + 6, size - 6);
      ctx.lineTo(x - 8, size - 6);
      ctx.closePath();
      ctx.fill();
    }

    return finalizeTexture(canvas, 2, 1);
  }

  private static createCrateTexture(seed: number): THREE.CanvasTexture {
    const size = 128;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(seed);

    ctx.fillStyle = '#9b6e41';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(60, 35, 14, 0.15)' : 'rgba(220, 175, 120, 0.1)';
      ctx.fillRect(0, rand() * size, size, 2);
    }

    ctx.strokeStyle = '#603e20';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, size - 10, size - 10);
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.lineTo(size - 10, size - 10);
    ctx.stroke();

    return finalizeTexture(canvas, 1, 1);
  }

  private static createConcreteTexture(seed: number): THREE.CanvasTexture {
    const size = 128;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(seed);

    ctx.fillStyle = '#8b8a84';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 900; i++) {
      const c = 115 + Math.floor(rand() * 45);
      ctx.fillStyle = `rgb(${c}, ${c}, ${c - 4})`;
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }
    return finalizeTexture(canvas, 2, 2);
  }

  private static createBarkTexture(seed: number): THREE.CanvasTexture {
    const size = 128;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(seed);

    ctx.fillStyle = '#5a4431';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = rand() > 0.4 ? '#3f2e20' : '#735840';
      ctx.fillRect(rand() * size, rand() * size, 3, 14 + rand() * 18);
    }
    return finalizeTexture(canvas, 1, 2);
  }

  private static createWindowEmissiveMask(
    cols: number,
    rows: number,
    padX512: number,
    padY512: number,
    insetW512: number,
    insetH512: number,
    seed: number,
    litChance: number,
  ): THREE.CanvasTexture {
    const size = 256;
    const scale = size / 512;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(seed);

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    const cellW = size / cols;
    const cellH = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (rand() > litChance) continue;
        const wx = c * cellW + padX512 * scale;
        const wy = r * cellH + padY512 * scale;
        const ww = cellW - insetW512 * scale;
        const wh = cellH - insetH512 * scale;

        const warmth = rand();
        ctx.fillStyle =
          warmth > 0.72
            ? '#ffe6a8'
            : warmth > 0.35
              ? '#ffc56b'
              : '#cfe4ff';
        ctx.fillRect(wx, wy, ww, wh);

        // Dark mullion silhouette inside lit window
        ctx.fillStyle = '#181410';
        ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
        ctx.fillRect(wx, wy + wh * 0.52, ww, 2);
      }
    }

    return finalizeTexture(canvas, 1, 1);
  }

  private static createGlassEmissiveMask(
    cols: number,
    rows: number,
    seed: number,
  ): THREE.CanvasTexture {
    const size = 256;
    const scale = size / 512;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(seed);

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    const cw = size / cols;
    const ch = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (rand() > 0.64) continue;
        const x = c * cw + 4 * scale;
        const y = r * ch + 4 * scale;
        const w = cw - 8 * scale;
        const h = ch - 16 * scale;
        const tone = rand();
        ctx.fillStyle =
          tone > 0.65
            ? '#ffd789'
            : tone > 0.3
              ? '#b7e6ff'
              : '#ffe8b8';
        ctx.fillRect(x, y, w, h);
      }
    }

    return finalizeTexture(canvas, 1, 1);
  }
}

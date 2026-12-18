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
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const isTouch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0;
  tex.anisotropy = isTouch ? 4 : 8;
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
  storefrontFacade: THREE.CanvasTexture;
  stuccoEmissive: THREE.CanvasTexture;
  brickEmissive: THREE.CanvasTexture;
  glassEmissive: THREE.CanvasTexture;
  storefrontEmissive: THREE.CanvasTexture;
  industrialFacade: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  crackedGlass: THREE.CanvasTexture;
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
    const storefrontFacade = track(this.createStorefrontGlassTexture(355));
    const stuccoEmissive = track(this.createWindowEmissiveMask(4, 4, 22, 24, 44, 46, 1101, 0.4));
    const brickEmissive = track(this.createWindowEmissiveMask(4, 4, 24, 22, 48, 44, 1202, 0.38));
    const glassEmissive = track(this.createGlassEmissiveMask(6, 6, 1303));
    const storefrontEmissive = track(this.createStorefrontEmissiveMask(355));
    const industrialFacade = track(this.createIndustrialTexture(404));
    const woodCrate = track(this.createCrateTexture(505));
    const concrete = track(this.createConcreteTexture(606));
    const bark = track(this.createBarkTexture(707));
    const crackedGlass = track(this.createCrackedGlassTexture(808));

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
      storefrontFacade,
      stuccoEmissive,
      brickEmissive,
      glassEmissive,
      storefrontEmissive,
      industrialFacade,
      woodCrate,
      concrete,
      bark,
      crackedGlass,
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

    ctx.fillStyle = '#b6b0a6';
    ctx.fillRect(0, 0, size, size);

    // Large architectural limestone flags (2x2 major panels, subtle micro-variation)
    const tile = 128;
    for (let ty = 0; ty < size; ty += tile) {
      for (let tx = 0; tx < size; tx += tile) {
        const shift = Math.floor((rand() - 0.5) * 9);
        ctx.fillStyle = `rgb(${180 + shift}, ${175 + shift}, ${166 + shift})`;
        ctx.fillRect(tx, ty, tile, tile);
      }
    }

    for (let i = 0; i < 3600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const v = 156 + Math.floor(rand() * 34);
      ctx.fillStyle = `rgba(${v}, ${v - 4}, ${v - 8}, 0.55)`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Softly recessed expansion joints (natural limestone look, avoids harsh grid noise)
    for (let p = 0; p < size; p += tile) {
      ctx.fillStyle = 'rgba(226, 222, 214, 0.22)';
      ctx.fillRect(p + 2, 0, 2, size);
      ctx.fillRect(0, p + 2, size, 2);

      ctx.fillStyle = 'rgba(72, 68, 62, 0.24)';
      ctx.fillRect(p, 0, 2, size);
      ctx.fillRect(0, p, size, 2);
    }

    return finalizeTexture(canvas, 6, 6);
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
      // Floor stone stringcourse stripe with highlight + shadow
      ctx.fillStyle = trimHex;
      ctx.fillRect(0, r * cellH, size, 12);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, r * cellH + 12, size, 4);

      for (let c = 0; c < cols; c++) {
        const wx = c * cellW + 22;
        const wy = r * cellH + 24;
        const ww = cellW - 44;
        const wh = cellH - 46;

        // Deep masonry reveal shadow
        ctx.fillStyle = 'rgba(18, 15, 12, 0.35)';
        ctx.fillRect(wx - 6, wy - 6, ww + 12, wh + 14);

        // Dark bronze outer casing
        ctx.fillStyle = '#332e29';
        ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);

        // Glass interior (warm interior gradient or cool sky reflection)
        const lit = rand() > 0.65;
        const wGrad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        if (lit) {
          wGrad.addColorStop(0, '#f3d28e');
          wGrad.addColorStop(1, '#c48d46');
        } else {
          wGrad.addColorStop(0, '#364b5e');
          wGrad.addColorStop(1, '#1a2530');
        }
        ctx.fillStyle = wGrad;
        ctx.fillRect(wx, wy, ww, wh);

        // Glazing sky highlight slash
        ctx.fillStyle = lit ? 'rgba(255, 248, 220, 0.38)' : 'rgba(165, 205, 235, 0.22)';
        ctx.fillRect(wx + 4, wy + 4, ww * 0.38, wh - 8);

        // Mullion crossbars
        ctx.fillStyle = '#26221e';
        ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh);
        ctx.fillRect(wx, wy + wh * 0.52, ww, 4);

        // Stone window header & sill
        ctx.fillStyle = '#ded3c1';
        ctx.fillRect(wx - 7, wy - 10, ww + 14, 7);
        ctx.fillRect(wx - 6, wy + wh + 2, ww + 12, 8);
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

        ctx.fillStyle = '#cdc3b4';
        ctx.fillRect(wx - 6, wy - 10, ww + 12, 10);
        ctx.fillRect(wx - 6, wy + wh, ww + 12, 7);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(wx - 4, wy + wh + 7, ww + 8, 4);

        const lit = rand() > 0.72;
        ctx.fillStyle = lit ? '#e8c07a' : '#212c38';
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = lit ? 'rgba(255,244,210,0.32)' : 'rgba(135,175,210,0.18)';
        ctx.fillRect(wx + 3, wy + 3, ww * 0.4, wh - 6);
        ctx.fillStyle = '#382f2a';
        ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh);
        ctx.fillRect(wx, wy + wh * 0.48, ww, 3);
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

    return finalizeTexture(canvas, 1, 1);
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
        const wGrad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        if (warmth > 0.72) {
          wGrad.addColorStop(0, '#f2d08c');
          wGrad.addColorStop(1, '#9e6c32');
        } else if (warmth > 0.35) {
          wGrad.addColorStop(0, '#e2a658');
          wGrad.addColorStop(1, '#7c4c22');
        } else {
          wGrad.addColorStop(0, '#9fc8ee');
          wGrad.addColorStop(1, '#486c8c');
        }
        ctx.fillStyle = wGrad;
        ctx.fillRect(wx, wy, ww, wh);

        // Subtle partial blind/curtain on ~40% of lit panes
        if (rand() > 0.58) {
          ctx.fillStyle = 'rgba(18, 16, 14, 0.52)';
          ctx.fillRect(wx, wy, ww, wh * 0.36);
        }

        // Dark mullion silhouette inside lit window
        ctx.fillStyle = '#14110d';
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
        if (rand() > 0.48) continue;
        const x = c * cw + 4 * scale;
        const y = r * ch + 4 * scale;
        const w = cw - 8 * scale;
        const h = ch - 16 * scale;
        const tone = rand();
        ctx.fillStyle =
          tone > 0.65
            ? '#e8c47a'
            : tone > 0.3
              ? '#9ed0f0'
              : '#efd9a8';
        ctx.fillRect(x, y, w, h);
        // Venetian blind / floor slab subtlety so skyscrapers aren't solid neon blocks
        ctx.fillStyle = 'rgba(20, 24, 32, 0.26)';
        ctx.fillRect(x, y + h * 0.55, w, h * 0.45);
      }
    }

    return finalizeTexture(canvas, 1, 1);
  }

  private static createStorefrontGlassTexture(seed: number): THREE.CanvasTexture {
    const w = 256;
    const h = 128;
    const [canvas, ctx] = makeCanvas(w, h);
    const rand = mulberry32(seed);

    // Rich dark interior glass backdrop with subtle warm overhead shop interior depth
    const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
    baseGrad.addColorStop(0, '#18242e');
    baseGrad.addColorStop(0.28, '#283c4c');
    baseGrad.addColorStop(0.66, '#1f2d38');
    baseGrad.addColorStop(1, '#12181f');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle warm interior depth glow under soffit & display silhouette blocks
    const warmGrad = ctx.createLinearGradient(0, 12, 0, h * 0.72);
    warmGrad.addColorStop(0, 'rgba(255, 208, 138, 0.28)');
    warmGrad.addColorStop(1, 'rgba(255, 196, 120, 0.04)');
    ctx.fillStyle = warmGrad;
    ctx.fillRect(10, 14, w - 20, h * 0.62);

    // Display silhouette depth shapes (counters/racks faintly visible inside)
    ctx.fillStyle = 'rgba(10, 14, 18, 0.42)';
    for (let sx = 18; sx < w - 30; sx += 44) {
      const sh = 24 + Math.floor(rand() * 20);
      ctx.fillRect(sx, h - 18 - sh, 28, sh);
    }

    // Crisp diagonal glass sky specular reflection streak
    ctx.fillStyle = 'rgba(176, 218, 248, 0.16)';
    ctx.beginPath();
    ctx.moveTo(28, 4);
    ctx.lineTo(74, 4);
    ctx.lineTo(36, h - 8);
    ctx.lineTo(10, h - 8);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(148, 4);
    ctx.lineTo(176, 4);
    ctx.lineTo(142, h - 8);
    ctx.lineTo(122, h - 8);
    ctx.closePath();
    ctx.fill();

    // Vertical slender window muntin dividers + bottom dark kickplate
    ctx.fillStyle = '#20262c';
    ctx.fillRect(w * 0.33 - 2, 0, 4, h);
    ctx.fillRect(w * 0.67 - 2, 0, 4, h);
    ctx.fillRect(0, h - 14, w, 14);

    return finalizeTexture(canvas, 1, 1);
  }

  private static createStorefrontEmissiveMask(seed: number): THREE.CanvasTexture {
    const w = 256;
    const h = 128;
    const [canvas, ctx] = makeCanvas(w, h);
    const rand = mulberry32(seed + 19);

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    // Warm overhead boutique ceiling light glow (framed by vertical panes, dark silhouettes)
    const glow = ctx.createLinearGradient(0, 10, 0, h * 0.78);
    glow.addColorStop(0, '#ffcf86');
    glow.addColorStop(0.55, '#c48642');
    glow.addColorStop(1, '#20140a');
    ctx.fillStyle = glow;
    ctx.fillRect(8, 12, w - 16, h * 0.74);

    ctx.fillStyle = '#0c0a08';
    ctx.fillRect(w * 0.33 - 2, 0, 4, h);
    ctx.fillRect(w * 0.67 - 2, 0, 4, h);
    for (let sx = 18; sx < w - 30; sx += 44) {
      const sh = 24 + Math.floor(rand() * 20);
      ctx.fillRect(sx, h - 18 - sh, 28, sh);
    }
    ctx.fillRect(0, h - 14, w, 14);

    return finalizeTexture(canvas, 1, 1);
  }

  private static createCrackedGlassTexture(seed: number): THREE.CanvasTexture {
    const size = 256;
    const [canvas, ctx] = makeCanvas(size, size);
    const rand = mulberry32(seed);

    ctx.fillStyle = 'rgba(130, 175, 200, 0.24)';
    ctx.fillRect(0, 0, size, size);

    const cx = size * (0.42 + rand() * 0.16);
    const cy = size * (0.42 + rand() * 0.16);

    ctx.strokeStyle = 'rgba(235, 248, 255, 0.92)';
    ctx.lineWidth = 2.2;
    const rays = 14;
    for (let i = 0; i < rays; i++) {
      const ang = (i / rays) * Math.PI * 2 + (rand() - 0.5) * 0.25;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      let px = cx;
      let py = cy;
      for (let s = 1; s <= 4; s++) {
        const step = (size * 0.14) * s;
        const j = (rand() - 0.5) * 14;
        px = cx + Math.cos(ang) * step + Math.sin(ang) * j;
        py = cy + Math.sin(ang) * step - Math.cos(ang) * j;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(210, 238, 255, 0.72)';
    for (const r of [24, 52, 86, 118]) {
      ctx.beginPath();
      for (let i = 0; i <= 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const rr = r * (0.88 + rand() * 0.24);
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    return finalizeTexture(canvas, 1, 1);
  }
}

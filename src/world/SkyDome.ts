import * as THREE from 'three';

export interface SkyPalette {
  zenith: THREE.Color;
  midSky: THREE.Color;
  horizon: THREE.Color;
  ground: THREE.Color;
  sun: THREE.Color;
}

export interface SkyDomeController {
  mesh: THREE.Mesh;
  update: (
    sunDir: THREE.Vector3,
    palette: SkyPalette,
    nightFactor: number,
    sunStrength: number,
  ) => void;
}

export function createSkyDomeController(sunDirection: THREE.Vector3): SkyDomeController {
  const geo = new THREE.SphereGeometry(420, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDirection.clone().normalize() },
      uZenithColor: { value: new THREE.Color('#2d6aa6') },
      uMidSkyColor: { value: new THREE.Color('#86a9c4') },
      uHorizonColor: { value: new THREE.Color('#e3b178') },
      uGroundColor: { value: new THREE.Color('#7a5f47') },
      uSunColor: { value: new THREE.Color('#ffe5a3') },
      uNightFactor: { value: 0 },
      uSunStrength: { value: 1 },
    },
    vertexShader: `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      uniform float uSunStrength;
      varying vec3 vLocalDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        float h = dir.y;

        vec3 sky;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.24, h);
          float t2 = smoothstep(0.2, 0.85, h);
          sky = mix(uHorizonColor, uMidSkyColor, t1);
          sky = mix(sky, uZenithColor, t2);
        } else {
          sky = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.25, h));
        }

        float sunAmt = max(dot(dir, uSunDir), 0.0);
        float halo = pow(sunAmt, 12.0) * 0.42 * uSunStrength;
        float disc = smoothstep(0.9965, 0.9988, sunAmt) * 1.15 * uSunStrength;
        vec3 finalCol = sky + uSunColor * (halo + disc);

        if (uNightFactor > 0.04 && h > 0.06) {
          vec2 uv = floor((dir.xz / (h + 0.35)) * 120.0);
          float star = smoothstep(0.992, 0.999, hash21(uv));
          float elevationMask = smoothstep(0.06, 0.32, h);
          finalCol += vec3(0.82, 0.89, 1.0) * (star * uNightFactor * elevationMask * 0.95);
        }

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    update: (sunDir, palette, nightFactor, sunStrength) => {
      mat.uniforms.uSunDir.value.copy(sunDir).normalize();
      mat.uniforms.uZenithColor.value.copy(palette.zenith);
      mat.uniforms.uMidSkyColor.value.copy(palette.midSky);
      mat.uniforms.uHorizonColor.value.copy(palette.horizon);
      mat.uniforms.uGroundColor.value.copy(palette.ground);
      mat.uniforms.uSunColor.value.copy(palette.sun);
      mat.uniforms.uNightFactor.value = nightFactor;
      mat.uniforms.uSunStrength.value = sunStrength;
    },
  };
}

export function createSkyDome(sunDirection: THREE.Vector3): THREE.Mesh {
  return createSkyDomeController(sunDirection).mesh;
}

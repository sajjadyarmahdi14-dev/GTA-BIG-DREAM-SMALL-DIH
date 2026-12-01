import * as THREE from 'three';

export function createSkyDome(sunDirection: THREE.Vector3): THREE.Mesh {
  const geo = new THREE.SphereGeometry(480, 32, 20);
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
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      varying vec3 vWorldPos;

      void main() {
        vec3 dir = normalize(vWorldPos);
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
        float halo = pow(sunAmt, 12.0) * 0.42;
        float disc = smoothstep(0.9965, 0.9988, sunAmt) * 1.15;
        vec3 finalCol = sky + uSunColor * (halo + disc);

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

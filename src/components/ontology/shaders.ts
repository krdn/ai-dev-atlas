import * as THREE from 'three';

/**
 * Palantir-grade 3D/4D 시네마틱 엔지니어링 커스텀 GLSL 셰이더 5종.
 * 외부 텍스처/CDN 없이 순수 수학·절차적 GLSL만으로 유리 데크, 광섬유 흐름,
 * 프레넬 림 글로우, 하드 게이트 육각 방어막 쉴드 돔, 4D 충격파 링을 렌더링한다.
 */

/** 1. 반투명 아키텍처 유리 데크 좌표 격자 + 테두리 발광 림 셰이더 */
export function createGlassDeckShaderMaterial(
  colorHex: string,
  width = 29.0,
  depth = 16.4,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
      uOpacity: { value: 0.72 },
      uSize: { value: new THREE.Vector2(width, depth) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uOpacity;
      uniform vec2 uSize;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float gridLine(vec2 coord, float stepSize, float thickness) {
        vec2 g = abs(fract(coord / stepSize - 0.5) - 0.5) / thickness;
        float line = min(g.x, g.y);
        return 1.0 - clamp(line, 0.0, 1.0);
      }

      void main() {
        vec2 local = (vUv - 0.5) * uSize;
        vec2 edgeDist = (0.5 - abs(vUv - 0.5)) * uSize;
        float minEdge = min(edgeDist.x, edgeDist.y);

        // 미세 좌표 격자(1.2m) + 주 격자(4.8m)
        float minorGrid = gridLine(local, 1.2, 0.032) * 0.14;
        float majorGrid = gridLine(local, 4.8, 0.026) * 0.32;

        // X/Z 중앙 십자 기준선
        float axisX = (1.0 - smoothstep(0.0, 0.055, abs(local.y))) * 0.22;
        float axisZ = (1.0 - smoothstep(0.0, 0.055, abs(local.x))) * 0.18;

        // 베벨 유리 테두리 발광 림
        float borderRim = 1.0 - smoothstep(0.0, 0.24, minEdge);
        float innerBevel = (1.0 - smoothstep(0.24, 0.75, minEdge)) * 0.28;

        // 전면/좌측 미세 스캔 펄스
        float scan = 0.04 * (0.5 + 0.5 * sin(local.x * 0.25 - uTime * 0.8));

        // 어두운 유리 베이스 (Bloom threshold 0.76 이하 유지)
        vec3 glassBase = vec3(0.032, 0.058, 0.112) + uColor * (0.07 + innerBevel * 0.25 + scan);
        vec3 gridCol = uColor * (minorGrid + majorGrid + axisX + axisZ) * 0.82;
        vec3 rimCol = mix(uColor, vec3(0.88, 0.96, 1.0), 0.35) * borderRim * 0.92;

        vec3 finalCol = glassBase + gridCol + rimCol;
        float alpha = clamp(
          (0.24 + minorGrid * 0.55 + majorGrid * 0.75 + innerBevel * 0.45 + borderRim * 0.85) * uOpacity,
          0.0,
          0.92
        );

        gl_FragColor = vec4(finalCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 2. 광섬유 방향성 에너지 흐름 셰이더 (활성/최단경로/4D TubeGeometry 전용) */
export function createFiberOpticTubeShaderMaterial(
  colorHex: string,
  speed = 1.35,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uSpeed: { value: speed },
      uOpacity: { value: 0.92 },
      uIntensity: { value: 1.35 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uSpeed;
      uniform float uOpacity;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        // 원통 중심 코어 밝기 + 가장자리 부드러운 감쇠 (양수 밑 하한 보장으로 모바일 GLSL ES 안전성 확보)
        float ndv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0001, 1.0);
        float core = pow(ndv, 0.65);

        // source -> target 방향 흐르는 광섬유 에너지 패킷 2중 파동
        float flowA = fract(vUv.x * 2.4 - uTime * uSpeed);
        float pulseA = smoothstep(0.55, 0.96, flowA) * (1.0 - smoothstep(0.96, 1.0, flowA));

        float flowB = fract(vUv.x * 4.8 - uTime * (uSpeed * 1.45) + 0.35);
        float pulseB = smoothstep(0.72, 0.97, flowB) * (1.0 - smoothstep(0.97, 1.0, flowB)) * 0.55;

        float energy = 0.42 + (pulseA + pulseB) * 1.35;
        vec3 hotCore = mix(uColor, vec3(1.0, 0.99, 0.96), clamp((pulseA + pulseB) * 0.68, 0.0, 0.85));
        vec3 col = hotCore * energy * uIntensity * (0.55 + 0.65 * core);

        float alpha = clamp((0.36 + (pulseA + pulseB) * 0.64) * core * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 3. 프레넬(Fresnel) 입체 림 글로우 셰이더 */
export function createFresnelRimShaderMaterial(
  colorHex: string,
  power = 2.4,
  intensity = 1.05,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uPower: { value: power },
      uIntensity: { value: intensity },
      uOpacity: { value: 0.72 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uPower;
      uniform float uIntensity;
      uniform float uOpacity;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        float ndv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
        float rimBase = max(0.0001, 1.0 - ndv);
        float fresnel = pow(rimBase, max(0.1, uPower));
        vec3 col = uColor * fresnel * uIntensity;
        float alpha = clamp(fresnel * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 4. 하드 게이트 육각 방어막 쉴드 돔 셰이더
 * 평시(uAlert=0.18) 은은한 에너지 막 → 4D 차단 시(uAlert=1.0) 강렬한 육각 격자 돔 발광
 */
export function createHexShieldDomeShaderMaterial(
  colorHex = '#f59e0b',
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uAlert: { value: 0.18 },
      uOpacity: { value: 0.88 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vLocalPos = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uAlert;
      uniform float uOpacity;
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      // 절차적 육각 타일 경계 거리 계산
      float hexEdge(vec2 p) {
        p *= 1.0;
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 a = mod(p, r) - h;
        vec2 b = mod(p - h, r) - h;
        vec2 gv = dot(a, a) < dot(b, b) ? a : b;
        vec2 ap = abs(gv);
        float d = max(dot(ap, normalize(r)), ap.x);
        return smoothstep(0.41, 0.495, d);
      }

      void main() {
        float ndv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
        float oneMinusNdv = clamp(1.0 - ndv, 0.0, 1.0);
        float fresnel = oneMinusNdv * oneMinusNdv;

        // 구면 투영 좌표에 육각 방어막 패턴 생성 (극점 atan(0.0, 0.0) 미정의 방지 가드 — PM-02)
        float azAngle = length(vLocalPos.xz) < 1e-5 ? 0.0 : atan(vLocalPos.z, vLocalPos.x);
        float az = azAngle / 3.14159265;
        float el = asin(clamp(vLocalPos.y, -1.0, 1.0)) / 1.5707963;
        vec2 hexUv = vec2(az * 7.5, el * 5.2);
        float hexLine = hexEdge(hexUv);

        // 차단 시 수직 에너지 스캔 파동 (정수 3제곱을 곱셈으로 계산해 pow NaN 원천 차단)
        float wave = clamp(0.5 + 0.5 * sin(vLocalPos.y * 10.0 - uTime * (2.6 + uAlert * 4.5)), 0.0, 1.0);
        float waveBand = (wave * wave * wave) * (0.25 + uAlert * 0.85);

        float shieldStrength = mix(0.24, 1.48, uAlert);
        float pattern = hexLine * (0.45 + uAlert * 0.95) + fresnel * (0.65 + uAlert * 0.85) + waveBand * 0.42;

        vec3 hotCol = mix(uColor, vec3(1.0, 0.94, 0.72), uAlert * 0.45 * hexLine);
        vec3 finalCol = hotCol * pattern * shieldStrength;

        float alpha = clamp((hexLine * 0.42 + fresnel * 0.55 + waveBand * 0.22) * mix(0.24, 0.95, uAlert) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(finalCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 5. 4D 방사형 충격파 확장 링 셰이더 */
export function createShockwaveRingShaderMaterial(
  colorHex = '#f43f5e',
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0.35 },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.9 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float dist = length(centered);
        if (dist > 1.0) discard;

        // 주 파동 선단 + 보조 내측 파동 (음수 밑 pow 금지: d * d 제곱식 사용 — PM-02)
        float leadDelta = (dist - 0.84) * 14.0;
        float secondaryDelta = (dist - 0.58) * 10.0;
        float lead = exp(-leadDelta * leadDelta);
        float secondary = exp(-secondaryDelta * secondaryDelta) * 0.42;
        float radialFade = (1.0 - smoothstep(0.88, 1.0, dist)) * smoothstep(0.15, 0.45, dist);

        // 미세한 펄스 각도 모듈레이션 (중심 영벡터 atan(0.0, 0.0) 경계 가드 — PM-02)
        float ang = length(centered) < 1e-5 ? 0.0 : atan(centered.y, centered.x);
        float ticks = 0.85 + 0.15 * sin(ang * 16.0 - uTime * 3.0);

        float intensity = (lead * 1.35 + secondary) * ticks;
        vec3 col = mix(uColor, vec3(1.0, 0.96, 0.92), lead * 0.48) * intensity * 1.25;
        float alpha = clamp((lead + secondary + radialFade * 0.12) * (1.0 - uProgress * 0.45) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

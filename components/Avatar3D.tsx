"use client";

// Harvey en 3D: cabeza humana real escaneada con "piel de luz" (textura y relieve del escaneo),
// busto de traje, ojos cian, partículas, anillos de energía y estados animados.
// Modelo y texturas: "Lee Perry-Smith" (Infinite-Realities, CC BY 3.0), de los ejemplos de three.js.

import { useEffect, useRef, useState } from "react";
import type * as T from "three";
import type { Estado } from "./Core";

export type EstadoAvatar = Estado | "ejecutando" | "error";

type Paleta = { a: string; b: string; ojo: string; escaneo: number; agitacion: number; giro: number; brillo: number };
const PALETAS: Record<EstadoAvatar, Paleta> = {
  espera: { a: "#57d6ff", b: "#7d6bff", ojo: "#7fe9ff", escaneo: 0.12, agitacion: 0, giro: 0.25, brillo: 0.95 },
  escuchando: { a: "#ffbd5c", b: "#3fb8ff", ojo: "#ffd27a", escaneo: 0.3, agitacion: 0.12, giro: 0.6, brillo: 1.05 },
  pensando: { a: "#a596ff", b: "#3fb8ff", ojo: "#b9a8ff", escaneo: 0.9, agitacion: 0.2, giro: 1.4, brillo: 1.0 },
  hablando: { a: "#6fe6ff", b: "#9d7dff", ojo: "#a8f3ff", escaneo: 0.2, agitacion: 0.04, giro: 0.5, brillo: 1.1 },
  ejecutando: { a: "#4df2c2", b: "#3fb8ff", ojo: "#9dffe4", escaneo: 1.6, agitacion: 0.3, giro: 2.4, brillo: 1.1 },
  error: { a: "#ff5a6e", b: "#ff9a5a", ojo: "#ff8a8a", escaneo: 0.5, agitacion: 0.8, giro: 0.3, brillo: 0.9 },
};

// Mandíbula: baja la zona bajo los labios según uBoca (solo en la cabeza).
const GLSL_BOCA = /* glsl */ `
  uniform float uBoca, uConBoca;
  uniform vec3 uLabio; // (y de los labios, z de la cara, ancho)
  vec3 mover(vec3 p) {
    float w = smoothstep(uLabio.x + 0.02, uLabio.x - 0.07, p.y)
            * smoothstep(uLabio.y - 0.95, uLabio.y - 0.5, p.z)
            * (1.0 - smoothstep(uLabio.z * 0.6, uLabio.z, abs(p.x)))
            * (1.0 - smoothstep(uLabio.x - 0.75, uLabio.x - 1.0, p.y)) * uConBoca;
    p.y -= w * uBoca * 0.13;
    p.z -= w * uBoca * 0.04;
    return p;
  }
`;

// Desvanecido: la cabeza se funde hacia abajo; el torso hacia la base.
const GLSL_CORTE = /* glsl */ `
  uniform float uCabeza;
  float corte(float y) {
    return uCabeza > 0.5 ? smoothstep(-0.92, -0.6, y) : smoothstep(-2.8, -1.9, y);
  }
`;

const VERT_PIEL = /* glsl */ `
  attribute vec4 tangent;
  varying vec3 vN, vT, vB, vVista, vPos;
  varying vec2 vUv;
  ${GLSL_BOCA}
  void main() {
    vec3 p = mover(position);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vN = normalize(normalMatrix * normal);
    vT = normalize(normalMatrix * tangent.xyz);
    vB = cross(vN, vT) * tangent.w;
    vVista = -mv.xyz;
    vUv = uv;
    vPos = p;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG_PIEL = /* glsl */ `
  uniform sampler2D uMapa, uRelieve;
  uniform float uUsaMapa, uUsaRelieve, uTraje, uTiempo, uEscaneo, uBrillo;
  uniform vec3 uColorA, uColorB;
  varying vec3 vN, vT, vB, vVista, vPos;
  varying vec2 vUv;
  ${GLSL_CORTE}
  void main() {
    vec3 N = normalize(vN);
    if (uUsaRelieve > 0.5) {
      vec3 tn = texture2D(uRelieve, vUv).xyz * 2.0 - 1.0;
      N = normalize(mat3(normalize(vT), normalize(vB), N) * tn);
    }
    vec3 V = normalize(vVista);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.2);
    float clave = max(dot(N, normalize(vec3(-0.45, 0.55, 0.75))), 0.0);
    float relleno = max(dot(N, normalize(vec3(0.7, -0.15, 0.5))), 0.0) * 0.3;
    float piel = uUsaMapa > 0.5 ? dot(texture2D(uMapa, vUv).rgb, vec3(0.3, 0.59, 0.11)) : 0.5;
    float traje = 0.0;
    if (uTraje > 0.5) {
      // Solapas en V, camisa y corbata dibujadas con luz.
      float t = clamp((-0.86 - vPos.y) / 1.05, 0.0, 1.0);
      float borde = 0.36 - t * 0.32;
      float frente = smoothstep(0.15, 0.4, vPos.z);
      float bajo = step(vPos.y, -0.84);
      float solapa = (1.0 - smoothstep(0.0, 0.022, abs(abs(vPos.x) - borde))) * frente * bajo * step(-1.95, vPos.y);
      float camisa = (1.0 - smoothstep(borde - 0.02, borde, abs(vPos.x))) * frente * bajo * step(-1.92, vPos.y);
      float corbata = (1.0 - smoothstep(0.035, 0.05, abs(vPos.x))) * frente * step(vPos.y, -0.92);
      float costura = (1.0 - smoothstep(0.0, 0.02, abs(abs(vPos.x) - 1.05))) * step(vPos.y, -1.2) * 0.5;
      traje = solapa * 1.3 + corbata * 0.5 + costura;
      piel = 0.3 + camisa * 0.45 - corbata * 0.25;
    }
    vec3 col = mix(uColorB, uColorA, smoothstep(-2.2, 0.9, vPos.y));
    float banda = smoothstep(0.95, 1.0, fract(vPos.y * 0.35 - uTiempo * uEscaneo));
    float lineas = 0.86 + 0.14 * step(0.5, fract(gl_FragCoord.y * 0.5));
    vec3 c = col * (0.1 + clave * 0.95 + relleno) * (0.3 + piel * 1.35)
           + col * fres * 1.25 + col * banda * 0.55 + col * traje * 0.7;
    c *= lineas;
    float a = (uTraje > 0.5 ? 0.3 + fres * 0.6 + traje * 0.3 : 0.72 + fres * 0.28) * corte(vPos.y);
    if (uTraje > 0.5) c *= 0.75;
    if (a < 0.01) discard;
    gl_FragColor = vec4(c * uBrillo, a);
  }
`;

const VERT_PUNTOS = /* glsl */ `
  attribute vec3 aNormal;
  attribute float aAzar;
  uniform float uTiempo, uTam, uPixel, uAgitacion;
  varying float vFres, vY, vAzar;
  ${GLSL_BOCA}
  void main() {
    vec3 p = mover(position) + aNormal * 0.012;
    p += aNormal * sin(uTiempo * 3.0 + aAzar * 40.0) * uAgitacion * 0.03;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec3 n = normalize(normalMatrix * aNormal);
    vFres = 1.0 - abs(dot(n, normalize(-mv.xyz)));
    vY = p.y; vAzar = aAzar;
    gl_PointSize = uTam * uPixel * (0.5 + aAzar * 0.9) * (7.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG_PUNTOS = /* glsl */ `
  uniform vec3 uColorA, uColorB;
  uniform float uTiempo, uEscaneo, uBrillo;
  varying float vFres, vY, vAzar;
  ${GLSL_CORTE}
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.05, d);
    float banda = smoothstep(0.93, 1.0, fract(vY * 0.35 - uTiempo * uEscaneo)) * 1.4;
    float chispa = step(0.98, fract(vAzar * 91.0 + uTiempo * 0.7)) * 1.2;
    vec3 col = mix(uColorB, uColorA, smoothstep(-2.2, 0.9, vY));
    float lum = 0.15 + vFres * 0.8 + banda + chispa;
    gl_FragColor = vec4(col * lum, a * min(lum, 1.5) * uBrillo * 0.55 * corte(vY));
  }
`;

const VERT_ENERGIA = /* glsl */ `
  attribute float aAzar;
  uniform float uTiempo, uTam, uPixel;
  varying float vAlfa;
  void main() {
    vec3 p = position;
    p.y = -2.7 + mod(p.y + 2.7 + uTiempo * (0.12 + aAzar * 0.25), 4.2);
    p.x += sin(uTiempo * 0.6 + aAzar * 20.0) * 0.06;
    vAlfa = smoothstep(-2.7, -2.0, p.y) * (1.0 - smoothstep(0.6, 1.5, p.y)) * 0.6;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = uTam * uPixel * (0.5 + aAzar) * (7.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG_ENERGIA = /* glsl */ `
  uniform vec3 uColorA, uColorB;
  uniform float uBrillo;
  varying float vAlfa;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(mix(uColorB, uColorA, 0.5), smoothstep(0.5, 0.0, d) * vAlfa * uBrillo);
  }
`;

function texturaBrillo(THREE: typeof T) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.25, "rgba(255,255,255,0.6)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Torso de traje: cuello → hombros redondeados → pecho, como superficie.
function geometriaTorso(THREE: typeof T, filas: number, columnas: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  const perfil = (y: number) => {
    if (y > -0.7) {
      const t = (-0.5 - y) / 0.2;
      return { w: 0.25 + t * 0.03, d: 0.25 + t * 0.02, z: -0.1 };
    }
    if (y > -1.05) {
      const t = (-0.7 - y) / 0.35;
      const s = Math.pow(Math.sin((t * Math.PI) / 2), 0.5);
      return { w: 0.28 + (1.12 - 0.28) * s, d: 0.27 + (0.44 - 0.27) * s, z: -0.1 + 0.05 * s };
    }
    const t = Math.min(1, (-1.05 - y) / 1.75);
    return { w: 1.12 + 0.08 * Math.sin(t * Math.PI * 0.8) - 0.06 * t, d: 0.44 + 0.06 * Math.sin(t * Math.PI), z: -0.05 };
  };
  const yArriba = -0.5;
  const yAbajo = -2.8;
  for (let i = 0; i <= filas; i++) {
    const y = yArriba + (yAbajo - yArriba) * (i / filas);
    const { w, d, z } = perfil(y);
    for (let j = 0; j <= columnas; j++) {
      const th = (j / columnas) * Math.PI * 2;
      const c = Math.cos(th);
      const s = Math.sin(th);
      const n = 2.2; // superelipse: hombros levemente cuadrados
      const x = w * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
      const zz = d * Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * (s > 0 ? 1 : 0.85);
      pos.push(x, y, zz + z);
    }
  }
  for (let i = 0; i < filas; i++)
    for (let j = 0; j < columnas; j++) {
      const a = i * (columnas + 1) + j;
      const b = a + columnas + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setAttribute("tangent", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 4), 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  // La cara exterior mira hacia afuera: si quedó al revés, se invierte.
  const n = g.attributes.normal;
  const mitad = Math.floor(filas / 2) * (columnas + 1) + Math.floor(columnas / 4);
  if (n.getZ(mitad) < 0) {
    for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

function muestrear(THREE: typeof T, Sampler: new (m: T.Mesh) => { build(): { sample(p: T.Vector3, n: T.Vector3): void } }, geo: T.BufferGeometry, n: number) {
  const m = new Sampler(new THREE.Mesh(geo)).build();
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const azar = new Float32Array(n);
  const v = new THREE.Vector3();
  const nn = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    m.sample(v, nn);
    v.toArray(pos, i * 3);
    nn.toArray(nor, i * 3);
    azar[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aNormal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("aAzar", new THREE.BufferAttribute(azar, 1));
  return g;
}

export default function Avatar3D({
  estado = "espera",
  nivel,
  alterno,
}: {
  estado?: EstadoAvatar;
  nivel?: () => number;
  alterno?: React.ReactNode;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const estadoRef = useRef<EstadoAvatar>(estado);
  const nivelRef = useRef(nivel);
  const [listo, setListo] = useState(false);
  const [falla, setFalla] = useState(false);

  estadoRef.current = estado;
  nivelRef.current = nivel;

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    let cancelado = false;
    let limpiar = () => {};

    (async () => {
      const THREE = await import("three");
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
      const { MeshSurfaceSampler } = await import("three/examples/jsm/math/MeshSurfaceSampler.js");
      if (cancelado) return;

      const movil = matchMedia("(pointer: coarse)").matches || innerWidth < 760;
      const reducir = matchMedia("(prefers-reduced-motion: reduce)").matches;

      let renderer: T.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: !movil, alpha: true, powerPreference: movil ? "low-power" : "high-performance" });
      } catch {
        setFalla(true);
        return;
      }
      let pixel = Math.min(devicePixelRatio || 1, movil ? 1.5 : 2);
      renderer.setPixelRatio(pixel);
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.className = "avatar3d-lienzo";
      el.appendChild(renderer.domElement);

      const escena = new THREE.Scene();
      const camara = new THREE.PerspectiveCamera(28, 1, 0.1, 50);

      const cargador = new THREE.TextureLoader();
      const [gltf, mapa, relieve] = await Promise.all([
        new GLTFLoader().loadAsync("/modelos/cabeza.glb"),
        cargador.loadAsync("/modelos/cabeza-color.jpg").catch(() => null),
        cargador.loadAsync("/modelos/cabeza-normal.jpg").catch(() => null),
      ]);
      if (cancelado) {
        renderer.dispose();
        return;
      }
      let original: T.Mesh | null = null;
      gltf.scene.traverse((o) => {
        if (!original && (o as T.Mesh).isMesh) original = o as T.Mesh;
      });
      if (!original) throw new Error("modelo sin malla");
      const geo = (original as T.Mesh).geometry.clone();
      geo.computeBoundingBox();
      const b = geo.boundingBox!;
      const centro = b.getCenter(new THREE.Vector3());
      const escala = 1 / ((b.max.y - b.min.y) / 2);
      geo.translate(-centro.x, -centro.y, -centro.z);
      geo.scale(escala, escala, escala);
      geo.computeVertexNormals();
      let usaRelieve = 0;
      if (relieve && geo.index && geo.attributes.uv) {
        try {
          geo.computeTangents();
          usaRelieve = 1;
        } catch {
          /* sin relieve */
        }
      }
      if (!geo.attributes.tangent) geo.setAttribute("tangent", new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 4), 4));

      // Punta de la nariz → ubica labios y ojos.
      const pa = geo.attributes.position;
      const nariz = new THREE.Vector3(0, 0, -9);
      for (let i = 0; i < pa.count; i++) {
        const z = pa.getZ(i);
        if (Math.abs(pa.getX(i)) < 0.12 && z > nariz.z) nariz.set(pa.getX(i), pa.getY(i), z);
      }
      const labio = new THREE.Vector3(nariz.y - 0.3, nariz.z, 0.42);

      const colorA = new THREE.Color(PALETAS.espera.a);
      const colorB = new THREE.Color(PALETAS.espera.b);
      const comunes = {
        uTiempo: { value: 0 },
        uColorA: { value: colorA },
        uColorB: { value: colorB },
        uBoca: { value: 0 },
        uLabio: { value: labio },
        uPixel: { value: pixel },
        uBrillo: { value: 1 },
        uEscaneo: { value: 0.15 },
        uAgitacion: { value: 0 },
      };
      const materialPiel = (cabeza: boolean) =>
        new THREE.ShaderMaterial({
          uniforms: {
            ...comunes,
            uMapa: { value: mapa },
            uRelieve: { value: relieve },
            uUsaMapa: { value: cabeza && mapa ? 1 : 0 },
            uUsaRelieve: { value: cabeza ? usaRelieve : 0 },
            uTraje: { value: cabeza ? 0 : 1 },
            uConBoca: { value: cabeza ? 1 : 0 },
            uCabeza: { value: cabeza ? 1 : 0 },
          },
          vertexShader: VERT_PIEL,
          fragmentShader: FRAG_PIEL,
          transparent: true,
        });
      const materialPuntos = (cabeza: boolean) =>
        new THREE.ShaderMaterial({
          uniforms: { ...comunes, uTam: { value: movil ? 2.0 : 1.7 }, uConBoca: { value: cabeza ? 1 : 0 }, uCabeza: { value: cabeza ? 1 : 0 } },
          vertexShader: VERT_PUNTOS,
          fragmentShader: FRAG_PUNTOS,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });

      // Cabeza: piel de luz + polvo de partículas encima.
      const piel = new THREE.Mesh(geo, materialPiel(true));
      piel.renderOrder = 1;
      const puntosCabeza = new THREE.Points(muestrear(THREE, MeshSurfaceSampler, geo, movil ? 4500 : 9000), materialPuntos(true));
      puntosCabeza.renderOrder = 3;

      // Ojos.
      const brillo = texturaBrillo(THREE);
      const colorOjo = new THREE.Color(PALETAS.espera.ojo);
      const ojos: T.Sprite[] = [-1, 1].map((lado) => {
        const s = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: brillo, color: colorOjo, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true }),
        );
        s.position.set(lado * 0.3, nariz.y + 0.33, nariz.z - 0.3);
        s.scale.set(0.13, 0.08, 1);
        s.renderOrder = 4;
        return s;
      });

      const cabeza = new THREE.Group();
      cabeza.add(piel, puntosCabeza, ...ojos);
      cabeza.position.y = 0.62; // pivote en el cuello
      const pivote = new THREE.Group();
      pivote.position.y = -0.62;
      pivote.add(cabeza);

      // Busto de traje.
      const geoTorso = geometriaTorso(THREE, movil ? 48 : 72, movil ? 48 : 80);
      const torso = new THREE.Mesh(geoTorso, materialPiel(false));
      torso.renderOrder = 0;
      const puntosTorso = new THREE.Points(muestrear(THREE, MeshSurfaceSampler, geoTorso, movil ? 2200 : 4500), materialPuntos(false));
      puntosTorso.renderOrder = 2;
      const cuerpo = new THREE.Group();
      cuerpo.add(torso, puntosTorso);

      // Energía que sube.
      const nEnergia = movil ? 200 : 380;
      const pe = new Float32Array(nEnergia * 3);
      const ae = new Float32Array(nEnergia);
      for (let i = 0; i < nEnergia; i++) {
        const ang = Math.random() * Math.PI * 2;
        const r = 1.6 + Math.random() * 1.0;
        pe.set([Math.cos(ang) * r, -2.7 + Math.random() * 4.2, Math.sin(ang) * r * 0.6 - 0.3], i * 3);
        ae[i] = Math.random();
      }
      const geoEnergia = new THREE.BufferGeometry();
      geoEnergia.setAttribute("position", new THREE.BufferAttribute(pe, 3));
      geoEnergia.setAttribute("aAzar", new THREE.BufferAttribute(ae, 1));
      const energia = new THREE.Points(
        geoEnergia,
        new THREE.ShaderMaterial({
          uniforms: { ...comunes, uTam: { value: 3.0 } },
          vertexShader: VERT_ENERGIA,
          fragmentShader: FRAG_ENERGIA,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );

      // Anillos orbitales.
      const anillos: { linea: T.LineSegments; vel: number; mat: T.LineBasicMaterial; usaA: boolean; op: number }[] = [];
      [
        { r: 1.25, y: 0.1, inc: 0.32, vel: 0.35, op: 0.3, a: true },
        { r: 1.9, y: -0.9, inc: -0.14, vel: -0.22, op: 0.2, a: false },
        { r: 2.15, y: -2.45, inc: 0.06, vel: 0.12, op: 0.28, a: true },
      ].forEach((cfg) => {
        const pts: T.Vector3[] = [];
        const seg = 140;
        const punto = (i: number) => {
          const ang = (i / seg) * Math.PI * 2;
          return new THREE.Vector3(Math.cos(ang) * cfg.r, 0, Math.sin(ang) * cfg.r);
        };
        for (let i = 0; i < seg; i++) if (i % 18 < 13) pts.push(punto(i), punto(i + 1));
        const mat = new THREE.LineBasicMaterial({ transparent: true, opacity: cfg.op, blending: THREE.AdditiveBlending, depthWrite: false });
        const linea = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), mat);
        linea.position.y = cfg.y;
        linea.rotation.x = cfg.inc;
        escena.add(linea);
        anillos.push({ linea, vel: cfg.vel, mat, usaA: cfg.a, op: cfg.op });
      });

      escena.add(cuerpo, energia, pivote);

      // Encuadre: busto completo (de la coronilla a media altura del pecho).
      const ajustar = () => {
        const w = el.clientWidth || 1;
        const h = el.clientHeight || 1;
        renderer.setSize(w, h, false);
        camara.aspect = w / h;
        const lejos = 7.6 / Math.min(1, Math.max(0.6, (w / h) * 1.05));
        camara.position.set(0, -0.55, lejos);
        camara.lookAt(0, -0.78, 0);
        camara.updateProjectionMatrix();
      };
      ajustar();
      const ro = new ResizeObserver(ajustar);
      ro.observe(el);

      // Mirada que sigue al puntero (solo PC).
      const puntero = { x: 0, y: 0, t: -99 };
      const alMover = (e: PointerEvent) => {
        if (e.pointerType !== "mouse") return;
        puntero.x = (e.clientX / innerWidth - 0.5) * 2;
        puntero.y = (e.clientY / innerHeight - 0.5) * 2;
        puntero.t = performance.now() / 1000;
      };
      addEventListener("pointermove", alMover);

      // Visible / oculto → pausa.
      let visible = true;
      const io = new IntersectionObserver((e) => (visible = e[0]?.isIntersecting ?? true));
      io.observe(el);

      const paletaA = new THREE.Color();
      const paletaB = new THREE.Color();
      const paletaOjo = new THREE.Color();
      let boca = 0;
      let bocaPrev = 0;
      let parpadeo = 0;
      let proxParpadeo = 2 + Math.random() * 3;
      // "Vida": miradas que cambian, asentimientos y gestos.
      const mirar = { yaw: 0, pitch: 0, roll: 0 };
      let proxMirada = 1;
      let gesto = 0; // asentimiento en curso (0..1)
      let gestoFuerza = 0;
      let proxGesto = 3;
      const vel = { yaw: 0, pitch: 0, roll: 0 };
      let ultimo = performance.now();
      let tiempo = 0;
      let lentos = 0;
      let id = 0;
      let ultimoReducido = 0;
      let estadoPrevio: EstadoAvatar = "espera";

      const cuadro = (ahora: number) => {
        id = requestAnimationFrame(cuadro);
        if (!visible || document.hidden) {
          ultimo = ahora;
          return;
        }
        if (reducir && ahora - ultimoReducido < 250) return;
        ultimoReducido = ahora;
        const dt = Math.min(0.05, (ahora - ultimo) / 1000);
        ultimo = ahora;
        if (!reducir) {
          lentos = dt > 0.028 ? lentos + 1 : Math.max(0, lentos - 1);
          if (lentos > 90 && pixel > 1) {
            pixel = Math.max(1, pixel - 0.25);
            renderer.setPixelRatio(pixel);
            comunes.uPixel.value = pixel;
            ajustar();
            lentos = 0;
          }
        }
        const mov = reducir ? 0 : 1;
        tiempo += dt * mov;
        const est = estadoRef.current;
        const p = PALETAS[est];
        const k = 1 - Math.exp(-dt * (reducir ? 20 : 4));
        colorA.lerp(paletaA.set(p.a), k);
        colorB.lerp(paletaB.set(p.b), k);
        colorOjo.lerp(paletaOjo.set(p.ojo), k);
        comunes.uEscaneo.value += (p.escaneo - comunes.uEscaneo.value) * k;
        comunes.uAgitacion.value += (p.agitacion - comunes.uAgitacion.value) * k;
        comunes.uBrillo.value += (p.brillo - comunes.uBrillo.value) * k;
        comunes.uTiempo.value = tiempo;

        // Boca según el volumen real de la voz.
        const voz = est === "hablando" ? Math.min(1, (nivelRef.current?.() || 0) * 2.4) : 0;
        bocaPrev = boca;
        boca += (voz - boca) * (voz > boca ? 0.6 : 0.28);
        comunes.uBoca.value = reducir ? 0 : boca;

        // Parpadeo.
        proxParpadeo -= dt;
        if (proxParpadeo <= 0) {
          parpadeo = 1;
          proxParpadeo = Math.random() < 0.2 ? 0.25 : 2.2 + Math.random() * 3.5; // a veces doble
        }
        parpadeo = Math.max(0, parpadeo - dt * 7);
        const abierto = 1 - Math.sin(parpadeo * Math.PI);
        const pulso = est === "pensando" || est === "ejecutando" ? 0.85 + 0.15 * Math.sin(tiempo * 6) : 1;
        for (const o of ojos) {
          (o.material as T.SpriteMaterial).color.copy(colorOjo);
          o.scale.set(0.13 * pulso, 0.08 * Math.max(0.08, abierto) * pulso, 1);
        }

        // Al cambiar de estado, un pequeño gesto de reacción.
        if (est !== estadoPrevio) {
          if (est === "escuchando" || est === "hablando") {
            gesto = 1;
            gestoFuerza = 0.08;
          }
          proxMirada = 0;
          estadoPrevio = est;
        }

        // Nuevo punto donde mirar cada pocos segundos.
        proxMirada -= dt;
        if (proxMirada <= 0) {
          const r = Math.random;
          if (est === "espera") {
            mirar.yaw = (r() - 0.5) * 0.7;
            mirar.pitch = (r() - 0.5) * 0.2;
            mirar.roll = (r() - 0.5) * 0.1;
            proxMirada = 1.6 + r() * 3;
          } else if (est === "escuchando") {
            mirar.yaw = (r() - 0.5) * 0.14;
            mirar.pitch = -0.04 + (r() - 0.5) * 0.06;
            mirar.roll = 0.08 + (r() - 0.5) * 0.06;
            proxMirada = 1.5 + r() * 1.5;
          } else if (est === "pensando") {
            mirar.yaw = (r() < 0.5 ? -1 : 1) * (0.2 + r() * 0.15);
            mirar.pitch = -0.16 - r() * 0.06;
            mirar.roll = (r() - 0.5) * 0.08;
            proxMirada = 0.9 + r() * 1.2;
          } else if (est === "hablando") {
            mirar.yaw = (r() - 0.5) * 0.35;
            mirar.pitch = (r() - 0.5) * 0.08;
            mirar.roll = (r() - 0.5) * 0.08;
            proxMirada = 0.8 + r() * 1.6;
          } else if (est === "ejecutando") {
            mirar.yaw = (r() - 0.5) * 0.25;
            mirar.pitch = 0.05 + r() * 0.05;
            mirar.roll = 0;
            proxMirada = 0.5 + r() * 0.6;
          } else {
            mirar.yaw = 0;
            mirar.pitch = 0.14;
            mirar.roll = -0.04;
            proxMirada = 2;
          }
        }

        // Asentimientos: al escuchar ("mm-hm"), al hablar en los golpes de voz, y de vez en cuando.
        proxGesto -= dt;
        if (gesto <= 0) {
          if (est === "hablando" && boca - bocaPrev > 0.12 && Math.random() < 0.35) {
            gesto = 1;
            gestoFuerza = 0.035 + boca * 0.04;
          } else if (proxGesto <= 0) {
            if (est === "escuchando" || (est === "espera" && Math.random() < 0.3)) {
              gesto = 1;
              gestoFuerza = est === "escuchando" ? 0.06 : 0.04;
            }
            proxGesto = 2 + Math.random() * 2.5;
          }
        }
        gesto = Math.max(0, gesto - dt * 2.2);
        const asiente = Math.sin((1 - gesto) * Math.PI * 2) * gestoFuerza * (gesto > 0 ? 1 : 0);

        // Si el mouse se movió hace poco (PC), mira hacia él.
        const conPuntero = ahora / 1000 - puntero.t < 2.5 && est === "espera";
        let yaw = conPuntero ? puntero.x * 0.35 : mirar.yaw;
        let pitch = (conPuntero ? puntero.y * 0.15 : mirar.pitch) + asiente;
        let roll = mirar.roll;
        // Micro movimiento constante (nadie está quieto del todo).
        yaw += Math.sin(tiempo * 0.7) * 0.02 + Math.sin(tiempo * 1.9) * 0.008;
        pitch += Math.sin(tiempo * 0.9) * 0.012;
        if (est === "hablando") pitch += boca * 0.05;
        if (est === "error") yaw += Math.sin(tiempo * 9) * 0.03 * Math.max(0, Math.sin(tiempo * 1.5));
        yaw *= mov;
        pitch *= mov;
        roll *= mov;
        // Resorte suave (con un leve rebote, más natural que un deslizamiento).
        const rigidez = est === "ejecutando" ? 40 : 22;
        const amort = 2 * Math.sqrt(rigidez) * 0.82;
        for (const [eje, meta] of [
          ["yaw", yaw],
          ["pitch", pitch],
          ["roll", roll],
        ] as const) {
          const rot = eje === "yaw" ? "y" : eje === "pitch" ? "x" : "z";
          const actual = pivote.rotation[rot];
          vel[eje] += ((meta - actual) * rigidez - vel[eje] * amort) * dt;
          pivote.rotation[rot] = actual + vel[eje] * dt;
        }
        // Respiración: el pecho sube y los hombros acompañan.
        const resp = Math.sin(tiempo * 1.15) * mov;
        cuerpo.scale.set(1 + resp * 0.006, 1 + resp * 0.008, 1 + resp * 0.012);
        cuerpo.position.y = resp * 0.012 + (est === "escuchando" ? 0.015 : 0);
        pivote.position.y = -0.62 + resp * 0.014 + cuerpo.position.y;
        cuerpo.rotation.y = pivote.rotation.y * 0.3;
        cuerpo.rotation.z = pivote.rotation.z * 0.2;

        for (const a of anillos) {
          a.linea.rotation.y += dt * a.vel * p.giro * mov;
          a.mat.color.copy(a.usaA ? colorA : colorB);
          a.mat.opacity = a.op * (est === "ejecutando" || est === "pensando" ? 1.6 : 1) * comunes.uBrillo.value;
        }

        renderer.render(escena, camara);
      };
      id = requestAnimationFrame(cuadro);
      setListo(true);

      limpiar = () => {
        cancelAnimationFrame(id);
        ro.disconnect();
        io.disconnect();
        removeEventListener("pointermove", alMover);
        escena.traverse((o) => {
          const m = o as T.Mesh;
          m.geometry?.dispose();
          (m.material as T.Material | undefined)?.dispose();
        });
        brillo.dispose();
        mapa?.dispose();
        relieve?.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })().catch((e) => {
      console.error("[avatar3d]", e);
      if (!cancelado) setFalla(true);
    });

    return () => {
      cancelado = true;
      limpiar();
    };
  }, []);

  return (
    <div className={`avatar3d avatar3d-${estado} ${listo ? "listo" : ""}`} role="img" aria-label={`Harvey, ${estado}`}>
      <div ref={caja} className="avatar3d-caja" />
      {(falla || !listo) && alterno && <div className="avatar3d-alterno">{alterno}</div>}
    </div>
  );
}

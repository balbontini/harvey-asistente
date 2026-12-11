"use client";

// Harvey: personaje 3D masculino (~30 años, pelo corto oscuro, traje) con esqueleto completo
// y 175 gestos faciales, proyectado como holograma: piel y ropa reales + borde de luz, circuitos
// que recorren el traje, disolución en partículas, anillos detrás de la cabeza y núcleo de proyección.
// Modelo: Microsoft Rocketbox «Business_Male_03» (licencia MIT, github.com/microsoft/Microsoft-Rocketbox).
//
// Máquina de estados: espera · escuchando · pensando · hablando · ejecutando · error
// (+ pulsos de «éxito» y «aviso»). Cada estado controla expresión, mirada, cabeza, cuerpo,
// luz, partículas, anillos y núcleo. Los labios usan los tiempos reales de cada letra del audio.

import { useEffect, useRef, useState } from "react";
import type * as T from "three";
import type { EstadoAvatar } from "./Avatar3D";
import { letraSonando } from "@/lib/audio-cliente";

export type Foco = { id: string; t: number } | null;

type Ajuste = { a: string; b: string; rim: number; circuito: number; giro: number; nucleo: number; particulas: number };
const ESTILO: Record<EstadoAvatar, Ajuste> = {
  espera: { a: "#3fb8ff", b: "#8b6cff", rim: 0.55, circuito: 0.18, giro: 0.25, nucleo: 0.55, particulas: 0.6 },
  escuchando: { a: "#5fe0ff", b: "#ffb547", rim: 0.75, circuito: 0.25, giro: 0.5, nucleo: 0.8, particulas: 0.8 },
  pensando: { a: "#8f7dff", b: "#3fd0ff", rim: 0.8, circuito: 0.7, giro: 1.3, nucleo: 1.0, particulas: 1.0 },
  hablando: { a: "#4fc8ff", b: "#9d7dff", rim: 0.65, circuito: 0.3, giro: 0.5, nucleo: 0.8, particulas: 0.75 },
  ejecutando: { a: "#4df2c2", b: "#3fd0ff", rim: 0.85, circuito: 1.0, giro: 2.2, nucleo: 1.2, particulas: 1.1 },
  error: { a: "#ff6a5a", b: "#ffb547", rim: 0.8, circuito: 0.2, giro: 0.3, nucleo: 0.6, particulas: 0.5 },
};

// Expresiones (pesos de las formas ARKit del modelo).
const EXPRESION: Record<EstadoAvatar, Record<string, number>> = {
  espera: { AK_44_MouthSmileLeft: 0.12, AK_45_MouthSmileRight: 0.12 },
  escuchando: { AK_03_BrowInnerUp: 0.3, AK_21_EyeWideLeft: 0.15, AK_22_EyeWideRight: 0.15, AK_44_MouthSmileLeft: 0.06, AK_45_MouthSmileRight: 0.06 },
  pensando: { AK_01_BrowDownLeft: 0.22, AK_02_BrowDownRight: 0.1, AK_36_MouthPressLeft: 0.25, AK_37_MouthPressRight: 0.25, AK_19_EyeSquintLeft: 0.15, AK_20_EyeSquintRight: 0.15 },
  hablando: {},
  ejecutando: { AK_19_EyeSquintLeft: 0.12, AK_20_EyeSquintRight: 0.12, AK_36_MouthPressLeft: 0.12, AK_37_MouthPressRight: 0.12 },
  error: { AK_03_BrowInnerUp: 0.4, AK_30_MouthFrownLeft: 0.25, AK_31_MouthFrownRight: 0.25 },
};

// Visemas del modelo y letra → visema (español).
const VISEMAS = ["AA_VI_00_Sil", "AA_VI_01_PP", "AA_VI_02_FF", "AA_VI_03_TH", "AA_VI_04_DD", "AA_VI_05_KK", "AA_VI_06_CH", "AA_VI_07_SS", "AA_VI_08_nn", "AA_VI_09_RR", "AA_VI_10_aa", "AA_VI_11_E", "AA_VI_12_I", "AA_VI_13_O", "AA_VI_14_U"];
function visemaDe(letra: string): string {
  const c = letra.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if ("a".includes(c)) return "AA_VI_10_aa";
  if (c === "e") return "AA_VI_11_E";
  if (c === "i" || c === "y") return "AA_VI_12_I";
  if (c === "o") return "AA_VI_13_O";
  if (c === "u" || c === "w") return "AA_VI_14_U";
  if ("pbm".includes(c)) return "AA_VI_01_PP";
  if ("fv".includes(c)) return "AA_VI_02_FF";
  if ("td".includes(c)) return "AA_VI_04_DD";
  if ("kgjqx".includes(c)) return "AA_VI_05_KK";
  if (c === "c") return "AA_VI_07_SS";
  if ("sz".includes(c)) return "AA_VI_07_SS";
  if ("nñl".includes(c)) return "AA_VI_08_nn";
  if (c === "r") return "AA_VI_09_RR";
  if (c === "h") return "";
  return "AA_VI_00_Sil";
}

const FORMAS = new Set([
  ...VISEMAS,
  "AK_01_BrowDownLeft", "AK_02_BrowDownRight", "AK_03_BrowInnerUp", "AK_04_BrowOuterUpLeft", "AK_05_BrowOuterUpRight",
  "AK_09_EyeBlinkLeft", "AK_10_EyeBlinkRight", "AK_11_EyeLookDownLeft", "AK_12_EyeLookDownRight", "AK_13_EyeLookInLeft",
  "AK_14_EyeLookInRight", "AK_15_EyeLookOutLeft", "AK_16_EyeLookOutRight", "AK_17_EyeLookUpLeft", "AK_18_EyeLookUpRight",
  "AK_19_EyeSquintLeft", "AK_20_EyeSquintRight", "AK_21_EyeWideLeft", "AK_22_EyeWideRight", "AK_25_JawOpen",
  "AK_30_MouthFrownLeft", "AK_31_MouthFrownRight", "AK_36_MouthPressLeft", "AK_37_MouthPressRight",
  "AK_44_MouthSmileLeft", "AK_45_MouthSmileRight", "AK_27_MouthClose", "AK_40_MouthRollLower", "AK_41_MouthRollUpper",
  "AK_42_MouthShrugLower", "AK_43_MouthShrugUpper", "AU_43_L_EyeClosed", "AU_43_R_EyeClosed", "AU_41_LidDroop", "AU_24_LipPressor", "AU_25_LipsPart",
]);

const VERT_PUNTOS = /* glsl */ `
  attribute float aAzar;
  attribute vec3 aOrbita; // radio, altura, velocidad
  uniform float uTiempo, uTam, uPixel, uSube, uFuerza;
  varying float vAlfa;
  void main() {
    vec3 p;
    if (uSube > 0.5) {
      float h = mod(aOrbita.y + uTiempo * (0.05 + aAzar * 0.08), 0.9);
      float ang = aAzar * 6.2831 + uTiempo * 0.2;
      float r = aOrbita.x * (1.0 - h * 0.35);
      p = vec3(cos(ang) * r, position.y + h, sin(ang) * r * 0.6);
      vAlfa = (1.0 - h / 0.9) * smoothstep(0.0, 0.08, h);
    } else {
      float ang = aAzar * 6.2831 + uTiempo * aOrbita.z;
      p = vec3(cos(ang) * aOrbita.x, aOrbita.y + sin(uTiempo * 0.7 + aAzar * 20.0) * 0.03, sin(ang) * aOrbita.x * 0.7) + position;
      vAlfa = 0.45 + 0.55 * sin(uTiempo * 1.7 + aAzar * 40.0);
    }
    vAlfa *= uFuerza;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = uTam * uPixel * (0.5 + aAzar) * (2.2 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG_PUNTOS = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlfa;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(uColor, smoothstep(0.5, 0.0, d) * vAlfa);
  }
`;

function texturaBrillo(THREE: typeof T) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.3, "rgba(255,255,255,0.5)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function circulo(THREE: typeof T, radio: number, seg: number, hueco: number, plano: "xy" | "xz") {
  const pts: T.Vector3[] = [];
  const punto = (i: number) => {
    const a = (i / seg) * Math.PI * 2;
    return plano === "xy" ? new THREE.Vector3(Math.cos(a) * radio, Math.sin(a) * radio, 0) : new THREE.Vector3(Math.cos(a) * radio, 0, Math.sin(a) * radio);
  };
  for (let i = 0; i < seg; i++) if (hueco === 0 || i % hueco < hueco * 0.72) pts.push(punto(i), punto(i + 1));
  return new THREE.BufferGeometry().setFromPoints(pts);
}

export default function AvatarHarvey({
  estado = "espera",
  nivel,
  foco = null,
  exito = 0,
  aviso = 0,
  alterno,
}: {
  estado?: EstadoAvatar;
  nivel?: () => number;
  foco?: Foco;
  exito?: number;
  aviso?: number;
  alterno?: React.ReactNode;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const r = useRef({ estado, nivel, foco, exito, aviso });
  r.current = { estado, nivel, foco, exito, aviso };
  const [listo, setListo] = useState(false);
  const [falla, setFalla] = useState(false);

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    let cancelado = false;
    let limpiar = () => {};

    (async () => {
      const THREE = await import("three");
      const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
      if (cancelado) return;
      const movil = matchMedia("(pointer: coarse)").matches || innerWidth < 760;
      const reducir = matchMedia("(prefers-reduced-motion: reduce)").matches;

      let renderer: T.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: movil ? "low-power" : "high-performance" });
      } catch {
        setFalla(true);
        return;
      }
      let pixel = Math.min(devicePixelRatio || 1, movil ? 1.75 : 2);
      renderer.setPixelRatio(pixel);
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.className = "avatar3d-lienzo";
      el.appendChild(renderer.domElement);

      // Texturas: el FBX pide .tga de 12 MB; se cambian por versiones livianas.
      const gestor = new THREE.LoadingManager();
      const base = "/modelos/harvey/";
      gestor.addHandler(/\.tga$/i, new THREE.TextureLoader(gestor));
      gestor.setURLModifier((url) => {
        if (!/\.tga$/i.test(url)) return url;
        const n = url.toLowerCase();
        for (const k of ["body_color", "body_normal", "head_color", "head_normal"]) if (n.includes(k)) return `${base}${k}.jpg`;
        if (n.includes("opacity")) return `${base}opacity_color.png`;
        return `${base}gris.png`;
      });
      const modelo = await new FBXLoader(gestor).loadAsync(`${base}harvey.fbx`);
      if (cancelado) {
        renderer.dispose();
        return;
      }

      const escena = new THREE.Scene();
      const camara = new THREE.PerspectiveCamera(22, 1, 0.05, 30);
      modelo.scale.setScalar(0.01); // centímetros → metros

      // Malla, huesos y formas faciales (solo las que se usan: ahorra memoria en el iPhone).
      let malla: T.SkinnedMesh | null = null;
      const huesos: Record<string, T.Bone> = {};
      modelo.traverse((o) => {
        if ((o as T.Bone).isBone) huesos[o.name] = o as T.Bone;
        if ((o as T.SkinnedMesh).isSkinnedMesh && !malla) malla = o as T.SkinnedMesh;
        o.frustumCulled = false;
      });
      if (!malla) throw new Error("modelo sin malla");
      const m = malla as T.SkinnedMesh;
      const dicc: Record<string, number> = {};
      if (m.morphTargetDictionary && m.geometry.morphAttributes.position) {
        const posiciones = m.geometry.morphAttributes.position;
        const elegidas: T.BufferAttribute[] = [];
        for (const [nombre, i] of Object.entries(m.morphTargetDictionary)) {
          const corto = nombre.replace(/^.*\./, "");
          if (FORMAS.has(corto)) {
            dicc[corto] = elegidas.length;
            elegidas.push(posiciones[i] as T.BufferAttribute);
          }
        }
        m.geometry.morphAttributes.position = elegidas;
        delete m.geometry.morphAttributes.normal;
        m.morphTargetDictionary = dicc;
        m.morphTargetInfluences = new Array(elegidas.length).fill(0);
      }
      const pesos = m.morphTargetInfluences ?? [];
      const poner = (n: string, v: number) => {
        const i = dicc[n];
        if (i !== undefined) pesos[i] = Math.max(0, Math.min(1, v));
      };

      // Materiales: piel y traje reales + borde de luz, líneas de escaneo, circuitos y disolución.
      const colorA = new THREE.Color(ESTILO.espera.a);
      const colorB = new THREE.Color(ESTILO.espera.b);
      const U = {
        uRim: { value: colorA },
        uRim2: { value: colorB },
        uFuerza: { value: ESTILO.espera.rim },
        uCircuito: { value: ESTILO.espera.circuito },
        uTiempo: { value: 0 },
        uCorte: { value: 1.08 },
      };
      const mats = (Array.isArray(m.material) ? m.material : [m.material]) as T.MeshPhongMaterial[];
      const nuevos = mats.map((orig) => {
        const nombre = orig.name.toLowerCase();
        const mat = new THREE.MeshStandardMaterial({
          name: orig.name,
          map: orig.map,
          normalMap: nombre.includes("opacity") ? null : orig.normalMap,
          roughness: nombre.includes("head") ? 0.55 : 0.75,
          metalness: 0,
        });
        if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
        if (mat.normalMap) mat.normalScale.set(0.8, 0.8);
        const esPelo = nombre.includes("opacity");
        const esTraje = nombre.includes("body");
        mat.transparent = true;
        if (esPelo) {
          mat.alphaTest = 0.3;
          mat.side = THREE.DoubleSide;
        }
        mat.onBeforeCompile = (s) => {
          Object.assign(s.uniforms, U);
          s.vertexShader = s.vertexShader
            .replace("#include <common>", "#include <common>\nvarying float vAltura;")
            .replace("#include <project_vertex>", "#include <project_vertex>\nvAltura = (modelMatrix * vec4(transformed, 1.0)).y;");
          s.fragmentShader = s.fragmentShader
            .replace(
              "#include <common>",
              "#include <common>\nvarying float vAltura;\nuniform vec3 uRim, uRim2;\nuniform float uFuerza, uCircuito, uTiempo, uCorte;",
            )
            .replace(
              "#include <emissivemap_fragment>",
              `#include <emissivemap_fragment>
              float fres = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.4);
              vec3 tinte = mix(uRim2, uRim, smoothstep(uCorte, uCorte + 0.7, vAltura));
              float lineas = step(0.5, fract(gl_FragCoord.y * 0.5)) * 0.03;
              float barrido = smoothstep(0.97, 1.0, fract(vAltura * 1.6 - uTiempo * 0.25)) * 0.35;
              totalEmissiveRadiance += tinte * (fres * uFuerza + lineas + barrido * uFuerza * 0.6);
              ${
                esTraje
                  ? `#ifdef USE_MAP
                    vec2 cu = abs(fract(vMapUv * vec2(48.0, 48.0)) - 0.5);
                    float red = (1.0 - smoothstep(0.0, 0.035, min(cu.x, cu.y)));
                    float pulso = smoothstep(0.1, 0.0, abs(fract(vAltura * 2.2 - uTiempo * 0.55) - 0.5));
                    totalEmissiveRadiance += tinte * red * uCircuito * (0.12 + pulso * 1.4);
                    #endif`
                  : ""
              }`,
            )
            .replace(
              "#include <opaque_fragment>",
              `float disuelve = smoothstep(uCorte, uCorte + 0.2, vAltura);
              float borde = smoothstep(0.0, 0.5, disuelve) * (1.0 - smoothstep(0.5, 1.0, disuelve));
              totalEmissiveRadiance += uRim * borde * 1.2;
              outgoingLight += uRim * borde * 1.2;
              diffuseColor.a *= disuelve;
              #include <opaque_fragment>`,
            );
        };
        return mat;
      });
      m.material = Array.isArray(m.material) ? nuevos : nuevos[0];
      for (const x of mats) x.dispose();

      // Los huesos de la cara vienen fuera de su pose de enlace: se restauran (si no, la cara se deforma).
      m.skeleton.pose();
      // Postura: brazos abajo, junto al cuerpo (vienen en pose "A").
      const reposo: Record<string, T.Quaternion> = {};
      for (const [n, b] of Object.entries(huesos)) reposo[n] = b.quaternion.clone();
      const qTmp = new THREE.Quaternion();
      const eTmp = new THREE.Euler();
      const girar = (n: string, x: number, y: number, z: number) => {
        const b = huesos[n];
        if (!b) return;
        eTmp.set(x, y, z);
        b.quaternion.copy(reposo[n]).multiply(qTmp.setFromEuler(eTmp));
      };
      const brazos = { x: 0, y: 0.95, z: 0.12, antebrazo: 0.12 };
      const extra: Record<string, number> = {}; // solo diagnóstico
      if (process.env.NODE_ENV !== "production") (window as unknown as { __harvey?: object }).__harvey = { huesos, brazos, girar, poner, dicc, extra, malla: m };

      escena.add(modelo);
      modelo.updateMatrixWorld(true);
      const posCabeza = new THREE.Vector3();
      huesos.Bip01_Head?.getWorldPosition(posCabeza);
      if (!huesos.Bip01_Head) posCabeza.set(0, 1.65, 0);
      const yCorte = posCabeza.y - 0.62;
      U.uCorte.value = yCorte;

      // Luces: llave cálida (piel natural), relleno suave, contraluces azul y violeta (proyección).
      escena.add(new THREE.HemisphereLight(0xfff3e8, 0x221a35, 0.65));
      const llave = new THREE.DirectionalLight(0xfff0e0, 2.6);
      llave.position.set(-1.2, 2.6, 2.4);
      const relleno = new THREE.DirectionalLight(0xdfe8ff, 0.7);
      relleno.position.set(1.6, 1.6, 1.8);
      const contra = new THREE.DirectionalLight(colorA, 2.2);
      contra.position.set(0.4, 2.2, -2);
      const contra2 = new THREE.DirectionalLight(colorB, 1.4);
      contra2.position.set(-1.8, 1.2, -1.2);
      escena.add(llave, relleno, contra, contra2);

      // Anillos concéntricos detrás de la cabeza (giran a distinta velocidad).
      const halo = new THREE.Group();
      halo.position.set(posCabeza.x, posCabeza.y + 0.04, posCabeza.z - 0.32);
      const anillosHalo: { obj: T.LineSegments; vel: number; base: number }[] = [];
      [
        { r: 0.26, seg: 120, hueco: 0, vel: 0.15, op: 0.45 },
        { r: 0.31, seg: 90, hueco: 10, vel: -0.35, op: 0.55 },
        { r: 0.37, seg: 160, hueco: 4, vel: 0.22, op: 0.35 },
        { r: 0.44, seg: 60, hueco: 15, vel: -0.12, op: 0.5 },
        { r: 0.52, seg: 200, hueco: 0, vel: 0.05, op: 0.18 },
      ].forEach((c) => {
        const mat = new THREE.LineBasicMaterial({ color: colorA, transparent: true, opacity: c.op, blending: THREE.AdditiveBlending, depthWrite: false });
        const obj = new THREE.LineSegments(circulo(THREE, c.r, c.seg, c.hueco, "xy"), mat);
        halo.add(obj);
        anillosHalo.push({ obj, vel: c.vel, base: c.op });
      });
      // Ondas al escuchar.
      const ondas: { obj: T.LineSegments; vida: number }[] = [];
      for (let i = 0; i < 3; i++) {
        const obj = new THREE.LineSegments(
          circulo(THREE, 0.25, 100, 0, "xy"),
          new THREE.LineBasicMaterial({ color: colorB, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
        );
        halo.add(obj);
        ondas.push({ obj, vida: i / 3 });
      }
      escena.add(halo);

      // Núcleo de proyección bajo el torso.
      const nucleo = new THREE.Group();
      nucleo.position.set(0, yCorte - 0.06, posCabeza.z);
      const brillo = texturaBrillo(THREE);
      const disco = new THREE.Sprite(new THREE.SpriteMaterial({ map: brillo, color: colorA, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      disco.scale.set(1.2, 0.32, 1);
      nucleo.add(disco);
      const anillosNucleo: { obj: T.LineSegments; vel: number; base: number }[] = [];
      [
        { r: 0.34, seg: 120, hueco: 0, vel: 0.2, op: 0.7 },
        { r: 0.42, seg: 90, hueco: 9, vel: -0.4, op: 0.5 },
        { r: 0.52, seg: 140, hueco: 5, vel: 0.12, op: 0.35 },
      ].forEach((c) => {
        const mat = new THREE.LineBasicMaterial({ color: colorA, transparent: true, opacity: c.op, blending: THREE.AdditiveBlending, depthWrite: false });
        const obj = new THREE.LineSegments(circulo(THREE, c.r, c.seg, c.hueco, "xz"), mat);
        nucleo.add(obj);
        anillosNucleo.push({ obj, vel: c.vel, base: c.op });
      });
      const cono = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.5, 0.5, 48, 1, true),
        new THREE.ShaderMaterial({
          uniforms: { uColor: { value: colorA }, uFuerza: { value: 0.5 } },
          vertexShader: "varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
          fragmentShader: "uniform vec3 uColor; uniform float uFuerza; varying float vY; void main(){ float a = smoothstep(0.25, -0.25, vY) * 0.16 * uFuerza; gl_FragColor = vec4(uColor, a); }",
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        }),
      );
      cono.position.y = 0.25;
      nucleo.add(cono);
      escena.add(nucleo);

      // Partículas: aura alrededor del cuerpo y energía que sube desde el núcleo.
      const colorParticulas = new THREE.Color(ESTILO.espera.a);
      const uP = { uTiempo: { value: 0 }, uPixel: { value: pixel }, uColor: { value: colorParticulas }, uFuerza: { value: 0.6 } };
      const crearPuntos = (n: number, sube: boolean) => {
        const pos = new Float32Array(n * 3);
        const azar = new Float32Array(n);
        const orbita = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          azar[i] = Math.random();
          if (sube) {
            pos[i * 3 + 1] = yCorte - 0.05;
            orbita.set([0.2 + Math.random() * 0.35, Math.random() * 0.9, 0], i * 3);
          } else {
            pos.set([0, 0, posCabeza.z], i * 3);
            orbita.set([0.35 + Math.random() * 0.55, yCorte + Math.random() * 0.95, (Math.random() - 0.5) * 0.25], i * 3);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        g.setAttribute("aAzar", new THREE.BufferAttribute(azar, 1));
        g.setAttribute("aOrbita", new THREE.BufferAttribute(orbita, 3));
        const p = new THREE.Points(
          g,
          new THREE.ShaderMaterial({
            uniforms: { ...uP, uTam: { value: sube ? 3.2 : 2.6 }, uSube: { value: sube ? 1 : 0 } },
            vertexShader: VERT_PUNTOS,
            fragmentShader: FRAG_PUNTOS,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        p.frustumCulled = false;
        return p;
      };
      escena.add(crearPuntos(movil ? 160 : 320, false), crearPuntos(movil ? 120 : 240, true));

      // Brillo de ojos (escucha / análisis), pegado a los huesos de los ojos.
      const brilloOjos: T.Sprite[] = [];
      for (const n of ["Bip01_LEye", "Bip01_REye"]) {
        const h = huesos[n];
        if (!h) continue;
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: brillo, color: colorA, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
        s.scale.setScalar(4); // en centímetros (espacio del hueso)
        h.add(s);
        brilloOjos.push(s);
      }

      // Cámara: del pecho hacia arriba.
      const objetivo = new THREE.Vector3(posCabeza.x, posCabeza.y - 0.2, posCabeza.z);
      const ajustar = () => {
        const w = el.clientWidth || 1;
        const h = el.clientHeight || 1;
        renderer.setSize(w, h, false);
        camara.aspect = w / h;
        const lejos = 2.35 / Math.min(1, Math.max(0.62, (w / h) * 1.05));
        camara.position.set(objetivo.x, objetivo.y + 0.06, objetivo.z + lejos);
        camara.lookAt(objetivo);
        camara.updateProjectionMatrix();
      };
      ajustar();
      const ro = new ResizeObserver(ajustar);
      ro.observe(el);

      // Cursor (PC) y foco en paneles.
      const puntero = { x: 0, y: 0, t: -99 };
      const alMover = (e: PointerEvent) => {
        if (e.pointerType !== "mouse") return;
        const rc = el.getBoundingClientRect();
        puntero.x = Math.max(-1, Math.min(1, (e.clientX - (rc.left + rc.width / 2)) / (innerWidth / 2)));
        puntero.y = Math.max(-1, Math.min(1, (e.clientY - (rc.top + rc.height * 0.3)) / (innerHeight / 2)));
        puntero.t = performance.now() / 1000;
      };
      addEventListener("pointermove", alMover);
      const direccionA = (id: string) => {
        const objetivoEl = document.getElementById(id);
        if (!objetivoEl) return null;
        const a = objetivoEl.getBoundingClientRect();
        const b = el.getBoundingClientRect();
        const dx = (a.left + a.width / 2 - (b.left + b.width / 2)) / Math.max(innerWidth / 2, 1);
        const dy = (a.top + Math.min(a.height, 300) / 2 - (b.top + b.height * 0.3)) / Math.max(innerHeight / 2, 1);
        return { x: Math.max(-1, Math.min(1, dx)), y: Math.max(-1, Math.min(1, dy)) };
      };

      let visible = true;
      const io = new IntersectionObserver((e) => (visible = e[0]?.isIntersecting ?? true));
      io.observe(el);

      // ---------- Estado de la animación ----------
      const cA = new THREE.Color();
      const cB = new THREE.Color();
      const expr: Record<string, number> = {};
      const visema: Record<string, number> = {};
      let boca = 0;
      let bocaPrev = 0;
      let parpadeo = 0;
      let proxParpadeo = 1.5 + Math.random() * 2;
      const mira = { yaw: 0, pitch: 0, roll: 0, ox: 0, oy: 0 };
      const ojo = { x: 0, y: 0 };
      let proxMirada = 1;
      let gesto = 0;
      let gestoFuerza = 0;
      let proxGesto = 3;
      const cab = { y: 0, x: 0, z: 0, vy: 0, vx: 0, vz: 0 };
      let focoVisto = 0;
      let focoDir: { x: number; y: number } | null = null;
      let focoHasta = 0;
      let exitoVisto = r.current.exito;
      let avisoVisto = r.current.aviso;
      let pulsoExito = 0;
      let pulsoAviso = 0;
      let estadoPrevio: EstadoAvatar = "espera";
      let tiempo = 0;
      let ultimo = performance.now();
      let lentos = 0;
      let id = 0;
      let ultimoReducido = 0;

      const cuadro = (ahora: number) => {
        id = requestAnimationFrame(cuadro);
        if (!visible || document.hidden) {
          ultimo = ahora;
          return;
        }
        if (reducir && ahora - ultimoReducido < 200) return;
        ultimoReducido = ahora;
        const dt = Math.min(0.05, (ahora - ultimo) / 1000);
        ultimo = ahora;
        if (!reducir) {
          lentos = dt > 0.028 ? lentos + 1 : Math.max(0, lentos - 1);
          if (lentos > 90 && pixel > 1) {
            pixel = Math.max(1, pixel - 0.25);
            renderer.setPixelRatio(pixel);
            uP.uPixel.value = pixel;
            ajustar();
            lentos = 0;
          }
        }
        const mov = reducir ? 0 : 1;
        tiempo += dt * mov;
        const seg = ahora / 1000;
        const { estado: est, nivel: niv, foco: fo, exito: ex, aviso: av } = r.current;
        const st = ESTILO[est];
        const k = 1 - Math.exp(-dt * (reducir ? 20 : 3.5));

        // Eventos reales de la app.
        if (ex !== exitoVisto) {
          exitoVisto = ex;
          pulsoExito = 1;
        }
        if (av !== avisoVisto) {
          avisoVisto = av;
          pulsoAviso = 1;
          const d = direccionA("barra");
          if (d) {
            focoDir = d;
            focoHasta = seg + 2.2;
          }
        }
        if (fo && fo.t !== focoVisto) {
          focoVisto = fo.t;
          const d = direccionA(fo.id);
          if (d) {
            focoDir = d;
            focoHasta = seg + 2.4;
          }
        }
        pulsoExito = Math.max(0, pulsoExito - dt * 0.7);
        pulsoAviso = Math.max(0, pulsoAviso - dt * 0.6);

        // Luz y color.
        colorA.lerp(cA.set(st.a), k);
        colorB.lerp(cB.set(est === "error" ? st.b : st.b), k);
        colorParticulas.copy(colorA);
        contra.color.copy(colorA);
        contra2.color.copy(colorB);
        const vozNivel = Math.min(1, (niv?.() || 0) * 2.4);
        U.uFuerza.value += (st.rim + pulsoExito * 0.5 - U.uFuerza.value) * k;
        U.uCircuito.value += (st.circuito + pulsoExito * 0.6 - U.uCircuito.value) * k;
        U.uTiempo.value = tiempo;
        uP.uTiempo.value = tiempo;
        uP.uFuerza.value += (st.particulas + pulsoExito * 0.5 - uP.uFuerza.value) * k;

        // Anillos y núcleo.
        const pulsoNucleo =
          est === "hablando" || est === "escuchando" ? 0.6 + vozNivel * 0.9 : st.nucleo * (0.85 + 0.15 * Math.sin(tiempo * 2.2));
        for (const a of anillosHalo) {
          a.obj.rotation.z += dt * a.vel * st.giro * mov;
          (a.obj.material as T.LineBasicMaterial).opacity = a.base * (0.7 + st.nucleo * 0.4 + pulsoExito * 0.5);
        }
        for (const a of anillosNucleo) {
          a.obj.rotation.y += dt * a.vel * st.giro * 1.5 * mov;
          (a.obj.material as T.LineBasicMaterial).opacity = a.base * pulsoNucleo;
        }
        (disco.material as T.SpriteMaterial).opacity = 0.45 * pulsoNucleo;
        disco.scale.set(1.2 + pulsoNucleo * 0.15, 0.32 + pulsoNucleo * 0.05, 1);
        (cono.material as T.ShaderMaterial).uniforms.uFuerza.value = pulsoNucleo;
        for (const o of ondas) {
          const activa = est === "escuchando";
          o.vida = (o.vida + dt * (0.45 + vozNivel * 0.8)) % 1;
          const s = 1 + o.vida * 1.4;
          o.obj.scale.set(s, s, 1);
          (o.obj.material as T.LineBasicMaterial).opacity = activa ? (1 - o.vida) * (0.25 + vozNivel * 0.7) : 0;
        }
        const ojosLuz = est === "escuchando" ? 0.35 + vozNivel * 0.3 : est === "pensando" || est === "ejecutando" ? 0.25 : 0;
        for (const s of brilloOjos) {
          const sm = s.material as T.SpriteMaterial;
          sm.opacity += (ojosLuz - sm.opacity) * k;
        }

        // Expresión del estado + pulsos de éxito y aviso.
        // Base neutra: el rostro del modelo viene con labios entreabiertos y ojos muy abiertos.
        const meta: Record<string, number> = {
          AK_27_MouthClose: est === "hablando" ? 0.08 : 0.55,
          AU_43_L_EyeClosed: est === "escuchando" ? 0.18 : 0.3,
          AU_43_R_EyeClosed: est === "escuchando" ? 0.18 : 0.3,
          ...EXPRESION[est],
        };
        if (pulsoExito > 0) {
          meta.AK_44_MouthSmileLeft = (meta.AK_44_MouthSmileLeft ?? 0) + pulsoExito * 0.35;
          meta.AK_45_MouthSmileRight = (meta.AK_45_MouthSmileRight ?? 0) + pulsoExito * 0.35;
        }
        if (pulsoAviso > 0) {
          meta.AK_21_EyeWideLeft = (meta.AK_21_EyeWideLeft ?? 0) + pulsoAviso * 0.3;
          meta.AK_22_EyeWideRight = (meta.AK_22_EyeWideRight ?? 0) + pulsoAviso * 0.3;
          meta.AK_04_BrowOuterUpLeft = pulsoAviso * 0.25;
          meta.AK_05_BrowOuterUpRight = pulsoAviso * 0.25;
        }
        // Microexpresiones: leve movimiento de cejas al hablar con énfasis.
        if (est === "hablando") meta.AK_03_BrowInnerUp = Math.max(0, boca - 0.35) * 0.4;
        for (const n of new Set([...Object.keys(expr), ...Object.keys(meta)])) expr[n] = (expr[n] ?? 0) + ((meta[n] ?? 0) - (expr[n] ?? 0)) * Math.min(1, k * 1.6);

        // Labios: visema de la letra que suena (tiempos reales de ElevenLabs) + volumen.
        bocaPrev = boca;
        const objetivoBoca = est === "hablando" ? vozNivel : 0;
        boca += (objetivoBoca - boca) * (objetivoBoca > boca ? 0.6 : 0.3);
        const ls = est === "hablando" ? letraSonando() : null;
        const metaV: Record<string, number> = {};
        if (ls) {
          const v1 = visemaDe(ls.actual);
          const v2 = visemaDe(ls.siguiente);
          const fuerza = 0.55 + Math.min(0.45, boca * 0.6);
          if (v1) metaV[v1] = (metaV[v1] ?? 0) + fuerza * (1 - ls.avance * 0.5);
          if (v2 && v2 !== v1) metaV[v2] = (metaV[v2] ?? 0) + fuerza * ls.avance * 0.5;
        } else if (est === "hablando") {
          // Sin tiempos por letra: mandíbula según el volumen (respaldo honesto).
          metaV.AA_VI_10_aa = boca * 0.7;
          metaV.AA_VI_13_O = boca * 0.25 * (0.5 + 0.5 * Math.sin(tiempo * 9));
        }
        for (const v of VISEMAS) visema[v] = (visema[v] ?? 0) + ((metaV[v] ?? 0) - (visema[v] ?? 0)) * (reducir ? 1 : 0.45);

        // Parpadeo (a veces doble).
        proxParpadeo -= dt;
        if (proxParpadeo <= 0) {
          parpadeo = 1;
          proxParpadeo = Math.random() < 0.18 ? 0.3 : 2.4 + Math.random() * 3.6;
        }
        parpadeo = Math.max(0, parpadeo - dt * 7.5);
        const cierre = Math.sin(parpadeo * Math.PI);

        if (est !== estadoPrevio) {
          if (est === "escuchando" || est === "hablando") {
            gesto = 1;
            gestoFuerza = 0.06;
          }
          proxMirada = 0;
          estadoPrevio = est;
        }

        // Mirada: explora en espera, mira al usuario al escuchar/hablar, mira paneles al ejecutar.
        proxMirada -= dt;
        if (proxMirada <= 0) {
          const q = Math.random;
          if (est === "espera") {
            mira.yaw = (q() - 0.5) * 0.5;
            mira.pitch = (q() - 0.5) * 0.14;
            mira.roll = (q() - 0.5) * 0.06;
            proxMirada = 2 + q() * 3;
          } else if (est === "escuchando") {
            mira.yaw = (q() - 0.5) * 0.08;
            mira.pitch = -0.02;
            mira.roll = 0.06 + (q() - 0.5) * 0.04;
            proxMirada = 1.6 + q() * 1.4;
          } else if (est === "pensando") {
            mira.yaw = (q() < 0.5 ? -1 : 1) * (0.15 + q() * 0.12);
            mira.pitch = -0.12;
            mira.roll = (q() - 0.5) * 0.05;
            proxMirada = 1.1 + q() * 1.2;
          } else if (est === "hablando") {
            mira.yaw = (q() - 0.5) * 0.22;
            mira.pitch = (q() - 0.5) * 0.06;
            mira.roll = (q() - 0.5) * 0.05;
            proxMirada = 1 + q() * 1.6;
          } else if (est === "ejecutando") {
            const d = direccionA("datos") ?? direccionA("chat");
            mira.yaw = d ? d.x * 0.45 : (q() - 0.5) * 0.2;
            mira.pitch = d ? d.y * 0.2 : 0.06;
            mira.roll = 0;
            proxMirada = 1.2 + q() * 0.8;
          } else {
            mira.yaw = 0;
            mira.pitch = 0.1;
            mira.roll = -0.03;
            proxMirada = 2;
          }
          const aUsted = est === "escuchando" || est === "hablando";
          mira.ox = aUsted ? -mira.yaw * 0.7 : (q() - 0.5) * 0.4;
          mira.oy = est === "pensando" ? 0.35 : aUsted ? 0 : (q() - 0.5) * 0.2;
        }

        // Asentimientos.
        proxGesto -= dt;
        if (gesto <= 0) {
          if (est === "hablando" && boca - bocaPrev > 0.12 && Math.random() < 0.28) {
            gesto = 1;
            gestoFuerza = 0.025 + boca * 0.03;
          } else if (proxGesto <= 0) {
            if (est === "escuchando" || (est === "espera" && Math.random() < 0.25)) {
              gesto = 1;
              gestoFuerza = est === "escuchando" ? 0.045 : 0.03;
            }
            proxGesto = 2.2 + Math.random() * 2.5;
          }
        }
        gesto = Math.max(0, gesto - dt * 2.2);
        const asiente = gesto > 0 ? Math.sin((1 - gesto) * Math.PI * 2) * gestoFuerza : 0;

        // Prioridad: foco en un panel > cursor (en espera) > mirada propia.
        let yaw = mira.yaw;
        let pitch = mira.pitch;
        let ox = mira.ox;
        let oy = mira.oy;
        if (focoDir && seg < focoHasta) {
          yaw = focoDir.x * 0.5;
          pitch = focoDir.y * 0.22;
          ox = focoDir.x * 0.5;
          oy = -focoDir.y * 0.4;
        } else if (est === "espera" && seg - puntero.t < 2.5) {
          yaw = puntero.x * 0.35;
          pitch = puntero.y * 0.15;
          ox = puntero.x * 0.4;
          oy = -puntero.y * 0.3;
        }
        yaw += Math.sin(tiempo * 0.7) * 0.012 + Math.sin(tiempo * 1.9) * 0.005;
        pitch += Math.sin(tiempo * 0.9) * 0.008 + asiente + (est === "hablando" ? boca * 0.03 : 0);
        const roll = mira.roll;
        const rig = est === "ejecutando" ? 36 : 20;
        const am = 2 * Math.sqrt(rig) * 0.85;
        cab.vy += ((yaw * mov - cab.y) * rig - cab.vy * am) * dt;
        cab.vx += ((pitch * mov - cab.x) * rig - cab.vx * am) * dt;
        cab.vz += ((roll * mov - cab.z) * rig - cab.vz * am) * dt;
        cab.y += cab.vy * dt;
        cab.x += cab.vx * dt;
        cab.z += cab.vz * dt;

        // Huesos (ejes del esqueleto Biped: X = giro a lo largo del hueso).
        const resp = Math.sin(tiempo * 1.2) * mov;
        girar("Bip01_Spine1", 0, 0, resp * 0.012);
        girar("Bip01_Spine2", 0, cab.y * 0.12, resp * 0.018);
        girar("Bip01_Neck", cab.y * 0.35, cab.z * 0.3, -cab.x * 0.4);
        girar("Bip01_Head", cab.y * 0.65, cab.z * 0.7, -cab.x * 0.6);
        const hombros = resp * 0.02 + (est === "escuchando" ? 0.015 : 0) + pulsoExito * 0.01;
        girar("Bip01_L_Clavicle", 0, -hombros, 0);
        girar("Bip01_R_Clavicle", 0, hombros, 0);
        girar("Bip01_L_UpperArm", brazos.x, brazos.y, brazos.z);
        girar("Bip01_R_UpperArm", -brazos.x, -brazos.y, brazos.z);
        girar("Bip01_L_Forearm", 0, 0, -brazos.antebrazo);
        girar("Bip01_R_Forearm", 0, 0, -brazos.antebrazo);

        // Ojos: globos oculares + formas de párpados que acompañan.
        ojo.x += (ox - ojo.x) * Math.min(1, dt * 12);
        ojo.y += (oy - ojo.y) * Math.min(1, dt * 12);
        girar("Bip01_LEye", 0, ojo.y * 0.3 * mov, ojo.x * 0.35 * mov);
        girar("Bip01_REye", 0, ojo.y * 0.3 * mov, ojo.x * 0.35 * mov);

        for (const n in expr) poner(n, expr[n]);
        for (const v of VISEMAS) poner(v, visema[v]);
        poner("AK_09_EyeBlinkLeft", (expr.AK_09_EyeBlinkLeft ?? 0) + cierre);
        poner("AK_10_EyeBlinkRight", (expr.AK_10_EyeBlinkRight ?? 0) + cierre);
        poner("AK_17_EyeLookUpLeft", Math.max(0, ojo.y) * 0.5);
        poner("AK_18_EyeLookUpRight", Math.max(0, ojo.y) * 0.5);
        poner("AK_11_EyeLookDownLeft", Math.max(0, -ojo.y) * 0.5);
        poner("AK_12_EyeLookDownRight", Math.max(0, -ojo.y) * 0.5);
        for (const n in extra) poner(n, extra[n]);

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
          const mm = o as T.Mesh;
          mm.geometry?.dispose();
          const lista = (Array.isArray(mm.material) ? mm.material : [mm.material]) as (T.MeshStandardMaterial | undefined)[];
          for (const x of lista) {
            x?.map?.dispose();
            x?.normalMap?.dispose();
            x?.dispose();
          }
        });
        brillo.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })().catch((e) => {
      console.error("[avatar]", e);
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

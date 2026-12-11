// [C1] 수학·색공간 도우미(Unity Mathf와 같은 동작).
import * as THREE from 'three';

export const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const smooth01 = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); }; // Mathf.SmoothStep(0,1,t)
export const smoothstep = (a, b, x) => smooth01((x - a) / (b - a));
export const inverseLerp = (a, b, v) => (a === b ? 0 : clamp01((v - a) / (b - a)));
export const lerp = (a, b, t) => a + (b - a) * t;
export const moveTowards = (c, t, d) => (Math.abs(t - c) <= d ? t : c + Math.sign(t - c) * d);
export const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const linearToSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
// Unity 재질 색(sRGB 배열) → 셰이더용 선형 Vector3
export const lin = (c) => new THREE.Vector3(...c.slice(0, 3).map(srgbToLinear));

// Тимчасовий місток: нова three.js малює сцену з тими самими кольорами й світлом, що r128.
// На етапі покращення графіки (PBR, фізичне світло) цей файл треба прибрати й підібрати яскравість наново.
import * as THREE from 'three';

// r128 не переводила шістнадцяткові кольори із sRGB у лінійний простір.
THREE.ColorManagement.enabled = false;

function patch(chunk, from, to) {
  const source = THREE.ShaderChunk[chunk];
  const next = source.replace(from, to);
  if (next === source) console.warn(`legacy-look: у ${chunk} не знайдено ${from}, світло виглядатиме інакше`);
  THREE.ShaderChunk[chunk] = next;
}

// r128 множила яскравість світла на PI.
patch('lights_physical_pars_fragment', /vec3 irradiance = dotNL \* directLight\.color;/, 'vec3 irradiance = dotNL * directLight.color * PI;');
patch('lights_pars_begin', /return irradiance;/g, 'return irradiance * PI;');

// r128 інакше послаблювала світло з відстанню.
patch(
  'lights_pars_begin',
  /(float getDistanceAttenuation\([^)]*\)\s*\{)/,
  `$1
	if ( cutoffDistance > 0.0 && decayExponent > 0.0 ) return pow( saturate( 1.0 - lightDistance / cutoffDistance ), decayExponent );
	if ( cutoffDistance >= 0.0 ) return 1.0;
`,
);

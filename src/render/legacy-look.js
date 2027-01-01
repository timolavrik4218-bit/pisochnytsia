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

// Те, що світиться саме (вогники, екрани, очі), позначаємо прозорістю 1 + 1/64: промені його не затіняють. На екрані це та сама одиниця.
THREE.ShaderLib.basic.fragmentShader = THREE.ShaderLib.basic.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n#ifdef OPAQUE\n\tgl_FragColor.a = 1.015625;\n#endif');

// На краях стебел колір часом виходить «темнішим за чорний». На екрані цього не видно, а в кадрі для шейдерів була б чорна цятка.
patch('opaque_fragment', /vec4\( outgoingLight, diffuseColor\.a \)/, 'vec4( max( outgoingLight, vec3( 0.0 ) ), diffuseColor.a )');

// Меншому кадру, з якого складаємо більший (past.js), треба чіткіші текстури: mip[0] — на скільки рівнів.
// Масив спільний для всіх матеріалів, бо three.js копіює у кожен матеріал лише посилання на нього.
export const mip = new Float32Array(1);

for (const k of ['basic', 'lambert', 'phong', 'standard', 'physical']) THREE.ShaderLib[k].uniforms.uMip = { value: mip };
patch('map_pars_fragment', 'uniform sampler2D map;', 'uniform sampler2D map;\n\tuniform float uMip[ 1 ];');
patch('map_fragment', 'texture2D( map, vMapUv )', 'texture2D( map, vMapUv, uMip[ 0 ] )');

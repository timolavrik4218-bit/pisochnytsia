#!/bin/bash
# Збирає src/physics/physx.wasm: рушій NVIDIA PhysX 5 (BSD-3-Clause) і міст до гри (bridge.cpp).
# Треба Emscripten 4.0.19 у PATH (em++, emar) і git. Код PhysX завантажиться сам у physx/work, у git він не йде.
# Запуск: bash physx/build.sh. Перший раз — кілька хвилин, далі збирається лише міст.
set -e
here=$(cd "$(dirname "$0")" && pwd)
work=$here/work
commit=9f355ca9246febc4da9dd1b012f0dc7dec6ce0bf
mkdir -p "$work/o" "$work/inc"
cd "$work"
if [ ! -d PhysX ]; then
  git clone --filter=blob:none --no-checkout https://github.com/fabmax/PhysX.git PhysX
  git -C PhysX checkout $commit
fi
: > inc/PxConfig.h
P=$work/PhysX/physx
S=$P/source
inc="-I$work/inc -I$P/include"
for d in $(find "$S"/{common,foundation,geomutils,lowlevel,lowlevelaabb,lowleveldynamics,physx,physxextensions,scenequery,simulationcontroller,task,pvd,physxgpu,cudamanager,immediatemode} -type d \( -name include -o -name src -o -name shared \)) \
  "$S"/geomutils/src/{contact,common,convex,distance,sweep,gjk,intersection,mesh,hf,pcm,ccd,cooking} \
  "$S"/lowlevel/{api/include,common/include/collision,common/include/pipeline,common/include/utils,software/include,common/src/pipeline} \
  "$S"/physxextensions/src/serialization/Xml "$S"/physxmetadata/{core,extensions}/include; do inc="$inc -I$d"; done
export FLAGS="-std=c++14 -O3 -msimd128 -fno-rtti -fno-exceptions -ffunction-sections -fdata-sections -fstrict-aliasing -fvisibility=hidden -w \
  -DNDEBUG -DPX_SUPPORT_PVD=0 -DPX_SUPPORT_OMNI_PVD=0 -DPX_PHYSX_STATIC_LIB -DPX_PUBLIC_RELEASE=1 -DDISABLE_CUDA_PHYSX -DPX_SUPPORT_GPU_PHYSX=0 $inc" S
if [ ! -s libphysx.a ]; then
  # Кожен файл окремо, по одному на ядро; зібрані вже не чіпаємо.
  xargs -P "$(nproc)" -I{} bash -c 'o=o/$(echo {} | tr / _).o; [ -s $o ] || em++ $FLAGS -c "$S/{}" -o $o' < "$here/files.txt"
  emar rcs libphysx.a o/*.o
fi
em++ $FLAGS -Wall -c "$here/bridge.cpp" -o bridge.o
em++ -O3 -msimd128 bridge.o libphysx.a -o physx.wasm --no-entry -sSTANDALONE_WASM=1 -sFILESYSTEM=0 -sALLOW_MEMORY_GROWTH=1 \
  -sINITIAL_MEMORY=33554432 -sSTACK_SIZE=1048576 -sMALLOC=emmalloc -Wl,--gc-sections -Wl,--strip-all
cp physx.wasm "$here/../src/physics/physx.wasm"
ls -la "$here/../src/physics/physx.wasm"

#!/bin/bash
# Збирає модуль DLSS у desktop/dlss/bin. Потрібні: mingw-w64 (g++-mingw-w64-x86-64), lld, git, pdftotext.
# Файлів NVIDIA в репозиторії немає: скрипт бере їх з офіційного https://github.com/NVIDIA/DLSS.
# Запускаючи його, ви погоджуєтеся з ліцензією NVIDIA (LICENSE.txt там само); прийняти її може лише повнолітня людина.
set -e
cd "$(dirname "$0")"
mkdir -p work/o bin
[ -d work/sdk ] || git clone -q --depth 1 --filter=blob:none --no-checkout https://github.com/NVIDIA/DLSS.git work/sdk
LIB=lib/Windows_x86_64/vs2013/x64/nvsdk_ngx_s.lib
git -C work/sdk checkout HEAD -- LICENSE.txt include doc/DLSS_Programming_Guide_Release.pdf lib/Windows_x86_64/rel/nvngx_dlss.dll $LIB
[ -d work/minhook ] || git clone -q --depth 1 https://github.com/TsudaKageyu/minhook.git work/minhook
M=work/minhook; O=work/o; T=x86_64-w64-mingw32
for f in buffer hook trampoline hde/hde64; do $T-gcc -O2 -c $M/src/$f.c -I$M/include -o $O/$(basename $f).o; done
$T-gcc -O2 -w -c glue.c -o $O/glue.o
$T-g++ -O2 -fno-exceptions -fno-rtti -Wall -Wno-cast-function-type -c dlss.cc -I$M/include -Iwork/sdk/include $DEFS -o $O/dlss.o
# Бібліотека NVIDIA просить стандартні бібліотеки Microsoft. Замість них — порожні, а потрібне є в glue.c і msvcrt.dll.
for l in LIBCMT OLDNAMES libcpmt; do $T-ar rcs $O/lib$l.a $O/hde64.o; done
C=$(dirname "$($T-gcc -print-libgcc-file-name)"); W=/usr/$T/lib
ld.lld -m i386pep --shared -s -Bstatic -e DllMainCRTStartup --enable-auto-image-base -o bin/dlss.node $W/dllcrt2.o $C/crtbegin.o -L$O -L$C -L$W \
  $O/{dlss,glue,buffer,hook,trampoline,hde64}.o work/sdk/$LIB --start-group -ld3d11 -ldxgi -lstdc++ -lmingw32 -lgcc -lgcc_eh -lmoldname -lmingwex \
  -lmsvcrt -lwinpthread -ladvapi32 -luser32 -lkernel32 --end-group $C/crtend.o
cp work/sdk/lib/Windows_x86_64/rel/nvngx_dlss.dll bin/
# Ліцензії, які мають їхати разом із програмою.
cp work/sdk/LICENSE.txt bin/NVIDIA-LICENSE.txt
cp $M/LICENSE.txt bin/MinHook-LICENSE.txt
pdftotext -layout work/sdk/doc/DLSS_Programming_Guide_Release.pdf - | awk '/^ *9\.6 +3rd Party Software *$/ {on=1} /^ *9\.7 +Linux driver/ {if (on) exit} on' > bin/NVIDIA-NOTICES.txt
[ "$(wc -l < bin/NVIDIA-NOTICES.txt)" -gt 50 ]
ls -la bin

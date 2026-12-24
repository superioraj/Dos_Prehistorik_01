#!/usr/bin/env python3
"""
GAME 폴더(원본 DOS 게임 파일)를 js-dos 번들(game/game.jsdos)로 묶습니다.

사용법 (저장소 루트에서):
    python3 tools/build_bundle.py            # tools/GAME -> game/game.jsdos
    python3 tools/build_bundle.py <GAME폴더> <출력파일>

번들 = zip 파일. 루트에 게임 파일, .jsdos/dosbox.conf 에 DOSBox 설정이 들어갑니다.
"""
import os
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

DOSBOX_CONF = """\
[sdl]
autolock=false
sensitivity=100
usescancodes=true

[dosbox]
machine=svga_s3
memsize=16

[render]
frameskip=0
aspect=false

[cpu]
core=auto
cputype=auto
cycles=fixed 12000

[mixer]
nosound=false
rate=44100
blocksize=1024
prebuffer=20

[sblaster]
sbtype=sb16
sbbase=220
irq=7
dma=1
hdma=5
sbmixer=true
oplmode=auto
oplemu=default
oplrate=44100

[speaker]
pcspeaker=true

[dos]
xms=true
ems=true
umb=true
keyboardlayout=auto

[autoexec]
echo off
mount c .
c:
HISTORIK
"""


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "GAME")
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, "game", "game.jsdos")
    if not os.path.isdir(src):
        sys.exit(f"게임 폴더가 없습니다: {src}")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    count = 0
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        z.writestr(".jsdos/dosbox.conf", DOSBOX_CONF.replace("\n", "\r\n"))
        for root, _dirs, files in os.walk(src):
            for name in sorted(files):
                p = os.path.join(root, name)
                rel = os.path.relpath(p, src).replace(os.sep, "/")
                # DOS는 8.3 대문자 이름을 기대하므로 대문자로 저장
                z.write(p, rel.upper())
                count += 1
    print(f"{count}개 파일 -> {out} ({os.path.getsize(out)/1024/1024:.2f} MB)")


if __name__ == "__main__":
    main()

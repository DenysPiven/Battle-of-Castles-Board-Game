"""Builds the narration track of the film from the recorded voice.

  python film/voice.py <recording>

film/voice.json says which part of the recording is the kept take of each line; film/script.json
says when each line starts. The voice is cleaned (rumble and hiss off, a little presence, evened
out) and every take is laid at the start of its scene. Writes film/out/voice/track.wav.
"""
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / 'out' / 'voice'
OUT.mkdir(parents=True, exist_ok=True)
script = json.loads((HERE / 'script.json').read_text())
voice = json.loads((HERE / 'voice.json').read_text())

CLEAN = ('highpass=f=85,afftdn=nr=14:nf=-52:tn=1,'
         'equalizer=f=220:t=q:w=1.2:g=-2.5,equalizer=f=3600:t=q:w=1.1:g=3.5,equalizer=f=9000:t=q:w=1.5:g=1.5,'
         'deesser=i=0.3,acompressor=threshold=-22dB:ratio=3:attack=8:release=140:makeup=3,'
         'loudnorm=I=-16:TP=-1.5:LRA=7')


def run(*args):
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', *args], check=True)


run('-i', sys.argv[1], '-vn', '-ac', '1', '-ar', '48000', '-af', CLEAN, str(OUT / 'clean.wav'))
inputs, chains, at = [], [], 0.0
for n, item in enumerate(script):
    start, end = voice['clips'][item['id']]
    length = end - start
    assert length + voice['lead'] <= item['dur'], item['id']
    inputs += ['-ss', f'{start:.3f}', '-t', f'{length:.3f}', '-i', str(OUT / 'clean.wav')]
    delay = round((at + voice['lead']) * 1000)
    chains.append(f'[{n}]afade=t=in:d=0.04,afade=t=out:st={length - 0.08:.3f}:d=0.08,adelay={delay}[a{n}]')
    at += item['dur']
mix = ''.join(f'[a{n}]' for n in range(len(script))) + f'amix=inputs={len(script)}:normalize=0,apad=whole_dur={at:.3f}[out]'
run(*inputs, '-filter_complex', ';'.join(chains) + ';' + mix, '-map', '[out]', '-ar', '48000', str(OUT / 'track.wav'))
print(f'{at:.1f} s')

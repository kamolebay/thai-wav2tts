#!/usr/bin/env python3
"""สร้าง soundwav1.wav ใหม่จากคลังเสียง Woman1 (snd.zip) และอัปเดตตารางชิ้นเสียงใน js/wav1.js

ใช้ (จากโฟลเดอร์ repo):  python3 tools/make_soundwav.py snd.zip
แก้เฉพาะส่วนตาราง (soundrate ... soundmarks) ใน js/wav1.js
ส่วนโค้ดสร้างพยางค์ที่อยู่ถัดไปในไฟล์คงเดิม

ไฟล์ดิบในคลัง (ตามโค้ดโหลดไฟล์ของ salika.exe):
  uint32 n | int32 marks[n+1] | uint32 ns | int16 pcm[ns]   @44100 mono
  pcm เก็บกลับหลังและกลับเฟส ต้องเรียงใหม่ก่อนใช้ · marks = ตำแหน่งขอบคาบเสียงในเสียงที่เรียงแล้ว
"""
import io, json, os, re, struct, sys, zipfile

SNDZIP, OUT = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else '.')
RATE = 44100

# ------------------------------------------------------------------ 1. คลังเสียง -> soundwav1.wav + wav1.js
def old_name(key):
    """woman1_thai_a/ae/b-.wav -> a_ae_b-.wav  (ระบบตั้งชื่อเดิมของ wav1.js)"""
    folder, *rest = key.split('/')
    sub, fname = (rest[0], rest[1]) if len(rest) == 2 else ('no', rest[0])
    fname = fname.lower()
    if folder == 'woman1_thai_head': return 'h_' + fname
    if folder == 'woman1_thai_a':    return f'a_{sub}_{fname}'
    if folder == 'woman1_thai_b':    return f'b_{sub}_{fname}'
    if folder == 'woman1_thai_tail': return f't_{sub}_{fname}'
    if folder == 'woman1_thai_v':    return 'v_' + fname
    if folder == 'woman1_thai_suffix': return 's_-' + fname[1:]          # +d.wav -> s_-d.wav
    return None                                                          # woman1_tone = ตาราง ไม่ใช่เสียง

def decode(b):
    n, = struct.unpack_from('<I', b, 0)
    marks = struct.unpack_from('<%di' % (n + 1), b, 4)
    o = 4 + 4 * (n + 1)
    ns, = struct.unpack_from('<I', b, o)
    if len(b) != o + 4 + 2 * ns or marks[-1] > ns:
        raise ValueError('รูปแบบไฟล์ไม่ตรง')
    s = struct.unpack_from('<%dh' % ns, b, o + 4)
    pcm = struct.pack('<%dh' % ns, *[min(32767, -v) for v in reversed(s)])
    return [q - p for p, q in zip(marks, marks[1:])], pcm

pieces = {}
with zipfile.ZipFile(SNDZIP) as z:
    for n in z.namelist():
        parts = n.replace('\\', '/').lower().split('/')
        idx = [i for i, s in enumerate(parts) if s.startswith('woman1_')]
        if not idx or not n.lower().endswith('.wav'):
            continue
        key = '/'.join(parts[idx[0]:])
        on = old_name(key)
        if on:
            pieces[on] = decode(z.read(n))

pcm = io.BytesIO(); seen = {}
names, starts, durs, pers = [], [], [], []      # pers = ความยาวแต่ละคาบเสียง
for on in sorted(pieces):
    per, data = pieces[on]
    if data not in seen:
        seen[data] = pcm.tell() // 2
        pcm.write(data)
    names.append(on); starts.append(seen[data]); durs.append(len(data) // 2); pers.append(per)
sil = pcm.tell() // 2
pcm.write(b'\0' * int(RATE * 0.12) * 2)                              # ความเงียบสำหรับ znull / zsil
names += ['znull.wav', 'zsil.wav']; starts += [sil, sil]; durs += [int(RATE * 0.02), int(RATE * 0.1095)]; pers += [[], []]

raw = pcm.getvalue()
fmt = struct.pack('<HHIIHH', 1, 1, RATE, RATE * 2, 2, 16)
body = b'WAVE' + b'fmt ' + struct.pack('<I', 16) + fmt + b'data' + struct.pack('<I', len(raw)) + raw
os.makedirs(os.path.join(OUT, 'js'), exist_ok=True)
open(os.path.join(OUT, 'soundwav1.wav'), 'wb').write(b'RIFF' + struct.pack('<I', len(body)) + body)

sec = lambda v: float(f'{v / RATE:.7f}')
wav1 = ('// ตารางชิ้นเสียงใน soundwav1.wav (สร้างด้วย tools/make_soundwav.py)\n'
        '// soundwav = ชื่อชิ้น, soundstart/sounddur = วินาที, soundperiod = จำนวนคาบเสียงของชิ้น\n'
        '// soundmarks = ความยาวแต่ละคาบเสียงของชิ้น (แซมเปิล)\n'
        f'var soundrate = {RATE};\n'
        f'var soundwav = {json.dumps(names)};\n\n'
        f'var soundstart = {json.dumps([sec(s) for s in starts])};\n\n'
        f'var sounddur = {json.dumps([sec(d) for d in durs])};\n\n'
        f'var soundperiod = {json.dumps([len(p) for p in pers])};\n\n'
        f'var soundmarks = {json.dumps(pers, separators=(",", ":"))};\n')
print(f'soundwav1.wav: {len(names)} ชิ้น, {len(raw) / 2 / RATE:.1f} วินาที, {(len(body) + 8) / 1e6:.2f} MB')


path = os.path.join(OUT, 'js', 'wav1.js')
cur = open(path, encoding='utf-8').read()
start = cur.index('// ตารางชิ้นเสียงใน soundwav1.wav')
end = cur.index('\n', cur.index('var soundmarks = ')) + 1
open(path, 'w', encoding='utf-8').write(cur[:start] + wav1 + cur[end:])
print('updated', path)

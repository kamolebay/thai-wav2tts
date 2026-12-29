"use strict";
var tone0=[1,1,1.1,1,1.2];
var tone1=[1,1,1.2,1,0.8];
var tone2=[1,0.95,1.2,1,0.9];
var tone3=[1,0.9,1.1,1.2,1];
var tone4=[1,0.85,1,1.2,1];
var tone5=[1,0.83,0.95,1.4,1.2];
var tone6=[1,0.8,0.9,1.4,1.4];
var tone7=[1,0.8,0.85,1.2,1.6];
var tone8=[1,0.8,0.8,1.2,1.8];

class Crunker {
  constructor({ sampleRate = 44100 } = {}) {
    this._sampleRate = sampleRate;
    this._context = this._createContext();
  }

  _createContext() {
    window.AudioContext =
      window.AudioContext ||
      window.webkitAudioContext ||
      window.mozAudioContext;
    return new AudioContext();
  }

  async fetchAudio(...filepaths) {
    const files = filepaths.map(async filepath => {
      const buffer = await fetch(filepath).then(response =>
        response.arrayBuffer()
      );
      return await this._context.decodeAudioData(buffer);
    });
    return await Promise.all(files);
  }

  mergeAudio(buffers) {
	let duration = this._maxDuration(buffers);
    let output = this._context.createBuffer(
      1,
      this._sampleRate * this._maxDuration(buffers),
      this._sampleRate
    );

    buffers.map(buffer => {
      for (let i = buffer.getChannelData(0).length - 1; i >= 0; i--) {
        output.getChannelData(0)[i] += buffer.getChannelData(0)[i];
      }
    });
      return [output, duration];

  }
  

  concatAudio(buffers) {
	 let duration = this._sumDuration(buffers);
    let output = this._context.createBuffer(
        1,
        this._totalLength(buffers),
        this._sampleRate
      ),
      offset = 0;
    buffers.map(buffer => {
      output.getChannelData(0).set(buffer.getChannelData(0), offset);
      offset += buffer.length;
    });

    return [output, duration];
  }
  
  

  play(buffer) {
    const source = this._context.createBufferSource();
    source.buffer = buffer;
    source.connect(this._context.destination);
    source.start();
    return source;
  }
  
  playtone(buffer,duration,tone) {
	if ((buffer) && (duration)) {
		const source = this._context.createBufferSource();
		source.buffer = buffer;
		source.connect(this._context.destination);
		var waveArray = new Float32Array(9);
		waveArray[0] = tone0[tone];
		waveArray[1] = tone1[tone];
		waveArray[2] = tone2[tone];
		waveArray[3] = tone3[tone];
		waveArray[4] = tone4[tone];
		waveArray[5] = tone5[tone];
		waveArray[6] = tone6[tone];
		waveArray[7] = tone7[tone];
		waveArray[8] = tone8[tone];
		source.playbackRate.setValueCurveAtTime(waveArray, this._context.currentTime, duration);
		source.start(0);
		sleep(duration*1000 + 100);
	}
    //return source;
	return true;
  }
  sleep(millis)
	{
		var date = new Date();
		var curDate = null;
		do { curDate = new Date(); }
		while(curDate-date < millis);
	}

  export(buffer, audioType) {
    const type = audioType || "audio/mp3";
    const recorded = this._interleave(buffer);
    const dataview = this._writeHeaders(recorded);
    const audioBlob = new Blob([dataview], { type: type });

    return {
      blob: audioBlob,
      url: this._renderURL(audioBlob),
      element: this._renderAudioElement(audioBlob, type)
    };
  }

  download(blob, filename) {
    const name = filename || "crunker";
    const a = document.createElement("a");
    a.style = "display: none";
    a.href = this._renderURL(blob);
    a.download = `${name}.${blob.type.split("/")[1]}`;
    a.click();
    return a;
  }

  notSupported(callback) {
    return !this._isSupported() && callback();
  }

  close() {
    this._context.close();
    return this;
  }

  _maxDuration(buffers) {
    return Math.max.apply(Math, buffers.map(buffer => buffer.duration));
  }
  _sumDuration(buffers) {
	 let sumDur = 0;
	for(var i = 0, len = buffers.length; i < len; i++) {
    sumDur += buffers[i].duration;  
}
    return sumDur;
  }
  _totalLength(buffers) {
    return buffers.map(buffer => buffer.length).reduce((a, b) => a + b, 0);
  }

  _isSupported() {
    return "AudioContext" in window;
  }

  _writeHeaders(buffer) {
    let arrayBuffer = new ArrayBuffer(44 + buffer.length * 2),
      view = new DataView(arrayBuffer);

    this._writeString(view, 0, "RIFF");
    view.setUint32(4, 32 + buffer.length * 2, true);
    this._writeString(view, 8, "WAVE");
    this._writeString(view, 12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 2, true);
    view.setUint32(24, this._sampleRate, true);
    view.setUint32(28, this._sampleRate * 4, true);
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    this._writeString(view, 36, "data");
    view.setUint32(40, buffer.length * 2, true);

    return this._floatTo16BitPCM(view, buffer, 44);
  }

  _floatTo16BitPCM(dataview, buffer, offset) {
    for (var i = 0; i < buffer.length; i++, offset += 2) {
      let tmp = Math.max(-1, Math.min(1, buffer[i]));
      dataview.setInt16(offset, tmp < 0 ? tmp * 0x8000 : tmp * 0x7fff, true);
    }
    return dataview;
  }

  _writeString(dataview, offset, header) {
    let output;
    for (var i = 0; i < header.length; i++) {
      dataview.setUint8(offset + i, header.charCodeAt(i));
    }
  }

  _interleave(input) {
    let buffer = input.getChannelData(0),
      length = buffer.length * 2,
      result = new Float32Array(length),
      index = 0,
      inputIndex = 0;

    while (index < length) {
      result[index++] = buffer[inputIndex];
      result[index++] = buffer[inputIndex];
      inputIndex++;
    }
    return result;
  }

  _renderAudioElement(blob, type) {
    const audio = document.createElement("audio");
    audio.controls = "controls";
    audio.type = type;
    audio.src = this._renderURL(blob);
    return audio;
  }

  _renderURL(blob) {
    return (window.URL || window.webkitURL).createObjectURL(blob);
  }
}


/* =====================================================================
   ThaiTTS · ส่วนต่อเสียง (ใช้ร่วมกับ wav1.js และ thaicut_w2s3.js)
   วางวลี จังหวะ ทำนองประโยค ต่อพยางค์เป็นประโยค เล่นเสียง และส่งออก WAV
   ===================================================================== */
const SR = 44100;                       // อัตราเดียวกับคลังต้นฉบับ
const msS = m => Math.round(SR * m / 1000);
const __ready = { bank: false };
let __speed = 80;                       // 80 = ความเร็วปกติ
function speedF(){ return __speed / 100; }
let audioCtx = null, playingSrc = null;

/* ============================================================
   AUDIO DSP  (typed-array, no AudioBuffer churn)
   ============================================================ */
function xfAppend(a, b, xf){
  if(!b || b.length === 0) return a || new Float32Array(0);
  if(!a || a.length === 0) return b;
  xf = Math.min(xf, a.length, b.length);
  const out = new Float32Array(a.length + b.length - xf);
  out.set(a.subarray(0, a.length - xf));
  const base = a.length - xf;
  for(let i = 0; i < xf; i++){
    const t = (i + 1) / (xf + 1);
    out[base + i] = a[base + i] * (1 - t) + b[i] * t;
  }
  out.set(b.subarray(xf), a.length);
  return out;
}
/* ============================================================
   จังหวะ + ทำนองประโยค ตามโค้ดจริงใน salika.exe (ไล่จาก disassembly)
     หน่วยเวลาของต้นฉบับ = แซมเปิล @44100  (normalsyllable 12000 = 272 ms)
     ท้ายวลี x endchunk 1.7 · ท้ายประโยค x endsentence 2.0          (0x43027c)
     ส่วนที่ขาดถึงเป้าหมายแบ่งยืดตามชนิดตัวสะกด                        (0x434db4)
     ทำนอง: I = intonationrate*(n-1) ไล่เส้นตรง +0.75 -> -0.25 ตามลำดับพยางค์
            n ไม่เกิน intlimit 7 · บวกเข้ากับความถี่ · ความดัง = exp(I*400) (0x42d630)
   ============================================================ */
const PROS = {
  sylMs: 272, baseSpeed: 0.8,             // 272 ms ที่ความเร็วค่าเริ่มต้นของแอป (80)
  inner: 0.85,                            // พยางค์ที่ไม่ใช่ท้ายคำ (คำไทยเน้นพยางค์ท้าย)
  end: { none:1, minor:1.25, chunk:1.7, sentence:2.0 },
  pauseMs: { soft:40, minor:68, chunk:230, sentence:560 },
  intRate: 0.00015, intLimit: 7, int2vol: 400, refPeriod: 203,
  coart: 0.45                             // ระดับเสียงต้นพยางค์ไหลต่อจากพยางค์ก่อน
};
// ช่วงปิดปากก่อนระเบิดเสียง (ms) — spacef ของต้นฉบับให้ค่ากับ พ ท ก จ เป็นหลัก
const ONSET_GAP = { bp:45, bpr:45, bpl:45, pr:45, pl:45, dt:45, dtr:45, g:35, gr:40, gl:40, gw:40,
                    j:25, th:12, thr:25, tr:25, ph:12, phr:25, phl:25, kh:18, khr:30, khl:30, khw:30, ch:12 };
function intonation(i, n){                // i = ลำดับพยางค์ (เริ่ม 1, เศษส่วนได้), n = จำนวนพยางค์ในวลี
  if(n < 2) return 0;
  const m = Math.min(n, PROS.intLimit) - 1, u = Math.max(0, Math.min(1, (i - 1) / (n - 1)));
  return PROS.intRate * m * (0.75 * (1 - u) - 0.25 * u);
}
const intPitch = I => 1 + I * PROS.refPeriod;
const intGain  = I => Math.exp(I * PROS.int2vol);

/* ============================================================
   RENDER / PLAY / EXPORT
   ============================================================ */
const BREAK_BEFORE = new Set(["และ","แต่","หรือ","เพราะ","ซึ่ง","โดย","เพื่อ","ถ้า","หาก","เมื่อ","เนื่องจาก","ดังนั้น","เพราะว่า","แต่ว่า"]);
const NUM_WORD = /^(?:ศูนย์|หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า|สิบ|เอ็ด|ยี่สิบ|ร้อย|พัน|หมื่น|แสน|ล้าน|จุด|ลบ|เปอร์เซ็นต์)+$/;
// วางแผนวลี: คำ -> รายการพยางค์พร้อมลำดับในวลี, ระดับการหยุดท้าย และเป้าหมายความยาว
function planPhrases(tokens){
  const items = [];                                   // {w, sy:[...], brk}  brk = การหยุดหลังคำนี้
  const rank = { none:0, soft:1, minor:2, chunk:3, sentence:4 };
  let afterRepeat = false;
  const isNum = w => w && (NUM_WORD.test(w.word) || /^[a-zA-Z']+$/.test(w.word));
  for(let i = 0; i < tokens.length; i++){
    const t = tokens[i], last = items[items.length - 1];
    if(t.pause){
      if(!last) continue;
      let k = t.pause;
      if(t.space){                                    // เว้นวรรคหลัง ๆ หรือรอบตัวเลข/อังกฤษ ไม่ใช่จุดหยุดหายใจ
        let nx = i + 1; while(tokens[nx] && tokens[nx].space) nx++;
        if(afterRepeat || isNum(last) || isNum(tokens[nx])) k = "soft";
      }
      if(rank[k] > rank[last.brk]) last.brk = k;
      continue;
    }
    if(t.repeat){
      if(last && last.phon){ items.push({...last, word:last.word + " ๆ", brk:"none"}); last.brk = "none"; }
      afterRepeat = true; continue;
    }
    afterRepeat = false;
    items.push({...t, brk:"none"});
  }
  const spoken = items.filter(w => w.phon);
  for(const w of spoken) w.sy = w.phon.split("|").filter(s => s.split("-").length >= 3);
  if(spoken.length) spoken[spoken.length - 1].brk = "sentence";
  // วลียาวที่ไม่มีเว้นวรรค: หยุดสั้นๆ (skipshort) ก่อนคำเชื่อม
  const hard = b => rank[b] >= rank.chunk;
  let run = 0;
  for(let i = 0; i < spoken.length; i++){
    let ahead = 0; for(let k = i; k < spoken.length; k++){ ahead += spoken[k].sy.length; if(hard(spoken[k].brk)) break; }
    if(i && run >= 8 && ahead >= 4 && BREAK_BEFORE.has(spoken[i].word) && rank[spoken[i - 1].brk] < 2){ spoken[i - 1].brk = "minor"; run = 0; }
    run = hard(spoken[i].brk) ? 0 : run + spoken[i].sy.length;
  }
  // นับพยางค์ต่อวลี -> ทำนองลดระดับ
  for(let i = 0; i < spoken.length; ){
    let e = i, n = 0;
    while(e < spoken.length){ n += spoken[e].sy.length; if(hard(spoken[e++].brk)) break; }
    let c = 0;
    for(; i < e; i++){ spoken[i].at = c; spoken[i].n = n; c += spoken[i].sy.length; }
  }
  return items;
}
function renderText(text){ return renderItems(planPhrases(segment(thaiNumbers(text)))); }
function renderItems(items){
  missing.clear();
  const allMarks = [];
  const tempo = PROS.baseSpeed / speedF();            // 1 = ความเร็วค่าเริ่มต้น
  const wordInfos = [], sylPos = [];
  let full = null, prev = null;                       // prev = {fin, brk, endRate, cls}
  // เตรียมรายการพยางค์ทั้งข้อความก่อน เพื่อให้พยางค์รู้ว่าถัดไปคืออะไร
  const flat = [];
  for(const w of items){
    const info = w.phon ? {word:w.word + (w.rule ? "*" : ""), phon:w.phon, chains:[], audio:null} : {word:w.word, unknown:true};
    wordInfos.push(info);
    if(w.phon) w.sy.forEach((syl, si) => flat.push({w, info, syl, si, last: si === w.sy.length - 1}));
  }
  for(let k = 0; k < flat.length; k++){
    const {w, info, si, last} = flat[k];
    let syl = flat[k].syl;
    const p = syl.split("-"); while(p.length < 5) p.push("");
    // อะ เปิดกลางคำ (มะ- ตะ- กะ- ละ-): ลดน้ำหนักเหมือนที่คนพูด ยกเว้น พระ
    let toneK;
    if(!last && p[1] === "a" && !p[2] && p[0] !== "phr" && (p[4] === "f" || p[4] === "c" || !p[4])){ p[4] = "r"; toneK = 0.55; syl = p.join("-"); }
    const cls = p[4] || "f", brk = last ? w.brk : "none";
    const next = flat[k + 1];
    const I = d => intonation(w.at + si + 1 + d, w.n);
    const hardEnd = brk === "chunk" || brk === "sentence";
    let target = 0;
    if(cls === "h") target = msS(125 * tempo);       // พยางค์เบา: สั้นและไม่ยืด
    else target = msS(PROS.sylMs * tempo) *
      (brk === "none" || brk === "soft" ? (last ? 1 : PROS.inner) * (cls === "r" ? 0.7 : 1) : PROS.end[brk]);
    const gapB = prev ? gapMs(prev, p[0]) : 0;
    const joined = prev && gapB < 15;
    const r = buildSyllable(syl, {
      phraseFinal: hardEnd, wordFinal: last, target, toneK,
      int0: I(-0.5), int1: I(0.5),
      prevRate: joined ? prev.endRate : 0,
      joinNext: !!next && brk === "none"
    });
    info.chains.push(r);
    const gapN = Math.round(msS(gapB * (prev && prev.brk === "none" ? tempo : Math.sqrt(tempo))));
    if(full && gapN > 0) full = xfAppend(full, new Float32Array(gapN), 0);
    // พยางค์ต่อเนื่องไม่มีช่องว่าง: กลืนกันด้วย crossfade สั้นๆ
    const xf = full && !gapN ? msS(SONORANT.has(r.ini) ? 14 : 8) : 0;
    const at = (full ? full.length : 0) - xf;
    for(const m of r.marks) allMarks.push({at: at + m.at, label:m.label, word:w.word});
    full = xfAppend(full, r.audio, xf);
    sylPos.push([at, full.length]);
    if(si === 0) info.a = Math.max(0, at);
    info.b = full.length;
    prev = {fin:r.fin, brk, endRate:r.audio.endRate || 0, cls};
  }
  const samples = softLimit(clarity(full || new Float32Array(0)));
  for(const f of wordInfos) if(f.b) f.audio = withFade(samples.slice(f.a, f.b), 4, 8);
  return {samples, wordInfos, sylPos, diag: diagnoseSpikes(samples, allMarks)};
}
// ช่องว่างระหว่างพยางค์: ปกติ 0 (ต้นฉบับ space=0) เว้นแต่ช่วงปิดปากของตัวสะกดกัก/พยัญชนะต้นระเบิด
function gapMs(prev, ini){
  if(prev.brk !== "none") return PROS.pauseMs[prev.brk] + (STOP_FINALS.has(prev.fin) && prev.brk === "soft" ? 40 : 0);
  const onset = ONSET_GAP[ini] || 0;
  if(STOP_FINALS.has(prev.fin)) return Math.max(75, onset + 45);
  return prev.cls === "h" ? onset * 0.6 : onset;
}
function diagnoseSpikes(x, marks){
  // หา "จุดสะดุด" (กระโดดของสัญญาณ) แล้วชี้ว่าอยู่ในชิ้นเสียงไหน/รอยต่อไหน
  marks.sort((a, b) => a.at - b.at);
  const events = [];
  let last = -1e9;
  for(let i = 1; i < x.length; i++){
    if(Math.abs(x[i] - x[i-1]) > 0.6){
      if(i - last > msS(10)) events.push(i);
      last = i;
    }
  }
  const counts = new Map();
  for(const pos of events){
    // ชิ้นเสียงที่ครอบตำแหน่งนี้ = mark สุดท้ายที่ at <= pos
    let m = null;
    for(const mm of marks){ if(mm.at <= pos) m = mm; else break; }
    if(!m){ counts.set("นอกช่วงเสียง", (counts.get("นอกช่วงเสียง")||0)+1); continue; }
    const nearJoin = (pos - m.at) < msS(8);
    const key = (nearJoin ? "รอยต่อ→" : "ใน ") + m.label + ` (${m.word})`;
    counts.set(key, (counts.get(key)||0)+1);
  }
  return {n: events.length, top: [...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,6)};
}
function softLimit(x){
  // ปรับระดับรวมเบาๆ (คูณไม่เกิน 2 เท่า) — ไม่บีบอัด dynamic ของเสียงพูด
  let peak = 0;
  for(let i = 0; i < x.length; i++){ const a = Math.abs(x[i]); if(a > peak) peak = a; }
  if(peak < 1e-6) return x;
  const g = Math.min(0.85 / peak, 2.0);
  for(let i = 0; i < x.length; i++){
    const v = x[i] * g;
    x[i] = Math.abs(v) > 0.95 ? Math.sign(v) * (0.95 + 0.05 * Math.tanh((Math.abs(v) - 0.95) / 0.05)) : v;
  }
  return x;
}

async function play(samples){
  try{
    // เบราว์เซอร์บางตัวปล่อยให้ AudioContext ค้างในสถานะ suspended/interrupted
    // (เช่น หลังสลับแท็บ หรือไม่ได้เล่นมานาน) — ถ้าเจอสถานะแปลกๆ ให้สร้างใหม่แทนพยายามฟื้น
    if(audioCtx && (audioCtx.state === "closed")) audioCtx = null;
    if(!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if(audioCtx.state === "suspended") await audioCtx.resume();
    stopPlayback();
    const buf = audioCtx.createBuffer(1, Math.max(1, samples.length), SR);
    buf.copyToChannel(samples, 0);
    playingSrc = audioCtx.createBufferSource();
    playingSrc.buffer = buf;
    playingSrc.connect(audioCtx.destination);
    playingSrc.start();
  }catch(err){
    console.error(err);
  }
}
function stopPlayback(){
  if(playingSrc){ try{ playingSrc.stop(); }catch(e){} playingSrc = null; }
}
function exportWav(samples){
  const n = samples.length, buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
  const ws = (o, s) => { for(let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  ws(0,"RIFF"); dv.setUint32(4, 36 + n * 2, true); ws(8,"WAVE"); ws(12,"fmt ");
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, SR, true); dv.setUint32(28, SR * 2, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  ws(36,"data"); dv.setUint32(40, n * 2, true);
  for(let i = 0; i < n; i++)
    dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  const url = URL.createObjectURL(new Blob([buf], {type:"audio/wav"}));
  const a = document.createElement("a");
  a.href = url; a.download = "output_speech.wav"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

window.ThaiTTS = window.ThaiTTS || {};
const __PAUSE = { "_":"chunk", "__":"sentence", "~":"minor" };
Object.assign(window.ThaiTTS, {
  SR,
  isReady(){ return !!dict && __ready.bank; },          // dict ประกาศใน thaicut_w2s3.js
  // คำอ่าน: พยางค์คั่นด้วย | คำคั่นด้วยช่องว่าง และ _ = หยุดวลี, __ = จบประโยค, ~ = หยุดสั้น
  async renderPhonetic(str){
    const t = String(str).trim().split(/\s+/).filter(Boolean).map(w => __PAUSE[w] ? {pause:__PAUSE[w]} : {word:w, phon:w});
    return renderItems(planPhrases(t)).samples;
  },
  async renderText(text){ return renderText(text).samples; },
  async speakPhonetic(str){ const s = await this.renderPhonetic(str); if(s.length) play(s); return s; },
  async speakText(text){ const s = await this.renderText(text); if(s.length) play(s); return s; },
  stop(){ try{ stopPlayback(); }catch(_){} },
  setSpeed(x){ __speed = Math.round(80 * Math.max(0.5, Math.min(1.75, +x || 1))); },
  missing(){ return [...missing]; }
});

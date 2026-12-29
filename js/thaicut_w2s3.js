// Project: thai-cut-slim
// CreatedBy: Comdevx
// Email: comdevx@gmail.com
// Created: 2019/10/25
// ปรับปรุง: ดิกชันนารีใหม่ (word:phon:freq), ตัดคำแบบ Viterbi + ความถี่คำ, ตัวอ่านตามหลักภาษา
//           สำหรับคำที่ไม่มีในดิก, ตัวเดาเสียงคำอังกฤษ และอ่านตัวเลขไทยถูกหลัก
//           ตัวแปร/ฟังก์ชันเดิมยังใช้ได้: dicthai, thaicut(), numinWords(), numreplace_rule()
"use strict";

let dict = null;              // Map คำ -> {phon, freq}
let maxWordLen = 0;

/* ============================================================
   RULE-BASED THAI READER — อ่านพยางค์เดี่ยวที่ไม่มีในดิกชันนารี
   ============================================================ */
const TH_CONS = {};  // อักษร -> {tok, cls}  cls: M กลาง / H สูง / L ต่ำ
[["ก","g","M"],["ข","kh","H"],["ฃ","kh","H"],["ค","kh","L"],["ฅ","kh","L"],["ฆ","kh","L"],
 ["ง","ng","L"],["จ","j","M"],["ฉ","ch","H"],["ช","ch","L"],["ซ","s","L"],["ฌ","ch","L"],
 ["ญ","y","L"],["ฎ","d","M"],["ฏ","dt","M"],["ฐ","th","H"],["ฑ","th","L"],["ฒ","th","L"],
 ["ณ","n","L"],["ด","d","M"],["ต","dt","M"],["ถ","th","H"],["ท","th","L"],["ธ","th","L"],
 ["น","n","L"],["บ","b","M"],["ป","bp","M"],["ผ","ph","H"],["ฝ","f","H"],["พ","ph","L"],
 ["ฟ","f","L"],["ภ","ph","L"],["ม","m","L"],["ย","y","L"],["ร","r","L"],["ล","l","L"],
 ["ว","w","L"],["ศ","s","H"],["ษ","s","H"],["ส","s","H"],["ห","h","H"],["ฬ","l","L"],
 ["อ","","M"],["ฮ","h","L"]].forEach(([c,t,k])=>TH_CONS[c]={tok:t,cls:k});
const TH_FIN = {"ง":"ng","น":"n","ณ":"n","ญ":"n","ร":"n","ล":"n","ฬ":"n","ม":"m",
 "ย":"y","ว":"w","ก":"k","ข":"k","ค":"k","ฆ":"k","ด":"t","จ":"t","ช":"t","ซ":"t","ฎ":"t",
 "ฏ":"t","ฐ":"t","ฑ":"t","ฒ":"t","ต":"t","ถ":"t","ท":"t","ธ":"t","ศ":"t","ษ":"t","ส":"t",
 "บ":"p","ป":"p","พ":"p","ฟ":"p","ภ":"p"};
const TH_CLUSTER2 = {"ร":"r","ล":"l","ว":"w"};   // พยัญชนะควบแท้
const TONE_MARKS = {"่":1,"้":2,"๊":3,"๋":4};
const SHORT_RULE = new Set(["a","i","e","ae","u","oo","aw","eu","er","am","ai","ao","eo"]);  // เอีย/อัว/เอือ = สระยาว

function thaiTone(cls, mark, dead, short_){
  if(mark === 1) return cls === "L" ? "F" : "L";
  if(mark === 2) return cls === "L" ? "H" : "F";
  if(mark === 3) return "H";
  if(mark === 4) return "R";
  if(!dead) return cls === "H" ? "R" : "M";
  if(cls !== "L") return "L";
  return short_ ? "H" : "F";
}

/* ============================================================
   ENGLISH WORD READER — คำอังกฤษที่ไม่มีในดิกชันนารี (นอกเหนือ 6,000 คำจาก senermo.bpl)
   ============================================================
   หลักการ: ประมาณเสียงแบบหยาบๆ จากตัวสะกดภาษาอังกฤษ (ไม่แม่นเท่าตัวอ่านไทยเลย เพราะ
   การสะกดอังกฤษไม่สม่ำเสมอเท่าไทยมาก — นี่คือ "ทางเลือกสำรองสุดท้าย" ไม่ใช่คำตอบที่แม่นยำ
   ถ้าคำนั้นมีอยู่แล้วในดิกชันนารี (senermo.bpl) จะใช้คำในดิกก่อนเสมอ อันนี้ใช้เมื่อไม่พบจริงๆ เท่านั้น
   ============================================================ */
const EN_VOWEL_DIGRAPH = [   // เรียงยาวไปสั้น ตรวจจับก่อน
  ["eigh","aa"], ["augh","or"], ["ough","o"],
  ["are","aa"], ["air","ae"], ["ere","er"], ["eer","ia"], ["ear","ia"],
  ["our","or"], ["our$","aw"], ["oor","or"],
  ["tion","ch,a,n"], // handled separately below
  ["igh","ai"], ["ay","ai"], ["ai","ai"], ["ee","ii"], ["ea","ii"],
  ["oo","uu"], ["oa","o:"], ["oe","o:"], ["ow","ao"], ["ou","ao"],
  ["oy","aawy"], ["oi","aawy"], ["ue","uu"], ["ui","uu"],
  ["au","or"], ["aw","or"], ["ar","aa"], ["er","er"], ["ir","er"], ["or","aaw"], ["ur","er"],
  ["a_e","ai"], ["i_e","ai"], ["o_e","o:"], ["u_e","uu"], ["e_e","ii"],
];
const EN_VOWEL_SINGLE = { a:"a", e:"e", i:"i", o:"o", u:"u", y:"i" };
const EN_CONS_DIGRAPH = [
  ["tch","ch"], ["dge","j"], ["ck","k"], ["ph","f"], ["th","th"], ["sh","ch"], ["ch","ch"],
  ["wh","w"], ["ng","ng"], ["qu","kw"], ["gh",""], ["kn","n"], ["wr","r"], ["gn","n"],
];
const EN_CONS_CLUSTER_INI = { // ควบกล้ำที่ตรงกับคลังไทยพอประมาณ
  bl:"bl", br:"br", cl:"cl", cr:"cr", dr:"dr", fl:"fl", fr:"fr", gl:"gl", gr:"gr",
  pl:"pl", pr:"pr", tr:"tr", kl:"khl", kr:"khr", kw:"khw", tw:"t", sw:"s", sp:"s",
  st:"s", sk:"s", sm:"s", sn:"s", sl:"s"
};
const EN_CONS_SINGLE_INI = {   // พยัญชนะต้น
  b:"b", c:"kh", d:"d", f:"f", g:"g", h:"h", j:"j", k:"kh", l:"l", m:"m",
  n:"n", p:"p", q:"kh", r:"r", s:"s", t:"t", v:"w", w:"w", x:"kh", y:"y", z:"s"
};
const EN_CONS_SINGLE_FIN = {   // ตัวสะกด (ใช้โทเคนที่ FINAL_MAP รับได้)
  b:"p", c:"k", d:"t", f:"p", g:"k", k:"k", l:"n", m:"m", n:"n",
  p:"p", r:"n", s:"t", t:"t", v:"p", x:"k", z:"t"
};

function englishRuleParse(word){
  word = word.toLowerCase();
  if(!/^[a-z]+$/.test(word)) return null;
  // แบ่งพยางค์อย่างหยาบ: หาแกนสระ (กลุ่มสระติดกัน) แล้วรวมพยัญชนะรอบๆ เข้าด้วย
  const clusters = [];
  let i = 0;
  const isVowel = c => "aeiouy".includes(c);
  while(i < word.length){
    let start = i;
    while(i < word.length && !isVowel(word[i])) i++;         // onset consonants
    const onset = word.slice(start, i);
    let vstart = i;
    while(i < word.length && isVowel(word[i])) i++;           // vowel nucleus
    let vowel = word.slice(vstart, i);
    if(!vowel && i < word.length){ vowel = word[i]; i++; }    // กันพยางค์ไม่มีสระ (หายาก)
    // ตัวสะกด: ถ้าเหลือพยัญชนะและตัวถัดไปเป็นสระอีก ให้พยัญชนะตัวสุดท้ายไปอยู่กับพยางค์ถัดไป (maximal onset)
    let cstart = i;
    while(i < word.length && !isVowel(word[i])) i++;
    let coda = word.slice(cstart, i);
    if(coda.length > 1 && i < word.length){ coda = coda.slice(0, -1); i -= 1; }
    else if(coda.length > 1 && i >= word.length){ /* คำจบด้วยพยัญชนะหลายตัว: ตัดเหลือตัวสุดท้ายเป็นหลัก */
      coda = coda.slice(-1);
    }
    clusters.push({onset, vowel, coda});
  }
  if(!clusters.length) return null;

  const toks = [];
  for(const {onset, vowel, coda} of clusters){
    // --- พยัญชนะต้น ---
    let ini = "";
    if(onset){
      let matched = false;
      for(const [d, t] of EN_CONS_DIGRAPH) if(onset.endsWith(d)){ ini = t; matched = true; break; }
      if(!matched && EN_CONS_CLUSTER_INI[onset]) { ini = EN_CONS_CLUSTER_INI[onset]; matched = true; }
      if(!matched) ini = EN_CONS_SINGLE_INI[onset[onset.length-1]] || "";
    }
    // --- สระ ---
    let vow = "a";
    let vowMatched = false;
    for(const [d, t] of EN_VOWEL_DIGRAPH){
      const key = d.replace("$","").replace("_","");
      if(vowel === key || (vowel + coda.slice(0,1)) === d.replace("$","")){ vow = t.split(",")[0]; vowMatched = true; break; }
    }
    if(!vowMatched) vow = EN_VOWEL_SINGLE[vowel[0]] || "a";
    // --- ตัวสะกด ---
    let fin = "";
    if(coda){
      let matched = false;
      for(const [d, t] of EN_CONS_DIGRAPH) if(coda === d){ fin = t === "" ? "" : (t==="ch"?"t":t); matched = true; break; }
      if(!matched) fin = EN_CONS_SINGLE_FIN[coda[coda.length-1]] || "";
    }
    if(!ini && !vow) continue;
    toks.push(`${ini}-${vow}-${fin}-M-f`);   // เสียงวรรณยุกต์: ใช้สามัญ(M) ทั้งหมด (ประมาณอย่างง่าย)
  }
  return toks.length ? toks.join("|") : null;
}

/* ============================================================
   ENGLISH -> ไทย โดยประมาณ (heuristic G2P) — ใช้เมื่อคำอังกฤษไม่มีในดิกชันนารี
   การสะกดอังกฤษไม่สม่ำเสมอ (ไม่เหมือนไทยที่มีกฎแน่นอน) นี่คือการประมาณที่ดีที่สุดเท่าที่ทำได้
   จากรูปแบบตัวสะกด ไม่ใช่คำตอบที่ถูกต้อง 100% เสมอไป — ใกล้เคียงกว่าการสะกดทีละตัวอักษรมาก
   ============================================================ */
// พยัญชนะต้น: ลองกลุ่ม 2 ตัวอักษรก่อน (digraph) แล้วค่อยตัวเดียว
const EN_ONSET_DIGRAPH = {
  th:"th", ch:"ch", sh:"s", ph:"f", wh:"w", qu:"khw", ck:"kh",
  gh:"g", kn:"n", wr:"r", gn:"n"
};
// กลุ่มพยัญชนะควบที่มีโทเคนตรงอยู่แล้วในระบบ
const EN_ONSET_CLUSTER = {
  tr:"tr", pr:"pr", pl:"pl", dr:"dtr", kr:"khr", kl:"khl", kw:"khw",
  phr:"phr", phl:"phl", thr:"thr", str:"s", spr:"s", scr:"s", spl:"s",
  bl:"b", br:"b", cl:"kh", cr:"kh", fl:"f", fr:"f", gl:"g", gr:"g",
  sl:"s", sm:"s", sn:"s", sp:"s", sk:"s", sw:"s", sc:"s", sq:"s", tw:"th"
};
const EN_ONSET_SINGLE = {
  b:"b", c:"kh", d:"d", f:"f", g:"g", h:"h", j:"j", k:"kh", l:"l",
  m:"m", n:"n", p:"ph", r:"r", s:"s", t:"th", v:"w", w:"w", y:"y", z:"s"
};
const EN_VOWELS = new Set(["a","e","i","o","u","y"]);
// สระ 2-3 ตัวอักษร (digraph/trigraph) — ลองยาวสุดก่อน
const EN_VOWEL_MULTI = [
  ["igh","ai"], ["augh","aw"], ["ough","o"],
  ["ee","ii"], ["ea","ii"], ["oo","u"], ["oa","oh"], ["ow","ao"],
  ["ou","ao"], ["oi","aawy"], ["oy","aawy"], ["ai","e"], ["ay","e"],
  ["au","aw"], ["aw","aw"], ["ie","ai"], ["ue","uu"], ["ui","uu"],
  ["ar","aa"], ["or","aaw"], ["er","er"], ["ir","er"], ["ur","er"]
];
const EN_VOWEL_SHORT = { a:"a", e:"e", i:"i", o:"aw", u:"u", y:"i" };
const EN_VOWEL_LONG   = { a:"e", e:"ii", i:"ai", o:"oh", u:"uu", y:"ai" };
const EN_CODA = {
  k:"k", ck:"k", c:"k", g:"k", d:"t", t:"t", p:"p", b:"p",
  f:"f", v:"f", s:"s", z:"s", x:"k", ch:"ch", sh:"t", th:"t",
  l:"l", m:"m", n:"n", ng:"ng", r:""
};

function enChunkOnset(s, i){
  for(const len of [3, 2]){
    const d = s.slice(i, i+len);
    if(EN_ONSET_CLUSTER[d]) return {tok:EN_ONSET_CLUSTER[d], len};
    if(EN_ONSET_DIGRAPH[d]) return {tok:EN_ONSET_DIGRAPH[d], len};
  }
  const c = s[i];
  if(EN_ONSET_SINGLE[c]) return {tok:EN_ONSET_SINGLE[c], len:1};
  return {tok:null, len:0};
}
function enChunkCoda(s, i){
  for(const len of [3, 2]){
    const d = s.slice(i, i+len);
    if(EN_CODA[d] !== undefined) return {tok:EN_CODA[d], len};
  }
  const c = s[i];
  if(EN_CODA[c] !== undefined) return {tok:EN_CODA[c], len:1};
  return {tok:null, len:0};
}

// แบ่งคำอังกฤษเป็นพยางค์แบบประมาณ: หาตำแหน่งสระแต่ละกลุ่ม แล้วแบ่งพยัญชนะระหว่างกลาง
function enSyllabify(word){
  const isVow = i => i < word.length && EN_VOWELS.has(word[i]);
  const nuclei = [];
  let i = 0;
  while(i < word.length){
    if(isVow(i)){
      let j = i;
      while(isVow(j+1) && !(word[j]==="e" && j===word.length-1)) j++;
      nuclei.push([i, j]);
      i = j + 1;
    }else i++;
  }
  if(!nuclei.length) return null;
  const bounds = [0];
  for(let k = 0; k < nuclei.length - 1; k++){
    const gapStart = nuclei[k][1] + 1, gapEnd = nuclei[k+1][0];
    const gapLen = gapEnd - gapStart;
    // แบ่งพยัญชนะกลาง: ถ้ามี 2 ตัว ตัวแรกอยู่พยางค์ก่อน ตัวหลังอยู่พยางค์ถัดไป (แบบง่าย)
    bounds.push(gapLen <= 1 ? gapStart : gapStart + Math.ceil(gapLen / 2));
  }
  bounds.push(word.length);
  const syls = [];
  for(let k = 0; k < bounds.length - 1; k++) syls.push(word.slice(bounds[k], bounds[k+1]));
  return syls;
}

function enSyllableToToken(syl, isLast){
  let i = 0;
  const onset = enChunkOnset(syl, 0);
  if(onset.tok) i = onset.len;
  // silent-e ท้ายพยางค์สุดท้าย: ตัดทิ้งแต่จำไว้ว่าทำให้สระยาว
  let body = syl.slice(i);
  let magicE = false;
  if(isLast && body.length > 2 && body.endsWith("e") && !EN_VOWELS.has(body[body.length-2])){
    body = body.slice(0, -1); magicE = true;
  }
  if(!body.length) return null;
  // ถ้ายังไม่เจอสระทันที (มีพยัญชนะเหลือจากกลุ่มที่ไม่รู้จัก) ให้ข้ามไปหาเสียงสระถัดไป
  // แทนที่จะยอมแพ้คืนค่า null (ประมาณคร่าวๆ ดีกว่าไม่มีเสียงเลย)
  let skip = 0;
  while(skip < body.length && !EN_VOWELS.has(body[skip]) &&
        !EN_VOWEL_MULTI.some(([pat]) => body.startsWith(pat, skip))) skip++;
  body = body.slice(skip);
  if(!body.length) return null;
  // หาสระ (ลองหลายตัวอักษรก่อน)
  let vow = null, vlen = 0;
  for(const [pat, tok] of EN_VOWEL_MULTI){
    if(body.startsWith(pat)){ vow = tok; vlen = pat.length; break; }
  }
  if(!vow && EN_VOWELS.has(body[0])){
    vow = magicE ? EN_VOWEL_LONG[body[0]] : EN_VOWEL_SHORT[body[0]];
    vlen = 1;
  }
  if(!vow) return null;
  const rest = body.slice(vlen);
  const coda = rest.length ? enChunkCoda(rest, 0) : {tok:"", len:0};
  return { ini: onset.tok || "", vow, fin: coda.tok || "" };
}

function ruleParseEnglish(word){
  word = word.toLowerCase().replace(/[^a-z]/g, "");
  if(!word) return null;
  const syls = enSyllabify(word);
  if(!syls || !syls.length) return null;
  const toks = [];
  for(let k = 0; k < syls.length; k++){
    const t = enSyllableToToken(syls[k], k === syls.length - 1);
    if(!t) continue;
    // เสียงเน้น: คำพยางค์เดียวและพยางค์สุดท้ายของคำหลายพยางค์ = ตรี (แบบคำทับศัพท์ทั่วไป), อื่นๆ = สามัญ
    const tone = (k === syls.length - 1) ? "H" : "M";
    toks.push(`${t.ini}-${t.vow}-${t.fin}-${tone}-f`);
  }
  return toks.length ? toks.join("|") : null;
}

function ruleParse(str){

  // อ่านพยางค์เดี่ยวตามหลักการสะกดคำ คืน "ini-vow-fin-TONE-f" หรือ null
  // ฤ/ฦ (อักษรเก่าจากสันสกฤต-บาลี = ร/ล ผสมสระ) — อ่านได้หลายแบบตามคำ (รึ/ริ/รุ ไม่มีกฎตายตัว)
  // ใช้ค่าเริ่มต้นที่พบบ่อยที่สุด (รึ/ลึ สั้น, รือ/ลือ ยาว) เป็นทางเลือกสำรองเมื่อคำไม่มีในดิกชันนารี
  // คำยกเว้นจริง (เช่น ฤทธิ์=rit, กษัตริย์) ควรพึ่งพจนานุกรมแทน ไม่ใช่กฎนี้
  if(str[0] === "ฤ" || str[0] === "ฦ"){
    const cons = str[0] === "ฤ" ? "r" : "l";
    if(str[1] === "ๅ") return `${cons}-euu--${thaiTone("L",0,false,false)}-f`;
    return `${cons}-eu--${thaiTone("L",0,false,true)}-f`;
  }
  // ห นำ (หมา หนู เหลือ) / อ นำ (อย่า อยู่): อ่านส่วนหลังแล้วคิดเสียงตามอักษรนำ
  if(str.length > 1 && ((str[0] === "ห" && "งญนมยรลว".includes(str[1])) ||
                        (str[0] === "อ" && str[1] === "ย"))){
    const leadCls = str[0] === "ห" ? "H" : "M";
    const sub = ruleParse(str.slice(1));
    if(!sub) return null;
    const p = sub.split("-");
    let mark = 0;
    for(const ch of str) if(ch in TONE_MARKS) mark = TONE_MARKS[ch];
    const short_ = SHORT_RULE.has(p[1]);
    const dead = ["k","t","p"].includes(p[2]) ||
                 (p[2] === "" && short_ && !["am","ai","ao"].includes(p[1]));
    p[3] = thaiTone(leadCls, mark, dead, short_);
    return p.join("-");
  }
  let m;
  if((m = str.match(/^([ก-ฮ])([\u0e48-\u0e4b]?)รร([ก-ฮ]?)$/))){
    const [, c1, tm, fc] = m;
    const b = TH_CONS[c1]; if(!b) return null;
    if(fc && !(fc in TH_FIN)) return null;
    const fin = fc ? TH_FIN[fc] : "n";
    const dead = ["k","t","p"].includes(fin);
    return `${b.tok}-a-${fin}-${thaiTone(b.cls, tm ? TONE_MARKS[tm] : 0, dead, true)}-f`;
  }
  const C = "([ก-ฮ])([รลว]?)";           // พยัญชนะต้น + ควบ
  const T = "([\u0e48-\u0e4b]?)";       // วรรณยุกต์
  const F = "([ก-ฮ]?)";                   // ตัวสะกด
  const pats = [
    [new RegExp(`^เ${C}${T}ียว$`), "iaao",""], [new RegExp(`^เ${C}${T}ีย(${F})$`), "iia","@"],
    [new RegExp(`^เ${C}${T}ือ(${F})$`), "euua","@"], [new RegExp(`^เ${C}${T}ย$`), "eeuy",""], [new RegExp(`^เ${C}${T}อ$`), "eer",""],
    [new RegExp(`^เ${C}ิ${T}(${F})$`), "er","@"], [new RegExp(`^เ${C}็(${F})$`), "e","@"],
    [new RegExp(`^เ${C}${T}าะ$`), "aw",""], [new RegExp(`^เ${C}${T}า$`), "ao",""],
    [new RegExp(`^เ${C}${T}ะ$`), "e",""], [new RegExp(`^เ${C}${T}ว$`), "eew",""],  // เอว ยาว (เลว) — เอ็ว สั้นจับที่ เC็F อยู่แล้ว
    [new RegExp(`^เ${C}${T}(${F})$`), "aeh","@"],   // เอ ยาว (แยกจาก แอ แล้ว)
    [new RegExp(`^แ${C}็(${F})$`), "ae","@"], [new RegExp(`^แ${C}${T}ะ$`), "ae",""],
    [new RegExp(`^แ${C}${T}ว$`), "aaeo",""], [new RegExp(`^แ${C}${T}(${F})$`), "aae","@"],
    [new RegExp(`^โ${C}${T}ะ$`), "oo",""], [new RegExp(`^โ${C}${T}(${F})$`), "o","@"],
    [new RegExp(`^ไ${C}${T}$`), "ai",""], [new RegExp(`^ใ${C}${T}$`), "ai",""],
    [new RegExp(`^${C}${T}ำ$`), "am",""],
    [new RegExp(`^${C}ั${T}ว$`), "ua",""], [new RegExp(`^${C}${T}ว(${F})$`), "ua","@"],
    [new RegExp(`^${C}ั${T}(${F})$`), "a","@"],
    [new RegExp(`^${C}${T}ะ$`), "a",""],
    [new RegExp(`^${C}${T}า(${F})$`), "aa","@"],
    [new RegExp(`^${C}ิ${T}(${F})$`), "i","@"], [new RegExp(`^${C}ี${T}(${F})$`), "ii","@"],
    [new RegExp(`^${C}ึ${T}(${F})$`), "eu","@"], [new RegExp(`^${C}ื${T}อ$`), "euu",""],
    [new RegExp(`^${C}ื${T}(${F})$`), "euu","@"],
    [new RegExp(`^${C}ุ${T}(${F})$`), "u","@"], [new RegExp(`^${C}ู${T}(${F})$`), "uu","@"],
    [new RegExp(`^${C}${T}อ(${F})$`), "aaw","@"],
    [new RegExp(`^${C}${T}(${F})$`), "oo","@"],  // ก+สะกดตรง (กก นก) = โ-ะ ลดรูป
  ];
  for(const [re, vow, fmode] of pats){
    if(!(m = str.match(re))) continue;
    let [, c1, c2, ...rest] = m;
    let mark = 0, finCh = "";
    for(const g of rest){
      if(g in TONE_MARKS) mark = TONE_MARKS[g];
      else if(g && fmode === "@") finCh = g;
    }
    const base = TH_CONS[c1]; if(!base) return null;
    if(finCh && !(finCh in TH_FIN)) return null;
    if(vow === "oo" && fmode === "@" && !finCh) return null;  // โ-ะ ลดรูปต้องมีสะกด
    let ini = base.tok, cls = base.cls;
    if(c2){ ini = ini + TH_CLUSTER2[c2]; }
    const fin = finCh ? TH_FIN[finCh] : "";
    const short_ = SHORT_RULE.has(vow);
    const dead = ["k","t","p"].includes(fin) || (fin === "" && short_ && !["am","ai","ao"].includes(vow));
    const tone = thaiTone(cls, mark, dead, short_);
    return `${ini}-${vow}-${fin}-${tone}-f`;
  }
  return null;
}

/* ============================================================
   DICTIONARY + SEGMENTATION  (longest match, bounded)
   ============================================================ */
// ---- จีน/อังกฤษ: กันไม่ให้ถูกอ่านข้าม ----
// อักษรจีนตัวเต็มที่ไม่มีในดิก -> ตัวย่อที่มีคำอ่าน (คู่ละ 2 ตัวอักษร: เต็ม,ย่อ)
const HAN_T2S = (() => { const s = "內内勻匀弔吊戶户冊册朮术氾泛丟丢亙亘兇凶汙污汎泛佇伫佔占佈布兌兑別别刪删呂吕囪囱壯壮夾夹妝妆決决沖冲沒没災灾禿秃見见貝贝車车並并亞亚來来併并侖仑兒儿兩两協协卹恤姍姗屆届岡冈彿佛拋抛昇升東东歿殁況况爭争狀状秈籼糾纠羋芈臥卧軋轧長长門门俠侠侶侣係系侷局兗兖冑胄剎刹則则勁劲卻却奐奂姦奸屍尸帥帅彥彦後后柵栅枴拐洶汹洩泄為为盃杯紂纣紅红紀纪紉纫紇纥約约紆纡苧苎計计訂订訃讣貞贞負负軍军軌轨閂闩韋韦頁页風风飛飞倖幸倆俩們们倀伥個个倫伦倉仓凍冻剛刚剝剥員员娛娱孫孙宮宫峽峡島岛峴岘師师庫库徑径恥耻悅悦挾挟時时晉晋書书氣气涇泾浹浃烏乌狹狭狽狈畝亩皰疱祕秘紡纺紗纱紋纹純纯紐纽級级紜纭納纳紙纸紛纷脅胁脈脉芻刍荊荆茲兹記记訐讦討讨訌讧訕讪訊讯託托訓训訖讫豈岂財财貢贡軒轩軔轫迴回釘钉針针釗钊釙钋閃闪陣阵陝陕陘陉陞升隻只飢饥馬马鬥斗偽伪偉伟偵侦側侧務务動动區区參参啞哑問问唸念國国堅坚堊垩執执夠够婁娄婦妇專专將将屜屉崑昆崗岗帶带帳帐張张強强彫雕從从徠徕悽凄悵怅捲卷掃扫掛挂捫扪掄抡掙挣採采捨舍敗败啟启敘叙斬斩晝昼桿杆棄弃梔栀條条梟枭殺杀氫氢涼凉淺浅淵渊淒凄淚泪淪沦淨净牽牵現现產产畢毕異异眾众硃朱絆绊絃弦統统紮扎紹绍紼绋絀绌細细紳绅組组終终紲绁紱绂缽钵習习脣唇脫脱莢荚莖茎莊庄莧苋處处術术袞衮覓觅規规訪访訝讶訣诀訥讷許许設设訟讼訛讹販贩責责貨货貪贪貧贫軛轭軟软這这連连釵钗釦扣釣钓釧钏釩钒閉闭陳陈陸陆陰阴頂顶頃顷魚鱼鳥鸟鹵卤麥麦備备傑杰傖伧傘伞凱凯剴剀創创勞劳勝胜勛勋喪丧單单喲哟喚唤喬乔喫吃圍围堯尧場场報报堝埚壺壶媧娲尋寻嵐岚幀帧幃帏幾几廁厕廂厢廄厩復复惡恶悶闷愜惬惻恻惱恼揀拣揮挥換换揚扬棗枣棟栋棧栈棲栖欽钦殘残殼壳氬氩湧涌湊凑減减渦涡湯汤測测渾浑渙涣無无猶犹甦苏畫画痙痉發发盜盗睏困硯砚稈秆稅税筆笔筍笋絞绞結结絨绒絕绝絲丝絡络給给絢绚絰绖絳绛肅肃腎肾脹胀菸烟華华菴庵萊莱萇苌虛虚視视註注詠咏評评詞词証证詁诂詔诏詛诅詐诈詆诋訴诉診诊訶诃貯贮貼贴貳贰貽贻賁贲費费賀贺貴贵買买貶贬貿贸貸贷軻轲軸轴軼轶週周進进郵邮鄉乡鈔钞鈕钮鈣钙鈉钠鈞钧鈍钝鈐钤閔闵閏闰開开閑闲間间閒闲隊队階阶陽阳雲云韌韧項项順顺須须飪饪飯饭飩饨飲饮飭饬馮冯馭驭黃黄亂乱傭佣債债傳传僅仅傾倾傷伤傯偬剷铲勢势匯汇嗎吗嗇啬嗚呜嗆呛園园圓圆塗涂塚冢塊块塢坞塒埘塋茔媽妈媼媪幹干廈厦弒弑彙汇愛爱慄栗慍愠愾忾愴怆愷恺損损搶抢搖摇搗捣暉晖暈晕暘旸會会業业極极楊杨楨桢楓枫歲岁毀毁溝沟滅灭溼湿溫温準准滄沧煙烟煩烦煉炼煬炀煥焕爺爷獅狮琿珲當当盞盏睞睐睜睁祿禄萬万稜棱稟禀節节筧笕經经絹绢綑捆綁绑綏绥絛绦義义羨羡聖圣腸肠腳脚腦脑葷荤葦苇葉叶虜虏號号蛻蜕蜆蚬補补裝装裡里裊袅詫诧該该詳详試试詩诗詰诘誇夸詼诙詣诣誠诚話话誅诛詭诡詢询詮诠詬诟賊贼資资賈贾賄贿貲赀賃赁賂赂賅赅跡迹較较載载軾轼輊轾農农運运遊游達达違违過过鄒邹鈷钴鉗钳鈸钹鉀钾鈾铀鉛铅鉤钩鉑铂鈴铃鉉铉鉍铋鉅巨鈹铍鈿钿鉚铆閘闸隕陨雋隽電电預预頑顽頓顿頊顼頒颁頌颂飼饲飴饴飽饱飾饰馳驰馱驮馴驯鳩鸠僥侥僕仆僑侨僱雇劃划匱匮厭厌嘗尝嘔呕嘆叹嘍喽嘖啧團团圖图塵尘墊垫塹堑壽寿夢梦奪夺奩奁嫗妪寧宁實实寢寝對对屢屡嶄崭嶇岖幣币幗帼彆别徹彻態态慣惯慟恸慚惭慘惨摟搂摺折摑掴摻掺暢畅榮荣槓杠構构槍枪榦干氳氲滾滚漬渍漢汉滿满滯滞漸渐漲涨漣涟滬沪漁渔滲渗滌涤滷卤熒荧爾尔獄狱瑤瑶瑣琐瘧疟瘍疡瘋疯瘓痪盡尽監监碩硕禎祯禍祸種种稱称窪洼窩窝箋笺箏筝箇个綻绽綰绾綜综綽绰綾绫綠绿緊紧綴缀網网綱纲綺绮綢绸綿绵綵彩綸纶維维緒绪緇缁綬绶罰罚聞闻臺台與与蓆席蒞莅蓋盖蓀荪蒐搜蒼苍蝕蚀製制誦诵誌志語语誣诬認认誡诫誤误說说誥诰誨诲誘诱誑诳誚诮賓宾賑赈賒赊趙赵趕赶輔辅輒辄輕轻輓挽遠远遜逊遙遥遞递鉸铰銀银銅铜銘铭銖铢鉻铬銓铨銜衔銨铵銑铣閡阂閨闺閩闽閣阁閥阀閤合際际頗颇領领颯飒颱台餃饺餅饼餌饵餉饷駁驳鳴鸣鳶鸢鳳凤麼么齊齐億亿儀仪價价儂侬儈侩儉俭凜凛劇剧劉刘劍剑劊刽厲厉嘮唠嘩哗噓嘘噴喷嘯啸嘰叽墳坟墜坠墮堕嫻娴嬋婵嫵妩嬌娇嬈娆寬宽審审寫写層层幟帜廢废廚厨廟庙廣广廠厂彈弹慶庆慮虑憂忧慼戚慫怂慾欲憐怜憫悯憚惮憤愤憮怃摯挚撲扑撈捞撐撑撥拨撓挠撫抚撳揿敵敌數数暫暂樣样槨椁樁桩樞枢標标樓楼槳桨樂乐樅枞樑梁歐欧歎叹殤殇毆殴漿浆潑泼潔洁澆浇潛潜潰溃潤润澗涧潯浔熱热獎奖瑩莹瘡疮皚皑皺皱盤盘確确碼码窯窑窮穷範范締缔練练緯纬緻致緘缄緬缅緝缉編编緣缘線线緞缎緩缓緙缂緲缈罵骂罷罢膠胶膚肤蓮莲蔭荫蔣蒋蔔卜蔥葱蝦虾蝸蜗蝨虱衛卫衝冲複复誼谊諒谅談谈諄谆誕诞請请諸诸課课諉诿諂谄調调論论諍诤誹诽諛谀豎竖豬猪賠赔賞赏賦赋賤贱賭赌賢贤賣卖賜赐質质賡赓踐践輝辉輛辆輟辍輩辈輦辇輪轮輜辎輞辋輥辊適适遷迁鄰邻鄭郑鄧邓醃腌鋅锌銷销鋪铺銬铐鋤锄鋁铝銳锐銼锉鋒锋鋇钡鋰锂閭闾閱阅鞏巩頡颉頜颌颳刮養养餓饿餒馁餘余駝驼駐驻駟驷駛驶駕驾駒驹駙驸髮发鬧闹魷鱿魯鲁鴉鸦麩麸齒齿儘尽儔俦儐傧儕侪冪幂劑剂勳勋噹当噸吨噥哝噯嗳墾垦壇坛奮奋學学導导憲宪憑凭憊惫懍懔憶忆戰战擁拥擋挡撻挞據据擄掳擇择撿捡擔担撾挝曆历曉晓曄晔曇昙樸朴樺桦橫横樹树橢椭橋桥機机橈桡歷历澱淀濃浓澤泽濁浊澦滪澠渑熾炽燉炖燒烧燈灯燙烫燜焖獨独璣玑甌瓯瘺瘘盧卢瞞瞒磚砖磧碛禦御積积穎颖穌稣窺窥簑蓑築筑篤笃篩筛縊缢縑缣縈萦縛缚縣县縞缟縝缜縉缙縐绉膩腻興兴艙舱蕩荡蕭萧蕪芜螞蚂螢萤褲裤親亲覦觎諦谛諺谚諫谏諱讳謀谋諜谍諧谐諮咨諾诺謁谒謂谓諷讽諭谕諳谙諶谌諼谖貓猫賴赖踴踊輻辐輯辑輸输輳辏辦办選选遲迟遼辽遺遗鄴邺錠锭錶表鋸锯錳锰錯错錢钱鋼钢錫锡錄录錚铮錐锥錦锦錕锟錮锢錙锱閻阎隨随險险霑沾靜静頰颊頸颈頻频頷颔頭头頹颓頤颐館馆餞饯餡馅餚肴駭骇駢骈駱骆鬨哄鮑鲍鴕鸵鴦鸯鴨鸭鴒鸰龍龙龜龟償偿儲储勵励嚀咛嚐尝嚇吓壓压壎埙嬰婴嬪嫔嬤嬷屨屦嶼屿嶺岭嶽岳嶸嵘幫帮彌弥應应懇恳戲戏擊击擠挤擰拧擬拟擱搁斂敛斃毙曖暧檔档檢检檜桧櫛栉檣樯殮殓氈毡濘泞濱滨濟济濤涛濫滥澀涩濕湿濰潍營营燦灿燭烛燬毁燴烩牆墙獰狞獲获環环癆痨療疗盪荡矯矫磯矶禪禅簍篓糞粪糝糁縮缩績绩繆缪縷缕縲缧繃绷縫缝總总縱纵繅缫縴纤縹缥縵缦聲声聰聪聯联聳耸膿脓膽胆臉脸膾脍臨临舉举艱艰薑姜薊蓟虧亏螻蝼蟈蝈褻亵褸褛謎谜謗谤謙谦講讲謊谎謠谣謝谢謄誊謐谧賺赚賽赛購购賻赙趨趋轄辖轂毂轅辕輿舆還还邁迈醣糖醜丑鍍镀鎂镁錨锚鍵键鍊炼鍥锲鍋锅錘锤鍾钟鍬锹鍛锻鍚钖鍔锷闊阔闋阕闌阑闈闱闆板隱隐隸隶雖虽韓韩顆颗颶飓餵喂騁骋駿骏鮮鲜鮫鲛鮪鲔鮭鲑鴻鸿鴿鸽點点齋斋叢丛嚮向壙圹壘垒嬸婶懣懑擴扩擲掷擾扰攆撵擺摆擻擞擷撷斷断檳槟櫃柜檻槛檯台歟欤歸归殯殡瀉泻瀋沈濾滤瀆渎濺溅瀏浏燻熏燼烬燾焘獷犷獵猎璿璇甕瓮癘疠癒愈瞼睑礎础禮礼穡穑穢秽竄窜竅窍簫箫簞箪簣篑簡简糧粮織织繕缮繞绕繚缭繡绣繒缯罈坛翹翘職职聶聂臍脐臏膑舊旧薩萨藍蓝薺荠薦荐蟯蛲蟬蝉蟲虫觴觞謨谟謹谨謬谬謫谪豐丰贅赘蹤踪蹟迹蹕跸軀躯轉转轍辙邇迩醫医醬酱釐厘鎊镑鎖锁鎢钨鎳镍鎮镇鎬镐鎰镒鎘镉鎚锤闔阖闖闯闐阗闕阙離离雜杂雙双雛雏雞鸡鞦秋額额顏颜題题顎颚餾馏餿馊騎骑鬆松魎魉鯊鲨鯉鲤鯽鲫鯀鲧鵑鹃鵝鹅鵠鹄鼕冬嚥咽壞坏壟垄寵宠龐庞廬庐懲惩懷怀懶懒攏拢曠旷櫥橱櫝椟櫚榈櫓橹瀟潇瀨濑瀝沥瀕濒瀘泸爍烁牘牍犢犊獸兽獺獭璽玺瓊琼疇畴癟瘪癡痴矇蒙礙碍禱祷穫获穩稳簾帘簽签繫系繭茧繹绎繩绳繪绘羅罗繳缴羶膻臘腊藝艺藪薮藥药蟻蚁蠅蝇蠍蝎襠裆襖袄譁哗譜谱識识證证譚谭譎谲譏讥譙谯贈赠贊赞蹺跷轔辚轎轿辭辞邊边醱酦鏡镜鏑镝鏟铲鏃镞鏈链鏜镗鏝镘鏢镖鏘锵鏤镂鏗铿鏨錾關关隴陇難难霧雾韜韬韻韵類类願愿顛颠颼飕饅馒饉馑騖骛騙骗鬍胡鯨鲸鯧鲳鯖鲭鯛鲷鶉鹑鵡鹉鵲鹊鵬鹏麗丽麴曲勸劝嚨咙嚶嘤嚴严孃娘寶宝懸悬懺忏攔拦攙搀朧胧櫬榇瀾澜瀰弥爐炉獻献瓏珑癢痒癥症礦矿礪砺礬矾礫砾竇窦競竞籌筹籃篮糰团繼继罌罂臚胪艦舰藹蔼藺蔺蘆芦蘇苏蘊蕴蠔蚝覺觉觸触議议譯译譟噪譫谵贏赢贍赡躉趸釋释鐘钟鐃铙鏽锈闡阐飄飘饒饶饑饥騫骞騰腾騷骚鰓鳃鰍鳅鹹咸麵面黨党齡龄儷俪囀啭囂嚣屬属懼惧懾慑攝摄攜携斕斓櫻樱欄栏殲歼爛烂犧牺癩癞纏缠續续蘭兰蘚藓蠣蛎蠟蜡襪袜襬摆覽览譴谴護护譽誉贓赃躍跃躋跻轟轰辯辩鐮镰鐳镭鐵铁鐺铛鐸铎鐲镯鐫镌闢辟響响顧顾顥颢饗飨驅驱驃骠驀蓦騾骡髏髅鰭鳍鰥鳏鶯莺鶴鹤鷂鹞齜龇齦龈齧啮儼俨儻傥囈呓孿孪巔巅巒峦彎弯攤摊權权歡欢灑洒灘滩玀猡疊叠癮瘾癬癣籠笼籟籁聾聋聽听臟脏襲袭襯衬讀读贖赎贗赝躓踬轡辔酈郦鑄铸鑑鉴鑒鉴霽霁韁缰顫颤驕骄驍骁髒脏鬚须鱉鳖鰱鲢鰾鳔鷗鸥鼴鼹齬龉齪龊龔龚囌苏巖岩戀恋攣挛攪搅曬晒瓚瓒竊窃籤签纓缨纖纤纔才臢臜蘿萝蠱蛊變变邐逦邏逻鑣镳鑠铄靨靥饜餍驚惊驛驿驗验體体鱔鳝鱗鳞鱖鳜黴霉囑嘱壩坝攬揽癱瘫癲癫羈羁蠶蚕讓让讒谗讖谶艷艳贛赣釀酿靂雳靈灵靄霭顰颦驟骤鬢鬓魘魇鱟鲎鷹鹰鷺鹭鹼碱鹽盐齲龋廳厅欖榄灣湾籬篱籮箩蠻蛮觀观躡蹑釁衅鑲镶鑰钥顱颅饞馋髖髋黌黉灤滦矚瞩讚赞鑷镊韉鞯驢驴驥骥纜缆讜谠躪躏釅酽鑽钻鑾銮鑼锣鱷鳄鱸鲈黷黩豔艳鑿凿驪骊鬱郁鸛鹳鸞鸾籲吁", m = {}; for(let i = 0; i < s.length; i += 2) m[s[i]] = s[i + 1]; return m; })();
const FULL_PUNCT = { "，":",", "。":".", "！":"!", "？":"?", "；":";", "：":",", "、":",", "．":"." };
const HAN = /^[\u3400-\u9fff\uf900-\ufaff]+$/;
// คำอธิบายที่ติดมาในช่องคำอ่านของดิกจีน เช่น "(ไม่)ออกเสียงจมูก" "คำแรก/คำหลัง" — ไม่ใช่คำอ่าน
const HAN_NOTE = /\|?(?:kh-a-m-M-\w\|(?:r-ae-k-F|l-a-ng-R)-\w\|)?(?:m-a-y-F-\w\|)?-aaw-k-L-\w\|s-iia-ng-R-\w\|j-a--M-\w\|m-uu-k-F-\w/g;
function fixHan(m){
  const words = [...m].filter(([w]) => HAN.test(w)), extra = new Map([["辫","b-ii--M-f"],["蛋","dt-a-ng-L-f"]]);
  for(const [w, e] of words){
    let s = e.phon.replace(HAN_NOTE, "").split("|").filter(Boolean);
    if(!s.length) continue;
    if(s.length > w.length) s = s.slice(0, w.length);                 // จีน 1 อักษร = 1 พยางค์
    s[s.length - 1] = s[s.length - 1].replace(/-\w$/, "-f");
    m.set(w, {phon: s.join("|"), freq: e.freq});
    if(w.length > 1 && s.length === w.length) [...w].forEach((c, i) => { if(!m.has(c) && !extra.has(c)) extra.set(c, s[i].replace(/-\w$/, "-f")); });
  }
  for(const [c, phon] of extra) if(!m.has(c)) m.set(c, {phon, freq: 1});            // อักษรที่มีคำอ่านเฉพาะในคำคู่
}
// แทนทีละตัวอักษร (ความยาวข้อความไม่เปลี่ยน)
function prepText(text){
  return text.replace(/[^\u0000-\u007f\u0e00-\u0e7f]/g, c => {
    if(FULL_PUNCT[c]) return FULL_PUNCT[c];
    if(/[\u3400-\u9fff\uf900-\ufaff]/.test(c)) return dict.has(c) ? c : HAN_T2S[c] || c;
    const b = c.normalize("NFKD")[0]; return /[a-zA-Z0-9]/.test(b) ? b : c;   // é -> e, Ａ -> A
  });
}
// ตัวย่ออังกฤษ (GPT, HTML, ATM): อ่านทีละตัวอักษร
function spellLetters(word){
  const p = [...word.toLowerCase()].filter(c => /[a-z]/.test(c)).map(c => dict.get(c)?.phon);
  return p.length && p.every(Boolean) ? p.join("|") : null;
}
function parseDict(text){
  const m = new Map();
  let maxLen = 0;
  for(const line of text.split(/\r?\n/)){
    const f = line.split(":");
    if(f.length < 2) continue;
    const w = f[0].trim();
    // กันเหนียว: ถ้าโทเคนไหนมี ':' ปนมา ให้ถือว่า freq คือช่องท้ายสุดเฉพาะเมื่อเป็นตัวเลข
    let freq = 0, p;
    const last = f[f.length - 1].trim();
    if(f.length >= 3 && /^[\d.]+$/.test(last)){
      freq = parseFloat(last) || 0;
      p = f.slice(1, -1).join(":").trim();
    }else p = f.slice(1).join(":").trim();
    if(!w || !p) continue;
    m.set(w, {phon:p, freq});
    if(w.length > maxLen) maxLen = w.length;
  }
  fixHan(m);
  return {m, maxLen};
}
/* ตัวเลข -> คำอ่านไทย (125 -> หนึ่งร้อยยี่สิบห้า) */
const TH_DIGIT = ["ศูนย์","หนึ่ง","สอง","สาม","สี่","ห้า","หก","เจ็ด","แปด","เก้า"];
const TH_PLACE = ["","สิบ","ร้อย","พัน","หมื่น","แสน"];
function thaiInt(s){                     // s = สตริงตัวเลขล้วน
  s = s.replace(/^0+(?=\d)/, "");
  if(s === "0") return TH_DIGIT[0];
  if(s.length > 6){                      // แบ่งทีละ "ล้าน"
    const hi = s.slice(0, -6), lo = s.slice(-6);
    const loW = /^0+$/.test(lo) ? "" : thaiInt(lo).replace(/^หนึ่ง$/, "เอ็ด");
    return thaiInt(hi) + "ล้าน" + loW;
  }
  let out = "";
  const n = s.length;
  for(let i = 0; i < n; i++){
    const d = +s[i], pos = n - 1 - i;
    if(d === 0) continue;
    if(pos === 1 && d === 1) out += "สิบ";                    // 10-19: สิบ ไม่ใช่ หนึ่งสิบ
    else if(pos === 1 && d === 2) out += "ยี่สิบ";
    else if(pos === 0 && d === 1 && n > 1) out += "เอ็ด";     // 11, 21, 101
    else out += TH_DIGIT[d] + TH_PLACE[pos];
  }
  return out;
}
function thaiNumbers(text){
  text = text.replace(/[๐-๙]/g, c => String(c.charCodeAt(0) - 0x0E50));
  text = text.replace(/%/g, " เปอร์เซ็นต์ ");
  return text.replace(/(-?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?/g, (m, neg, ip, dp) => {
    let w = thaiInt(ip.replace(/,/g, ""));
    if(dp) w += "จุด" + [...dp].map(c => TH_DIGIT[+c]).join("");
    return " " + (neg ? "ลบ" : "") + w + " ";
  });
}
const STRONG_MARK = ".!?…।";
function segment(text){
  text = prepText(text);
  // Viterbi: เลือกการตัดคำที่คะแนนรวมสูงสุด (คำยาว + คำที่ใช้บ่อย ชนะ)
  // แก้บั๊ก: เดิมโบนัสความยาว (3 ต่อตัวอักษร) รวมแล้วเท่ากันเสมอไม่ว่าจะตัดกี่คำ (3*จำนวนตัวอักษรทั้งหมด)
  // ทำให้ผลตัดสินขึ้นกับผลรวม log(ความถี่) ล้วนๆ — คำสั้นความถี่สูงหลายคำ (เช่น มา รถ) เลยชนะคำยาวที่ถูกต้อง
  // (สามารถ ถูกตัดเป็น สา+มา+รถ) เพิ่ม CUT_PENALTY ต่อคำ + ลดน้ำหนักความถี่ ให้ความยาวคำมีผลจริง
  // ความถี่ยังทำหน้าที่ตัดสินเมื่อความยาวใกล้เคียงกัน แต่ไม่มีอิทธิพลพอจะหักล้างคำยาวที่ถูกต้อง
  //
  // แต่ดิกชันนารี 94k คำ มีถึง 69% ที่ความถี่=0 (ไม่มีข้อมูลการใช้จริงเลย) — ถ้าให้คำยาวทุกคำได้
  // เครดิตความยาวเท่ากันหมด คำ "ขยะ" ที่ไม่มีหลักฐานการใช้ (เช่น "กดหัว" freq=0) จะชนะคำสั้นที่ถูกต้อง
  // ตรวจพบจริง 5,526 กรณีในดิก จึงแยกความน่าเชื่อถือ 2 ระดับ:
  //   - มีข้อมูลความถี่ (freq>0) = เชื่อถือได้ ให้เครดิตความยาวเต็มที่ (แก้บั๊กสามารถได้)
  //   - ไม่มีข้อมูลเลย (freq=0)  = ให้เครดิตความยาวน้อยมาก ป้องกันการรวมคำผิดๆ (ทดสอบแล้วป้องกันได้ 100%)
  const CUT_PENALTY = 6, FREQ_WEIGHT = 0.5, LOW_TRUST_WEIGHT = 0.5;
  const scoreEntry = (len, freq) =>
    freq > 0 ? 3 * len - CUT_PENALTY + FREQ_WEIGHT * Math.log(1 + freq) : LOW_TRUST_WEIGHT * len;
  const n = text.length;
  const score = new Float64Array(n + 1).fill(-Infinity); score[0] = 0;
  const back = new Array(n + 1).fill(null);
  const relax = (j, sc, node) => { if(sc > score[j]){ score[j] = sc; back[j] = node; } };
  for(let i = 0; i < n; i++){
    if(score[i] === -Infinity) continue;
    if(/\s/.test(text[i])){ relax(i + 1, score[i], {i, word:null, nl:text[i] === "\n"}); continue; }
    if("ๆ,.;!?…、।".includes(text[i])){ relax(i + 1, score[i], {i, word:text[i], mark:true}); continue; }
    // คำอังกฤษ (ตัวอักษรละติน): จับทั้งคำเป็นก้อนเดียว ไม่ใช้ตัวพิมพ์เล็ก-ใหญ่ตัดสิน แล้วมีสำรอง G2P อัตโนมัติ
    if(/[a-zA-Z]/.test(text[i])){
      let j = i; while(j < n && /[a-zA-Z']/.test(text[j])) j++;
      const raw = text.slice(i, j), lower = raw.toLowerCase();
      const e = dict.get(raw) || dict.get(lower);
      if(e) relax(j, score[i] + scoreEntry(j - i, e.freq), {i, word:raw, entry:e});
      else{
        const acro = raw.length > 1 && raw.length <= 3 && raw === raw.toUpperCase();
        const rp = (acro && spellLetters(raw)) || ruleParseEnglish(lower) || spellLetters(raw);
        if(rp) relax(j, score[i] + 1.5 * (j - i) - CUT_PENALTY, {i, word:raw, entry:{phon:rp, rule:true, isEnglish:true}});
        else relax(j, score[i] - 5 * (j - i), {i, word:raw, unknown:true});
      }
      i = j - 1; continue;
    }
    relax(i + 1, score[i] - 5, {i, word:text[i], unknown:true});  // ตัวอักษรที่ไม่รู้จัก
    const lim = Math.min(n, i + Math.max(maxWordLen, 7));   // อย่างน้อย 7 ตัวอักษร เผื่ออ่านตามหลักภาษา
    for(let j = i + 1; j <= lim; j++){
      const cand = text.slice(i, j);
      const e = dict.get(cand);
      if(e) relax(j, score[i] + scoreEntry(j - i, e.freq), {i, word:cand, entry:e});
      else if(j - i <= 7){
        const rp = ruleParse(cand);   // อ่านตามหลักภาษา (คะแนนต่ำกว่าดิก)
        if(rp) relax(j, score[i] + 1.2 * (j - i) - CUT_PENALTY, {i, word:cand, entry:{phon:rp, rule:true}});
      }
    }
  }
  const out = [];
  for(let j = n; j > 0; ){
    const b = back[j];
    if(!b){ j--; continue; }
    if(b.word === null) out.push({pause: b.nl ? "sentence" : "chunk", space:!b.nl});                      // เว้นวรรค = หยุดหายใจ
    else if(b.mark) out.push(b.word === "ๆ" ? {repeat:true} : {pause: STRONG_MARK.includes(b.word) ? "sentence" : "chunk"});
    else out.push(b.unknown ? {word:b.word, phon:null} : {word:b.word, phon:b.entry.phon, rule:b.entry.rule});
    j = b.i;
  }
  return out.reverse();
}

window.ThaiTTS = window.ThaiTTS || {};
Object.assign(window.ThaiTTS, {
  setDictText(text){
    const r = parseDict(text);
    dict = r.m; maxWordLen = r.maxLen;
    return r.m.size;
  },
  thaiNumbers, thaiInt,
  lastUnknown: [],
  // ตัดคำ -> [คำอ่านของแต่ละคำ (พยางค์คั่นด้วย |)] แทรก "_" = หยุดวลี, "__" = จบประโยค, "~" = หยุดสั้น
  cut(text){
    const sign = { chunk:"_", sentence:"__", minor:"~" }, out = [], unknown = [];
    for(const w of planPhrases(segment(thaiNumbers(text)))){      // planPhrases อยู่ใน crunker2.js
      if(!w.phon) unknown.push(w.word); else out.push(w.phon);
      if(out.length && sign[w.brk]) out.push(sign[w.brk]);
    }
    while(sign && /^[_~]+$/.test(out[out.length - 1] || "")) out.pop();
    this.lastUnknown = unknown;
    return out;
  }
});

var dicthai;
var client = new XMLHttpRequest();
	client.open('GET', 'js/dict3.txt');
	client.onreadystatechange = function() {
	  if (client.readyState !== 4) return;
	  if (client.responseText) {
		dicthai = client.responseText.split('\n');
		ThaiTTS.setDictText(client.responseText);
		if (window.onThaiTTSPartReady) window.onThaiTTSPartReady('dict');
	  } else if (window.onThaiTTSPartError) {
		window.onThaiTTSPartError('dict', 'js/dict3.txt (' + client.status + ')');
	  }
}
client.send();


// คืน array ของคำอ่านทีละคำ (พยางค์คั่นด้วย |) และ "_" แทนจุดหยุด
function thaicut (w) {
	return ThaiTTS.cut(w);
}

// 125 -> หนึ่งร้อยยี่สิบห้า, 21 -> ยี่สิบเอ็ด (เดิมอ่าน 21 เป็น ยี่สิบ หนึ่ง)
function numinWords (num) {
	return thaiInt(String(num).replace(/,/g, ''));
}

// แทนตัวเลขในข้อความด้วยคำอ่าน (รองรับ ทศนิยม, จุลภาค, เลขไทย ๐-๙, %)
function numreplace_rule(text){
	return thaiNumbers(text);
}

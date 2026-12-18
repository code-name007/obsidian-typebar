// night/main.js
var import_obsidian = require("obsidian");
var import_view2 = require("@codemirror/view");
var import_state2 = require("@codemirror/state");

// night/follow.js
var import_state = require("@codemirror/state");
var import_view = require("@codemirror/view");
function isTyping(tr) {
  if (tr.annotation(import_state.Transaction.remote)) return false;
  const typed = tr.isUserEvent("input.type");
  if (!typed && tr.annotation(import_state.Transaction.userEvent) !== "input") return false;
  let match = false;
  tr.changes.iterChanges((_a, _b, _c, _d, text) => {
    if (typed ? text.length > 0 : text.lines > 1 && !/\S/.test(text.toString())) match = true;
  });
  return match;
}
function distance(view, previousBottom) {
  const win = view.dom.ownerDocument.defaultView;
  if (!win) return 0;
  const box = view.scrollDOM.getBoundingClientRect();
  const viewport = win.visualViewport;
  const y = viewport?.offsetTop ?? 0;
  const top = Math.max(y, box.top);
  const height = Math.min(y + (viewport?.height ?? win.innerHeight), box.bottom) - top;
  if (height <= 0) return 0;
  const cursor = view.coordsAtPos(view.state.selection.main.head);
  if (!cursor) return 0;
  const line = (cursor.top + cursor.bottom) / 2 - top;
  if (previousBottom != null && (line + top > previousBottom || cursor.bottom < top + height - 4))
    return 0;
  return line > height * 0.6 ? (line - height * 0.5) / (view.scaleY || 1) : 0;
}
var gestures = ["wheel", "touchstart", "touchmove", "pointerdown"];
function typebarFollow(isEnabled) {
  return import_view.ViewPlugin.fromClass(class {
    constructor(view) {
      this.view = view;
      this.win = view.dom.ownerDocument.defaultView;
      this.viewport = this.win?.visualViewport;
      this.stopResize = () => {
        if (this.timer != null) this.win.clearTimeout(this.timer);
        this.timer = null;
        this.baseline = null;
      };
      this.cancel = () => {
        this.pending = false;
        this.previousBottom = null;
        this.stopResize();
      };
      this.gesture = (e) => {
        this.cancel();
        if (e.type === "wheel" || e.type === "touchmove") {
          this.reviewing = true;
          this.holdCommit = view.compositionStarted || view.composing;
        }
      };
      this.measure = {
        read: () => {
          if (!this.pending || view.compositionStarted || view.composing) return 0;
          this.pending = false;
          const prev = this.previousBottom;
          this.previousBottom = null;
          const sel = view.state.selection;
          return view.hasFocus && sel.ranges.length === 1 && sel.main.empty && isEnabled(view) ? distance(view, prev) : 0;
        },
        write: (delta) => {
          if (!(delta > 0) || !view.hasFocus || !isEnabled(view)) return;
          const scroller = view.scrollDOM;
          const top = scroller.scrollTop + delta;
          try {
            scroller.scrollTo({ top, behavior: "instant" });
          } catch {
            scroller.scrollTop = top;
          }
        }
      };
      this.end = (event) => {
        if (event.data === "") this.cancel();
        if (this.pending) view.requestMeasure(this.measure);
      };
      let vv = this.viewport;
      const snapshot = () => ({ width: vv.width, height: vv.height, bottom: vv.offsetTop + vv.height });
      this.resize = () => {
        const last = this.last;
        this.last = snapshot();
        if (!last || !view.hasFocus || this.reviewing || !isEnabled(view) || view.compositionStarted || view.composing || vv.scale !== 1 || Math.abs(last.width - vv.width) > 2 || vv.height > last.height)
          return this.stopResize();
        if (!this.baseline) this.baseline = last;
        if (this.timer != null) this.win.clearTimeout(this.timer);
        this.timer = this.win.setTimeout(() => {
          const old = this.baseline;
          this.stopResize();
          if (!old || old.height - vv.height < 80 || !view.hasFocus || this.reviewing || this.pending || view.compositionStarted || view.composing || !isEnabled(view)) return;
          this.previousBottom = old.bottom;
          this.pending = true;
          view.requestMeasure(this.measure);
        }, 110);
      };
      this.focus = () => {
        this.reviewing = this.holdCommit = false;
        if (vv) {
          this.last = snapshot();
          vv.addEventListener("resize", this.resize);
        }
      };
      this.blur = () => {
        this.cancel();
        vv?.removeEventListener("resize", this.resize);
      };
      this.syncWindow=()=>{
        const win=view.dom.ownerDocument.defaultView;
        if(win===this.win)return;
        this.blur();
        this.context?.removeEventListener("compositionend",this.end);
        this.context=null;
        this.win=win;
        vv=this.viewport=win?.visualViewport;
        this.last=null;
        if(view.hasFocus)this.focus();
      };
      view.contentDOM.addEventListener("focus", this.focus);
      view.contentDOM.addEventListener("blur", this.blur);
      if (view.hasFocus) this.focus();
      view.contentDOM.addEventListener("compositionend", this.end);
      for (const name of gestures)
        view.scrollDOM.addEventListener(name, this.gesture, { passive: true, capture: true });
    }
    update(update) {
      const view = update.view;
      this.syncWindow();
      if (!view.hasFocus || update.selectionSet && !update.docChanged) return this.cancel();
      if (!update.docChanged) return;
      this.cancel();
      if (!isEnabled(view)) return;
      const edits = update.transactions.filter((tr) => tr.docChanged);
      if (!edits.every(isTyping)) return;
      if (this.holdCommit && edits.every((tr) => tr.isUserEvent("input.type.compose") && !tr.isUserEvent("input.type.compose.start"))) return;
      this.reviewing = this.holdCommit = false;
      this.pending = true;
      if (view.compositionStarted || view.composing) {
        const context = view.contentDOM.editContext;
        if (context !== this.context) {
          this.context?.removeEventListener("compositionend", this.end);
          this.context = context;
          context?.addEventListener("compositionend", this.end);
        }
      } else view.requestMeasure(this.measure);
    }
    destroy() {
      this.blur();
      this.context?.removeEventListener("compositionend", this.end);
      this.view.contentDOM.removeEventListener("compositionend", this.end);
      this.view.contentDOM.removeEventListener("focus", this.focus);
      this.view.contentDOM.removeEventListener("blur", this.blur);
      for (const name of gestures)
        this.view.scrollDOM.removeEventListener(name, this.gesture, true);
    }
  });
}

// night/shared.js
var papers = {
  carbon: ["夜墨", "#191919", "#DCD5C9", "#D2AC7F"],
  fjord: ["深海", "#101925", "#DBE5EE", "#98C7EE"],
  pine: ["松烟", "#152420", "#DEE3D4", "#A5C5A6"],
  walnut: ["胡桃", "#251F1C", "#EFE2CC", "#EFBD82"],
  black: ["纯黑", "#000000", "#DDDCD9", "#BAAEA4"],
  ivory: ["暖白", "#F7F0DF", "#39352D", "#A24830"],
  sage: ["豆青", "#DFE7D9", "#303F34", "#88593B"]
};
var marks = Object.keys(papers);
const zh={print:["汇文明朝","var(--tb-cloud)"],clean:["朱雀仿宋","var(--tb-song)"],wen:["霞鹜文楷","'TB-Wen',var(--tb-cloud)"],light:["思源宋体 Light","'TB-Light',var(--tb-cloud)"],fz:["方正仿宋 · 本机","'方正仿宋简体','FZFangSong-Z02S','方正仿宋_GBK','FZFangSong-Z02',var(--tb-song)"],song:["系统宋体","'Songti SC','STSong','SimSun',serif"]};
Object.assign(zh,{
  kai:["楷体 · 本机","'Kaiti SC','STKaiti','KaiTi_GB2312','楷体_GB2312','TB-Wen',var(--tb-cloud)"],
  noto:["Noto 黑体 · 本机","'Noto Sans CJK SC','Noto Sans SC','PingFang SC','Microsoft YaHei',sans-serif"]
});
// These files ship alongside the plugin. Only the active manuscript face is
// read in full. Small, separate specimens in the stylesheet keep the menus fast.
const printFaces={
  nanxi:["南西油墨宋","TB-Ink-Nanxi","'NanxiYoumosong','南西油墨宋'"],
  zhaohua:["朝华打字机","TB-Ink-Zhaohua","'ZhaohuaTypeWriter','朝华打字机'"],
  xc15:["香萃打字机 · 细","TB-Ink-XC15","'XiangcuiDazijitiW15'"],
  xc35:["香萃打字机 · 中","TB-Ink-XC35","'XiangcuiDazijitiW35'"],
  xc40:["香萃打字机 · 浓","TB-Ink-XC40","'XiangcuiDazijitiW40'"],
  realtype:["迫真打字油印体","TB-Ink-Real","'RealTypeWriter Light'"],
  youcha:["油茶馓子体","TB-Ink-Youcha","'YouchaSanz Light'"]
};
for(const [id,[name,family,local]] of Object.entries(printFaces)){
  zh[id]=[name,"'"+family+"',"+local+",var(--tb-cloud)"];
}
function miniature(id) {
  const face=printFaces[id];
  return face?"'"+face[1]+"-Sample',"+zh[id][1]:zh[id][1];
}
function fitPrintFont(plugin,doc,key) {
  const engine=plugin?.printFonts;
  const win=doc?.defaultView;
  if(!engine || !win?.FontFace || !doc.fonts || plugin.studioStopped)return;
  const font=printFaces[key];
  let bank=engine.get(doc);
  if(!font){
    if(bank)bank.wanted=null;
    return;
  }
  const adapter=plugin.app?.vault?.adapter,folder=plugin.manifest?.dir;
  if(!folder||!adapter?.readBinary)return;
  if(!bank){
    bank={wanted:null,loaded:new Map(),failed:new Set(),busy:false};
    engine.set(doc,bank);
    bank.close=()=>{
      if(!engine.delete(doc))return;
      win.removeEventListener("pagehide",bank.close);
      bank.wanted=null;
      for(const face of bank.loaded.values())doc.fonts.delete(face);
      bank.loaded.clear();
    };
    win.addEventListener("pagehide",bank.close,{once:true});
  }
  if(bank.wanted!==key)bank.failed.delete(key);
  bank.wanted=key;
  if(bank.loaded.has(key)){
    const hit=bank.loaded.get(key);
    bank.loaded.delete(key);bank.loaded.set(key,hit);
    return;
  }
  if(bank.busy||bank.failed.has(key))return;
  bank.busy=true;
  // At most one read/decode per window at a time. Drop superseded requests
  // before decoding and do not register a face after the plugin is unloaded.
  const drain=async()=>{
    try{
      while(bank.wanted && !plugin.studioStopped && engine.get(doc)===bank){
        const id=bank.wanted;
        if(bank.loaded.has(id)||bank.failed.has(id))return;
        try{
          const format=id==="nanxi"||id==="realtype"?".woff":".woff2";
          const bytes=await adapter.readBinary(folder+"/fonts/"+id+format);
          if(bank.wanted!==id)continue;
          const face=await new win.FontFace(printFaces[id][1],bytes,{weight:"400",style:"normal",display:"swap"}).load();
          if(bank.wanted!==id || engine.get(doc)!==bank || plugin.studioStopped)continue;
          doc.fonts.add(face);
          bank.loaded.set(id,face);
          if(bank.loaded.size>2){
            const first=bank.loaded.keys().next().value;
            doc.fonts.delete(bank.loaded.get(first));
            bank.loaded.delete(first);
          }
        }catch{
          if(bank.wanted!==id||plugin.studioStopped||engine.get(doc)!==bank)continue;
          bank.failed.add(id);
          new import_obsidian.Notice("铅字暂时无法读取「"+printFaces[id][0]+"」，已使用备用字体。请检查插件的 fonts 文件夹。");
          return;
        }
        for(const item of plugin.mounted){
          if(item.root?.ownerDocument!==doc)continue;
          item.view.requestMeasure();
          item.requestLamp();
        }
      }
    }finally{bank.busy=false}
  };
  void drain();
}

const latin={auto:["随中文搭配",""],tt:["TT2020 · D","TB-TT"],elite:["Special Elite","TB-Elite"],courier:["Courier Prime","TB-Courier"],cutive:["Cutive Mono","TB-Cutive"],
  ttbase:["TT2020 · Base","TB-TTBase"],
  ttb:["TT2020 · B","TB-TTB"],
  tte:["TT2020 · E","TB-TTE"],
  gnu:["GNU Typewriter","TB-GNUTypewriter"],
  american:["American Typewriter · 本机","American Typewriter"],
  xtype:["X Typewriter","TB-XTypewriter"],
  ptmono:["PT Mono · 本机","PT Mono"]
};
const courierFallback=new Set(["american","xtype","ptmono"]);
function fontStack(face,latinId,preview=false) {
  const nativePair=face==="song"||!!printFaces[face]||face==="noto";
  const west=latin[latinId][1]||(face==="print"?"TB-Elite":nativePair?"":"TB-Courier");
  const fallback=latinId==="gnu"||courierFallback.has(latinId) ? (latinId==="xtype"?"'X Typewriter',":"")+"'TB-Courier'," : "";
  return (west ? "'" + west + "'," + fallback : "") + (preview?miniature(face):zh[face][1]);
}
const effects={density:"墨色浓度",bleed:"油墨扩散",wear:"印迹磨损",offset:"机械偏移",strike:"落字动效",grain:"纸张纹理"};
const blank={density:100,bleed:0,wear:0,offset:0,strike:0,grain:0};
const sets=[
 ["灯下稿纸","folio","song","ttbase",["#EEDABB","#2C2119","#904629"],[100,0,0,0,0,34]],
 ["深夜独坐","nocturne","song","ttbase",["#191A1D","#F0E6D5","#E4B575"],[100,0,0,0,0,16]],
 ["雪夜独坐","snow","clean","cutive",["#DDE1E4","#24313B","#6F4A37"],[100,0,0,0,0,14]],
 ["雨天来信","letter","wen","courier",["#DDDCCB","#293C33","#795139"],[100,0,0,0,0,23]],
 ["无声之境","still","light","courier",["#1B1C1E","#E5E4E2","#CAC8C3"],[100,0,0,0,0,0]],
 ["海明威的书房","studio0","print","tt",["#EADBBE","#3B3025","#A34E2E"],[94,22,29,24,37,48]],
 ["午夜巴黎","studio1","clean","cutive",["#211B1A","#E9DBCA","#DF9779"],[100,11,5,0,15,15]],
 ["暗房","studio2","light","courier",["#171717","#E6DFD2","#E67257"],[100,9,0,0,18,5]],
 ["旧日档案","studio3","print","elite",["#E6E4DC","#363731","#863C35"],[90,20,40,32,45,36]],
 ["独坐","studio4","clean","courier",["#111C28","#DBE1E4","#CFAE7E"],[97,0,0,0,0,0]],
 ["孤灯","lamp","clean","ttbase",["#231C19","#F1E4CE","#DEAD76"],[100,0,0,0,0,10]]
];
// Light direction and intensity remain independent of the stationery.
const pressStyles=[
 ["旧刊初印","press","nanxi","ttbase",["#F2E5CE","#30261F","#943C27"],[100,0,0,0,0,19]],
 ["蓝印信笺","blueprint","xc15","ttb",["#E1E8E9","#14293D","#315677"],[99,0,2,0,0,10]],
 ["松间夜读","cedar","xc35","ttbase",["#142722","#EDE6CC","#D5AB72"],[100,0,0,0,0,8]],
 ["朱砂校样","proofsheet","xc40","courier",["#F6E6E0","#382625","#9B342C"],[96,0,1,0,0,13]],
 ["午夜电报","wire","realtype","gnu",["#121D2C","#EBE7D7","#E9B377"],[100,0,0,0,0,11]],
 ["江南手札","mist","youcha","cutive",["#E4E9D9","#192D22","#456A5C"],[100,0,0,0,0,14]]
];
const pressRooms={
  press:["#2F2520","#EEE4D6"],blueprint:["#222F3B","#DEE6EF"],
  cedar:["#14231F","#DEE7DF"],proofsheet:["#322526","#F1E3DF"],
  wire:["#18222F","#E0E6EF"],mist:["#242E26","#E5E8DF"]
};
sets.push(...pressStyles);

for (const [name, paper, , , palette] of sets) papers[paper] = [name, ...palette];
var styles=Object.keys(zh);
var ranges = { size: [16, 32, 1], leading: [1.4, 2.6, 0.05], columns: [18, 46, 1], tracking: [0, 0.15, 5e-3], gap: [0, 1.5, 0.05] };
for(const k of Object.keys(effects))ranges[k]=[0,100,1];
var hexOK = (v) => typeof v === "string" && /^#[\da-f]{6}$/i.test(v);
const lampDefaults = { enabled:false, mode:"down", ambient:26, angle:0, brightness:68, spread:110, range:76, color:"#FFCD8B" };
const lampRanges = {
  brightness: ["亮度", 0, 100, "%"],
  ambient: ["环境", 0, 100, "%"],
  angle: ["角度", -60, 60, "°"],
  spread: ["扩散", 35, 165, "°"],
  range: ["范围", 20, 100, "%"]
};
// @bundle-workspace
function defaults(pad = false) {
  return { ...blank, appearance:{...appearanceDefaults}, latin:"auto", quiet:true, expand:false, glassTint:42, paper: "carbon", face: "print", size: pad ? 20 : 21, leading: pad ? 1.9 : 2, columns: pad ? 28 : 32, tracking: 0.045, gap: 0.45, focus: false, follow: true, indent: true, colors: {}, lamp: { ...lampDefaults } };
}
// The plugin stores only JSON values scoped to this vault on this device.
// A successful call alone does not guarantee the host kept the write.
function isRecord(value){
  return value!==null && typeof value==="object" && !Array.isArray(value);
}
function sameRecord(a,b){
  return a===b || JSON.stringify(a)===JSON.stringify(b);
}
function saveVerified(plugin,key,value) {
  plugin.app.saveLocalStorage(key,value);
  const actual=plugin.app.loadLocalStorage(key);
  if(!sameRecord(value,actual))throw new Error("本机保存结果未能核实");
}
// Reconcile just the fields edited here with the latest stored record. A read
// error at startup must not turn a one-field change into a full reset.
function mergePreference(stored,before,now){
  if(!isRecord(now))return before!==undefined&&sameRecord(before,now)&&stored!==undefined?stored:now;
  const result=isRecord(stored)?{...stored}:{};
  for(const key of Object.keys(now)){
    const current=Object.hasOwn(result,key)?result[key]:undefined;
    const prior=before&&Object.hasOwn(before,key)?before[key]:undefined;
    result[key]=mergePreference(current,prior,now[key]);
  }
  // The only dynamic dictionary explicitly pruned by the settings UI is
  // options.colors (Restore current palette). Unknown keys are retained.
  if(isRecord(before))for(const key of Object.keys(before)){
    if(!Object.hasOwn(now,key))delete result[key];
  }
  return result;
}
function savePreference(plugin,key,value,slot){
  const latest=plugin.app.loadLocalStorage(key);
  if(latest!=null&&!isRecord(latest))throw new Error("无法识别已存设置");
  const previous=Object.hasOwn(plugin,slot)?plugin[slot]:null;
  const next=mergePreference(latest,previous,value);
  if(!sameRecord(latest,next))saveVerified(plugin,key,next);
  plugin[slot]=JSON.parse(JSON.stringify(value));
}
function rawStyles(plugin){
  const value=plugin.app.loadLocalStorage(styleStorage);
  if(value==null)return [];
  if(!Array.isArray(value))throw new Error("无法识别已存风格");
  return value;
}

function validate(saved, pad) {
  const o = defaults(pad);
  if (!saved || typeof saved !== "object") return o;
  if(typeof saved.latin==="string" && Object.hasOwn(latin,saved.latin))o.latin=saved.latin; if(typeof saved.quiet==="boolean")o.quiet=saved.quiet;
  o.appearance=appearance(saved.appearance);
  if(Number.isFinite(saved.glassTint)&&saved.glassTint>=0&&saved.glassTint<=100) o.glassTint=Math.round(saved.glassTint);
  if (typeof saved.paper==="string" && Object.hasOwn(papers,saved.paper)) o.paper = saved.paper;
  if (styles.includes(saved.face)) o.face = saved.face;
  for (const k of ["focus", "follow", "indent", "expand"]) if (typeof saved[k] === "boolean") o[k] = saved[k];
  for (const [k, [a, b, s]] of Object.entries(ranges)) {
    const n = saved[k];
    if (Number.isFinite(n) && n >= a && n <= b) o[k] = +(Math.round(n / s) * s).toFixed(3);
  }
  for (const [key, [, min, max]] of Object.entries(lampRanges)) {
    const value = saved.lamp?.[key];
    if (Number.isFinite(value) && value >= min && value <= max) o.lamp[key] = Math.round(value);
  }
  if (typeof saved.lamp?.mode==="string" && Object.hasOwn(lampModes,saved.lamp.mode)) o.lamp.mode=saved.lamp.mode;
  if (hexOK(saved.lamp?.color)) o.lamp.color = saved.lamp.color.toUpperCase();
  o.lamp.enabled = typeof saved.lamp?.enabled === "boolean"
    ? saved.lamp.enabled : o.paper === "lamp";
  for (const k of Object.keys(papers)) {
    const v = saved.colors?.[k];
    if (Array.isArray(v) && v.length === 3 && v.every(hexOK)) o.colors[k] = v.slice();
  }
  return o;
}
function trio(opt, key = opt.paper) {
  return opt.colors[key] || papers[key].slice(1);
}
const styleStorage = "typebar.local.styles.1";
const styleNameLimit = 40;
const appearanceKeys = ["paper", "face", "latin", "indent", ...Object.keys(ranges)];
function styleName(value) {
  if (typeof value !== "string") return "";
  const name = value.trim().normalize("NFC");
  return name.length <= styleNameLimit ? name : "";
}
function captureStyle(options) {
  const settings = Object.fromEntries(appearanceKeys.map((key) => [key, options[key]]));
  settings.colors = { [options.paper]: trio(options).slice() };
  if (options.lamp) settings.lamp = { ...options.lamp };
  if(options.appearance){
    const {mode,room,glass}=appearance(options.appearance);
    settings.appearance={mode,room,glass};
  }
  return settings;
}
function rgb(hex2) {
  return [1, 3, 5].map((i) => parseInt(hex2.slice(i, i + 2), 16));
}
function hex(arr) {
  return "#" + arr.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0")).join("").toUpperCase();
}
function blend(a, b, amount) {
  const t = rgb(b);
  return hex(rgb(a).map((x, i) => x * (1 - amount) + t[i] * amount));
}
function luminance(col) {
  const [r, g, b] = rgb(col).map((n) => n / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
// The ambient paper and the beam are independent. For a pale sheet, changing
// lamp intensity only changes the amount of light added to a fixed base.
const lampModes = {down:"上方下照",left:"左上斜照",up:"向上扇光"};
const lampDescriptions = {
  down:"光从纸张上沿向下铺开。角度为 0° 时正对下方。",
  left:"光从左上方斜照，落在纸面上的位置保持固定。",
  up:"光从落笔行下方向上照。校读时固定在纸面上。"
};
function lightLimit(base,target,ink,ratio,cap=1){
  const sign=luminance(ink)>=luminance(base);
  const readable=level=>{
    const surface=blend(base,target,level);
    return (luminance(ink)>=luminance(surface))===sign && contrast(ink,surface)>=ratio;
  };
  if(readable(cap))return cap;
  let lo=0,hi=cap;
  for(let i=0;i<10;i++){
    const mid=(lo+hi)*.5;
    if(readable(mid))lo=mid;else hi=mid;
  }
  return lo;
}
const isPaleSheet=paper=>contrast(paper,"#151515")>contrast(paper,"#FAFAFA");
function lampAppearance(lamp,paper) {
  // Keep exposure bounded against fixed swatches for the two types of paper.
  // User ink, its density, and the caret color must never change the light.
  const pale=isPaleSheet(paper);
  const reference=pale?"#302F2C":"#F0EFEA";
  const room=(lamp.ambient??26)/100;
  const floor=Math.min(4.5,contrast(paper,reference));
  const shade=pale?"#392D25":"#07090E";
  const base=blend(paper,shade,lightLimit(paper,shade,reference,floor,(1-room)*(pale? .62:.45)));
  // A matte paper reflects both the original paper color and the lamp color.
  const raw=rgb(lamp.color),peak=Math.max(1,...raw);
  const channels=rgb(base);
  const tint=pale ? hex(raw.map((ch,i)=>Math.max(channels[i],255*(.12+.88*ch/peak)))) : lamp.color;
  const strength=1-Math.exp(-3.15*lamp.brightness/100);
  const power=lightLimit(base,tint,reference,floor,strength*(pale?1:.31));
  return {
    "lamp-surface":base,
    "lamp-rgb":rgb(tint).join(" "),
    "lamp-power":String(Math.floor(power*10000)/10000),
    "lamp-room":String(room)
  };
}
// One softly sampled mask per field, reused while typing. Fixed lights never
// depend on the caret. The typewriter light slides the existing mask vertically.
const lampMaps=new WeakMap();
function drawLamp(root,lamp,fx) {
  const field=root.querySelector?.(":scope > .tb-lamp-field");
  if(!field || !field.ownerDocument?.defaultView)return;
  const mode=Object.hasOwn(lampModes,lamp.mode)?lamp.mode:"up";
  if(field.dataset.mode!==mode){
    field.dataset.mode=mode;
    field.style.removeProperty("--tb-lamp-origin-y");
  }
  const key=[mode,lamp.spread,lamp.angle,lamp.range,fx["lamp-rgb"]].join("/");
  let state=lampMaps.get(field);
  if(!state){
    const canvas=field.ownerDocument.createElement("canvas");
    canvas.className="tb-ray";
    canvas.setAttribute("aria-hidden","true");
    field.append(canvas);
    const context=canvas.getContext("2d");
    if(!context){canvas.remove();return}
    state={canvas,context,key:"",frame:0,window:field.ownerDocument.defaultView};
    lampMaps.set(field,state);
  }
  if(state.key===key)return;
  const redraw=()=>{
    state.frame=0;
    if(!field.isConnected){state.key="";return}
    const {canvas,context}=state;
    const upward=mode==="up";
    const w=224,rows=176,h=upward?rows*2:rows;
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h)canvas.height=h;
    const image=context.createImageData(w,h),data=image.data;
    const [red,green,blue]=fx["lamp-rgb"].split(" ").map(Number);
    const tilt=(lamp.angle+(mode==="left"?30:0))*Math.PI/180;
    const cos=Math.cos(tilt),sin=Math.sin(tilt);
    const distance=.19+lamp.range*.011;
    const aperture=.17+lamp.spread*.00745;
    const spotX=.17+.18*sin,spotY=.27+.22*sin;
    const sq=n=>n*n;
    let i=0;
    for(let row=0;row<h;row++){
      const y=(row+.5)/rows;
      for(let col=0;col<w;col++){
        const x=(col+.5)/w;
        let f;
        if(mode==="left"){
          const a=x-spotX,b=y-spotY;
          const along=(a*sin+b*cos)/distance,side=(a*cos-b*sin)/aperture;
          const r=sq(along/.545)+sq(side/.405);
          f=.85/(1+r*r)+.25*Math.exp(-.95*r);
        }else{
          const a=x-.5,b=upward?1-y:y+.095;
          const t=b*cos+a*sin,s=(a*cos-b*sin)/aperture;
          const u=t/distance;
          const width=(upward? .046:.108)+(upward? .84:.68)*Math.max(0,t);
          const core=sq(s/width);
          const spread=1/(1+core*core);
          const smooth=Math.min(1,Math.max(0,(t+.009)/.126));
          const edge=upward?smooth*smooth*(3-2*smooth):Math.max(0,Math.min(1,(t+.12)/.21));
          const direct=spread*edge*Math.exp(-sq((u-(upward? .155:.29))/(upward? .385:.46)));
          const reflected=Math.exp(-sq((u-(upward? .185:.32))/(upward? .39:.51))-sq(s/.36));
          f=.91*direct+.295*reflected;
        }
        const opacity=(1-Math.exp(-2.35*f))/.93;
        data[i++]=red;data[i++]=green;data[i++]=blue;data[i++]=Math.min(255,opacity*255);
      }
    }
    context.putImageData(image,0,0);
  };
  if(state.frame)state.window.cancelAnimationFrame(state.frame);
  state.key=key;
  state.frame=state.window.requestAnimationFrame(redraw);
}
function dropLamp(field){
  const state=lampMaps.get(field);
  if(!state)return;
  if(state.frame)state.window.cancelAnimationFrame(state.frame);
  state.canvas.remove();
  lampMaps.delete(field);
}

var vars = ["scale", "page", "ink", "red", "size", "leading", "measure", "tracking", "gap", "indent", "ink2", "rule", "select", "tint", "ghost", "link", "aux", "chrome", "accent"];
function dress(root, o, plugin) {
  fitPrintFont(plugin,root.ownerDocument,o.face);
  glassLevel(root,o.glassTint);
  setMaterial(root,o.appearance);
  root.dataset.tbPaper = o.paper;
  root.dataset.tbFace = o.face;
  root.classList.toggle("tb-folio",pageThemes.has(o.paper));
  for (const k of ["follow", "focus", "indent"]) root.classList.toggle("tb-" + k, !!o[k]);
  const [bg, ink, mark] = displayColors(plugin,root,o);
  if(o.appearance?.mode==="host"){
    root.dataset.tbNative="";
    root.style.setProperty("--tb-native-rgb",rgb(bg).join(" "));
    root.style.setProperty("--tb-native-ink",ink);
    root.style.setProperty("--tb-native-button",contrast(bg,mark)>=4.5?mark:blend(mark,ink,.64));
  }else if(root.dataset.tbNative!==undefined)clearNative(root);
  const light = isPaleSheet(bg);
  const neutral = light ? "#17191B" : "#F0EFEA";
  const accent = contrast(bg, mark) >= 2.4 ? mark : neutral;
  const mix = k => blend(bg, neutral, k);
  const font=fontStack(o.face,o.latin);
  const visibleInk = blend(bg, ink, .63 + .0037 * o.density);
  const fx={font,title:font,blur:o.bleed*.016+"px",strength:o.bleed*.006,drift:o.offset*.006+"px",grain:o.grain*.0022,wear:o.wear*.007};
  const illuminated = o.lamp.enabled;
  root.classList.toggle("tb-lamp-on", illuminated);
  if (illuminated) {
    Object.assign(fx, lampAppearance(o.lamp,bg));
    drawLamp(root,o.lamp,fx);
  }
  root.classList.toggle("tb-silent",o.quiet);
  root.classList.toggle("tb-wear",o.wear>0);
  root.classList.toggle("tb-bleed",o.bleed>0);
  for(const [k,n] of Object.entries(fx))root.style.setProperty("--tb-"+k,n);
  const v = { scale: String(o.tracking), page: bg, ink:visibleInk, red: mark, size: o.size + "px", leading: String(o.leading), measure: (o.size * (1 + o.tracking) * o.columns + 0.1).toFixed(2) + "px", tracking: o.tracking + "em", gap: o.gap + "em", indent: 2 * (1 + o.tracking) + "em", ink2: mix(0.75), rule: mix(0.22), select: "rgba(" + rgb(accent).join(",") + ",.26)", tint: blend(bg, accent, 0.08), ghost: mix(0.65), link: blend(neutral, accent, 0.63), aux: neutral, chrome: mix(0.055), accent };
  for (const k of vars) root.style.setProperty("--tb-" + k, v[k]);
  root.dataset.tbTone = light ? "light" : "dark";
}
function clearNative(root){
  delete root.dataset.tbNative;
  for(const key of ["rgb","ink","button"])root.style.removeProperty("--tb-native-"+key);
}
function undress(root) {
  clearNative(root);
  root.classList.remove("tb-folio","tb-silent","tb-wear","tb-bleed","tb-typing","tb-lamp-on");
  for(const k of ["font","title","blur","strength","drift","grain","wear","lamp-rgb","lamp-power","lamp-surface","lamp-room"])root.style.removeProperty("--tb-"+k);
  root.style.removeProperty("--tb-glass-strength");
  delete root.dataset.tbPaper;
  delete root.dataset.tbFace;
  delete root.dataset.tbGlass;delete root.dataset.tbStill;delete root.dataset.tbLite;
  delete root.dataset.tbTone;
  root.classList.remove("tb-follow", "tb-focus", "tb-indent");
  for (const k of vars) root.style.removeProperty("--tb-" + k);
}

// night/controls.js
function lightness(c) {
  const r = rgb(c);
  return (Math.max(...r) + Math.min(...r)) / 510;
}
function recolor(c, to) {
  const a = lightness(c);
  return hex(rgb(c).map((x) => to < a ? x * to / a : 255 - (255 - x) * (1 - to) / (1 - a || 1)));
}
// Local glass surfaces. Geometry only: the normal map is generated from a
// rounded rectangle; no screenshot, editor pixels or note content is sampled.
let tbOpticSerial=0;
function glassLevel(host,n) {
  const amount=Math.min(100,Math.max(0,n??42));
  host.style.setProperty("--tb-glass-strength",String(amount/100));
}
// Damped response sampled onto compositor keyframes, independent of frame rate.
// Each handoff begins from the geometry that was actually on screen.
function tbSpring(t,soft=false){
  const a=soft?5.85:6.5,b=soft?4.46:4.15;
  const v=x=>1-Math.exp(-a*x)*(Math.cos(b*x)+(a/b)*Math.sin(b*x));
  return v(t)-(v(1)-1)*Math.pow(t,5);
}
function tbFrameList(draw) {
  return Array.from({length:41},(_,j)=>draw(j/40));
}
function glassResize(host,next,change) {
  const panel=host.closest?.(".tb-side");
  if(!panel || stillGlass(host) || !panel.isConnected || panel.ownerDocument.hidden || !panel.animate ||
      panel.ownerDocument.defaultView.matchMedia("(prefers-reduced-motion: reduce)").matches){
    change();return;
  }
  const start=panel.getBoundingClientRect().height;
  panel._tbAdjust?.cancel();
  change();
  host.scrollTop=0;
  const final=panel.getBoundingClientRect().height;
  if(start&&final&&Math.abs(start-final)>1){
    panel.classList.add("tb-sizing");
    const tween=panel.animate([{height:start+"px"},{height:final+"px"}],{
      id:"tb-panel-resize",duration:245,easing:"cubic-bezier(.21,.85,.23,1)"
    });
    panel._tbAdjust=tween;
    const complete=()=>{
      if(panel._tbAdjust!==tween)return;
      panel._tbAdjust=null;
      panel.classList.remove("tb-sizing");
      panel._tbRefract?.();
    };
    tween.onfinish=tween.oncancel=complete;
  }
  next?.animate?.([{opacity:.25,transform:"translate3d(0,3px,0)"},{opacity:1,transform:"none"}],
    {id:"tb-pane-content",duration:162,easing:"cubic-bezier(.25,.78,.32,1)"});
}
function setupSegments(group) {
  const win=group?.ownerDocument.defaultView;
  if(!win)return ()=>{};
  const buttons=Array.from(group.children).filter(n=>n.tagName==="BUTTON");
  if(buttons.length<2)return ()=>{};
  const less=win.matchMedia("(prefers-reduced-motion: reduce)");
  const active=()=>Math.max(0,buttons.findIndex(b=>b.getAttribute("aria-pressed")==="true"));
  const clamp=n=>Math.min(buttons.length-1,Math.max(0,n));
  group.classList.add("tb-segments");
  group.style.setProperty("--tb-segment-count",buttons.length);
  const lens=group.ownerDocument.createElement("i");
  lens.className="tb-selection";
  lens.setAttribute("aria-hidden","true");
  group.append(lens);
  let current=-1,drag=null,suppressClick=false,motion=null,touch=false;
  const display=i=>lens.style.setProperty("--tb-selected-x",String(i*100)+"%");
  const readIndex=()=>{
    if(!group.isConnected||!lens.offsetWidth)return Math.max(0,current);
    const css=win.getComputedStyle(lens).transform;
    if(css==="none"||!win.DOMMatrixReadOnly)return Math.max(0,current);
    const m=new win.DOMMatrixReadOnly(css);
    const width=(group.clientWidth-6)/buttons.length;
    return width>0?m.m41/width:0;
  };
  function travel(to,force=false){
    if(!force&&current===to)return;
    const first=current<0,from=first?to:readIndex();
    const distance=to-from;
    motion?.cancel();motion=null;
    current=to;display(to);
    if(first||stillGlass(group)||group.ownerDocument.hidden||less.matches||!lens.animate||!lens.offsetWidth||Math.abs(distance)<.002)return;
    const flex=Math.min(.22,Math.abs(distance)*(touch ? .13 : .084));
    const keyframes=tbFrameList(t=>{
      const x=from+distance*tbSpring(t,touch);
      const stretch=flex*Math.sin(1.72*Math.PI*t)*Math.sin(Math.PI*Math.pow(t,.69))*(1-.42*t);
      return {transform:"translate3d("+(x*100)+"%,0,0) scale("+(1+stretch)+","+(1-stretch*.42)+")"};
    });
    const hop=motion=lens.animate(keyframes,{
      id:"tb-liquid-bridge",duration:touch?360:288,easing:"linear"
    });
    hop.onfinish=()=>{if(motion===hop)motion=null};
  }
  const sync=()=>{if(!drag?.moving)travel(active())};
  group.addEventListener("keydown",e=>{
    if(e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey)return;
    const index=buttons.indexOf(e.target.closest("button"));
    if(index<0)return;
    const moves={ArrowRight:index+1,ArrowLeft:index-1,Home:0,End:buttons.length-1};
    if(!Object.hasOwn(moves,e.key))return;
    e.preventDefault();e.stopPropagation();
    touch=false;
    const chosen=buttons[clamp(moves[e.key])];
    chosen.focus({preventScroll:true});
    if(!chosen.disabled)chosen.click();
  });
  group.addEventListener("pointerdown",e=>{
    if(e.button!==0 || e.isPrimary===false || drag)return;
    const button=e.target.closest("button");
    const index=buttons.indexOf(button);
    if(index<0||button.disabled)return;
    const r=buttons[0].getBoundingClientRect();
    const width=(buttons.at(-1).getBoundingClientRect().right-r.left)/buttons.length;
    if(width<=0)return;
    touch=e.pointerType==="touch"||e.pointerType==="pen";
    try{button.setPointerCapture(e.pointerId)}catch{}
    suppressClick=false;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,index,width,first:r.left,moving:false,button};
  });
  group.addEventListener("pointermove",e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moving){
      if(Math.abs(dy)>Math.max(6,Math.abs(dx))){drag=null;return}
      if(Math.abs(dx)<(touch?5:3))return;
      drag.moving=true;
      motion?.cancel();motion=null;
      group.classList.add("tb-sliding");
    }
    const x=drag.index===current?current+dx/drag.width:(e.clientX-drag.first)/drag.width-.5;
    const f=clamp(x);
    display(f+(less.matches||stillGlass(group)?0:.058*Math.tanh((x-f)*2.5)));
    buttons.forEach((b,i)=>b.classList.toggle("tb-nearest",i===Math.round(f)));
  });
  function finish(e,cancel=false) {
    if(!drag||drag.id!==e.pointerId)return;
    const prev=drag;drag=null;
    if(!prev.moving)return;
    if(prev.button.hasPointerCapture(e.pointerId))prev.button.releasePointerCapture(e.pointerId);
    group.classList.remove("tb-sliding");
    buttons.forEach(b=>b.classList.remove("tb-nearest"));
    const choice=clamp(Math.floor((e.clientX-prev.first)/prev.width));
    const selected=buttons[choice];
    if(!cancel&&!selected.disabled){
      if(choice!==active())selected.click();
      suppressClick=true;
      win.setTimeout(()=>{suppressClick=false},0);
    }
    if(!motion)travel(active(),true);
  }
  group.addEventListener("pointerup",e=>finish(e));
  group.addEventListener("pointercancel",e=>finish(e,true));
  group.addEventListener("lostpointercapture",e=>finish(e,true));
  group.addEventListener("click",e=>{
    if(suppressClick&&e.detail){e.stopImmediatePropagation();e.preventDefault()}
  },true);
  return sync;
}

// Draw a signed-distance field for a beveled edge. The interior remains flat.
// A tiny texture is reused by Chromium's backdrop filter until a resize.
function glassNormals(doc,width,height,radius){
  const c=doc.createElement("canvas");
  const w=c.width=Math.min(240,Math.ceil(width)),h=c.height=Math.min(272,Math.ceil(height));
  const ctx=c.getContext("2d");
  if(!ctx)return null;
  const pixels=ctx.createImageData(w,h);
  const r=Math.min(width/2,height/2,radius);
  const rim=Math.min(13,Math.max(6,r*.46));
  let k=0;
  for(let i=0;i<h;i++){
    const y=(i+.5)*height/h-height/2;
    for(let j=0;j<w;j++){
      const x=(j+.5)*width/w-width/2;
      const u=Math.abs(x)-width/2+r,v=Math.abs(y)-height/2+r;
      const dx=Math.max(0,u),dy=Math.max(0,v);
      const m=Math.sqrt(dx*dx+dy*dy);
      const sdf=m+Math.min(0,Math.max(u,v))-r;
      const f=Math.max(0,1+Math.min(0,sdf)/rim);
      const shift=118*f*f*(3-2*f);
      const nx=Math.sign(x)*(m>0?dx/m:Number(u>v));
      const ny=Math.sign(y)*(m>0?dy/m:Number(v>=u));
      pixels.data[k++]=128-shift*nx;
      pixels.data[k++]=128-shift*ny;
      pixels.data[k++]=128;
      pixels.data[k++]=255;
    }
  }
  ctx.putImageData(pixels,0,0);
  return c.toDataURL("image/png");
}
function glassSurface(host,items){
  const doc=host.ownerDocument,win=doc.defaultView;
  const reduced=win.matchMedia("(prefers-reduced-motion: reduce)");
  const simple=win.matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)");
  const supported=!!win.CSS?.supports("backdrop-filter","url(#tb-test-filter)");
  const abort=new win.AbortController();
  const listen=(node,name,fn,opts={})=>node.addEventListener(name,fn,{...opts,signal:abort.signal});
  const region=new Set(items);
  const index=new Map();
  const svgNS="http://www.w3.org/2000/svg";
  const svg=(tag,attrs)=>{
    const n=doc.createElementNS(svgNS,tag);
    for (const [k,v] of Object.entries(attrs)) n.setAttribute(k,String(v));
    return n;
  };
  const filters=svg("svg",{width:0,height:0,"aria-hidden":"true",class:"tb-optics",focusable:"false"});
  const defs=svg("defs",{});
  filters.append(defs);host.append(filters);
  let hot=null,hotPoint=null,lightingFrame=0,held=null,anim=null,shell=null;
  let lastInput="mouse",glow=null,lastTime=0;
  const surfaceFor=target=>{
    if(!target?.closest)return null;
    const item=target.closest(".tb-glass");
    if(item&&region.has(item))return item;
    return null;
  };
  function resetHot(){
    if(hot){
      hot.classList.remove("tb-lit");
      glow=null;lastTime=0;
    }
    hot=null;hotPoint=null;
    if(lightingFrame){win.cancelAnimationFrame(lightingFrame);lightingFrame=0}
  }
  function resetPress(){
    if(!held)return;
    held.element.classList.remove("tb-flex","tb-touching");
    held.target?.classList.remove("tb-pressed");
    held=null;
  }
  function illuminate(event){
    if(doc.hidden || stillGlass(host) || reduced.matches || simple.matches || (!event.buttons&&event.pointerType==="touch"&&event.type!=="pointerdown"))return;
    const item=surfaceFor(event.target);
    if(item!==hot)resetHot();
    if(!item)return;
    hot=item;hotPoint=[event.clientX,event.clientY];
    if(lightingFrame)return;
    const touch=event.pointerType!=="mouse";
    const step=time=>{
      lightingFrame=0;
      if(!hot || !hot.isConnected || !hotPoint || hot.hidden || stillGlass(host))return;
      const r=hot.getBoundingClientRect();
      const x=Math.max(0,Math.min(r.width,hotPoint[0]-r.left));
      const y=Math.max(0,Math.min(r.height,hotPoint[1]-r.top));
      if(!glow)glow=[x,y];
      // Light follows a mouse with a short damped lag, or the finger directly.
      const a=touch?1:1-Math.exp(-Math.max(1,time-lastTime)/28);
      lastTime=time;
      glow[0]+=(x-glow[0])*a;glow[1]+=(y-glow[1])*a;
      hot.style.setProperty("--tb-touch-x",glow[0].toFixed(1)+"px");
      hot.style.setProperty("--tb-touch-y",glow[1].toFixed(1)+"px");
      if(!hot.classList.contains("tb-lit"))hot.classList.add("tb-lit");
      if(Math.abs(x-glow[0])+Math.abs(y-glow[1])>.35)lightingFrame=win.requestAnimationFrame(step);
    };
    lightingFrame=win.requestAnimationFrame(step);
  }
  function press(e){
    if(e.button!==0||stillGlass(host)||reduced.matches)return;
    const element=surfaceFor(e.target);
    if(!element)return;
    const target=e.target.closest("button,select,summary,input[type=range],.tb-quick-color");
    if(!target||target.disabled)return;
    lastInput=e.pointerType||"mouse";
    illuminate(e);resetPress();
    held={element,target,id:e.pointerId};
    element.classList.toggle("tb-touching",lastInput==="touch"||lastInput==="pen");
    element.classList.add("tb-flex");
    target.classList.add("tb-pressed");
  }
  function release(e){
    if(!held||e.pointerId!==held.id)return;
    resetPress();
    if(e.pointerType!=="mouse")resetHot();
  }
  function refract(item) {
    if(!supported||(host.dataset?.tbGlass==="off"||host.dataset?.tbLite!=null)||simple.matches||!item.isConnected||item.hidden||item.classList.contains("tb-sizing"))return;
    const w=item.offsetWidth,h=item.offsetHeight;
    if(!w||!h)return;
    const r=Math.min(parseFloat(win.getComputedStyle(item).borderTopLeftRadius)||22,w/2,h/2);
    const shape=[w,h,Math.round(r)].join("x");
    const previous=index.get(item);
    if(previous?.shape===shape)return;
    const id=previous?.id||"tb-lens-"+(++tbOpticSerial);
    let link=previous?.link;
    if(!link){
      const filter=svg("filter",{id,x:0,y:0,width:"100%",height:"100%","color-interpolation-filters":"sRGB"});
      link=svg("feImage",{x:0,y:0,width:"100%",height:"100%",preserveAspectRatio:"none",result:"rays"});
      filter.append(link,svg("feDisplacementMap",{in:"SourceGraphic",in2:"rays",xChannelSelector:"R",yChannelSelector:"G",scale:h<62?12:16}));
      defs.append(filter);
    }
    const map=glassNormals(doc,w,h,r);
    if(!map)return;
    link.setAttribute("href",map);
    item.style.setProperty("--tb-curve","url(#"+id+")");
    index.set(item,{id,link,shape});
  }
  const resizer=win.ResizeObserver?new win.ResizeObserver(changes=>{
    for(const entry of changes)refract(entry.target);
  }):null;
  for (const item of items){
    item.classList.add("tb-glass");
    item._tbRefract=()=>refract(item);
    resizer?.observe(item);
    listen(item,"pointermove",illuminate,{passive:true});
    listen(item,"pointerdown",press,{passive:true});
    listen(item,"pointerenter",illuminate,{passive:true});
    listen(item,"pointerleave",()=>{if(hot===item)resetHot()},{passive:true});
  }
  if(!resizer)items.forEach(refract);
  listen(win,"pointerup",release,{capture:true,passive:true});
  listen(win,"pointercancel",release,{capture:true,passive:true});
  listen(win,"blur",()=>{resetHot();resetPress()});
  const calm=()=>{
    resetHot();resetPress();cancelMorph();
    for(const item of items){
      if(!item._tbAdjust)continue;
      item._tbAdjust.cancel();
      item._tbAdjust=null;
      item.classList.remove("tb-sizing");
    }
  };
  listen(doc,"visibilitychange",()=>{if(doc.hidden)calm()});
  listen(reduced,"change",calm);
  listen(simple,"change",()=>{calm();if(!simple.matches)items.forEach(refract)});
  const snapshot=source=>{
    const node=shell?.isConnected?shell:source;
    if(!node?.isConnected)return null;
    const box=node.getBoundingClientRect();
    return box.width>0&&box.height>0?box:null;
  };
  function cancelMorph(){
    anim?.cancel();
    shell?.getAnimations?.().forEach(a=>a.cancel());
    shell?.remove();
    anim=shell=null;
  }
  function morph(from,to,opening,previous) {
    const a=previous||snapshot(from);
    cancelMorph();
    if(doc.hidden || stillGlass(host) || reduced.matches || !a || !to?.isConnected || typeof host.animate!=="function")return;
    const b=to.getBoundingClientRect(),bounds=host.getBoundingClientRect();
    if(!b.width||!b.height||!bounds.width||!bounds.height)return;
    const sx=host.offsetWidth/bounds.width,sy=host.offsetHeight/bounds.height;
    const w=Math.max(a.width,b.width)*sx,h=Math.max(a.height,b.height)*sy;
    const endX=(b.left+b.width*.5-bounds.left)*sx,endY=(b.top+b.height*.5-bounds.top)*sy;
    const startX=(a.left+a.width*.5-bounds.left)*sx,startY=(a.top+a.height*.5-bounds.top)*sy;
    const bubble=shell=doc.createElement("div");
    bubble.className="tb-glass-shape";
    bubble.setAttribute("aria-hidden","true");
    Object.assign(bubble.style,{width:w+"px",height:h+"px",left:"0",top:"0",
      transformOrigin:"center",willChange:"transform, opacity"});
    host.append(bubble);
    const lerp=(v,z,f)=>v+(z-v)*f;
    const touch=lastInput==="touch"||lastInput==="pen";
    const duration=opening?(touch?360:296):(touch?294:240);
    const frames=tbFrameList(t=>{
      const p=tbSpring(t,touch);
      const q=tbSpring(Math.pow(t,opening?1.08:.95),touch);
      const bw=Math.max(3,lerp(a.width,b.width,p)*sx),bh=Math.max(3,lerp(a.height,b.height,q)*sy);
      const x=lerp(startX,endX,p)-w/2,y=lerp(startY,endY,q)-h/2;
      const round=Math.min(bw/2,bh/2,23);
      const alpha=opening ? .86*(1-Math.min(1,Math.max(0,(t-.39)/.47))) :
        .89*(1-Math.min(1,Math.max(0,(t-.54)/.46)));
      return {
        transform:"translate3d("+x+"px,"+y+"px,0) scale("+bw/w+","+bh/h+")",
        borderRadius:(round*w/bw)+"px / "+(round*h/bh)+"px",opacity:alpha
      };
    });
    const flight=bubble.animate(frames,{duration,easing:"linear",id:"tb-liquid-flight"});
    const retire=()=>{bubble.remove();if(shell===bubble)shell=null};
    flight.onfinish=flight.oncancel=retire;
    if(opening){
      const fade=anim=to.animate([
        {opacity:0},{opacity:0,offset:.24},{opacity:.9,offset:.7},{opacity:1}
      ],{id:"tb-liquid-arrival",duration:duration*.90,easing:"linear"});
      fade.onfinish=()=>{if(anim===fade)anim=null};
    }
  }

  return {
    morph,cancelMorph,snapshot,
    material(){
      if(stillGlass(host))calm();
      if((host.dataset?.tbGlass==="off"||host.dataset?.tbLite!=null)){
        for(const el of items)el.style.removeProperty("--tb-curve");
        index.clear();defs.replaceChildren();
      }else items.forEach(refract);
    },
    release(node){
      if(node===hot)resetHot();
      if(node._tbAdjust){
        node._tbAdjust.cancel();node._tbAdjust=null;
        node.classList.remove("tb-sizing");
      }
      if(node===held?.element)resetPress();
    },
    destroy(){
      calm();abort.abort();resizer?.disconnect();
      for(const item of items){
        item._tbAdjust?.cancel();
      delete item._tbRefract;delete item._tbAdjust;
      item.classList.remove("tb-glass","tb-lit","tb-flex","tb-touching","tb-sizing");
      item.style.removeProperty("--tb-touch-x");item.style.removeProperty("--tb-touch-y");
        item.style.removeProperty("--tb-curve");
      }
      index.clear();filters.remove();
    }
  };
}

function controls(host, p, lightingOnly = false) {
  const d = host.ownerDocument;
  const o = p.options;
  const add = (par, tag, cls, text) => {
    const el = d.createElement(tag);
    el.className = cls;
    if (text != null) el.textContent = text;
    if (tag === "button") el.type = "button";
    par.append(el);
    return el;
  };
  const named = (target, label) => target.setAttribute("aria-label", label);
  const click = (par, cls, name, go) => {
    const b = add(par, "button", cls, name);
    b.onclick = go;
    return b;
  };
  const state = (b, on) => b.setAttribute("aria-pressed", String(on));
  const row = (par, label) => {
    const t = add(par, "div", "tb-line");
    add(t, "span", "tb-label", label);
    return t;
  };
  function picker(parent, label, apply) {
    const pick = add(parent, "input", "tb-pick");
    pick.type = "color";
    named(pick, label);
    pick.oninput = pick.onchange = () => apply(pick.value);
    return pick;
  }
  function colorCode(parent, label, current, apply) {
    const code = add(parent, "input", "tb-hex");
    Object.assign(code, { type: "text", maxLength: 7, spellcheck: false, autocomplete: "off" });
    named(code, label);
    code.title = "输入六位十六进制颜色，如 #D8AD78";
    code.onfocus = () => code.select();
    code.oninput = () => {
      const next = "#" + code.value.replace(/^#/, "");
      if (hexOK(next)) apply(next, code);
    };
    code.onblur = () => { code.value = current().toUpperCase(); };
    code.onkeydown = (event) => {
      if (event.key === "Enter" && !event.isComposing && event.keyCode!==229) {
        event.preventDefault();
        code.blur();
      }
    };
    return code;
  }
  host.replaceChildren();
  const wrap = add(host, "div", "tb-pref");
  const specimen = add(wrap, "div", "tb-specimen");
  specimen.hidden = lightingOnly;
  add(specimen, "span", "tb-lamp-field").setAttribute("aria-hidden", "true");
  add(specimen, "span", "tb-specimen-text", "窗外落雪。  Paris, 1926.");
  const nav = add(wrap, "div", "tb-nav");
  nav.hidden = lightingOnly;
  const tabNames = ["风格", "排版", "书写", "质感", "灯光", "界面"];
  const lookTab=tabNames.indexOf("界面");
  function leaveHostColors(){
    if(o.appearance?.mode==="host")o.appearance={...o.appearance,mode:"paper"};
  }

  const lightingTab = tabNames.indexOf("灯光");
  let at = lightingOnly ? lightingTab : 0;
  const pages = tabNames.map((name, i) => {
    const tab = click(nav, "tb-tab", name, () => {
      if(at===i)return;
      glassResize(host,pages[i].panel,()=>{at=i;refresh()});
    });
    named(tab,name);
    const panel = add(wrap, "section", "tb-pane");
    named(panel, name);
    return { tab, panel };
  });
  const [colors, type, writing] = pages.map((x) => x.panel);
  const presets=add(colors,"div","tb-presets");
  const pressShelf=add(colors,"details","tb-more tb-press-shelf");
  const shelfLabel=add(pressShelf,"summary","","油印风格");
  const shelfChoice=add(shelfLabel,"span","tb-press-choice");
  const pressGrid=add(pressShelf,"div","tb-press-grid");
  const moreThemes=add(colors,"details","tb-more");
  add(moreThemes,"summary","","更多风格");
  const libraryRows=add(moreThemes,"div","tb-library");
  const themeButtons=sets.map((preset,index)=>{
    const [name,paper,face,west,palette]=preset;
    const inkStyle=Object.hasOwn(pressRooms,paper);
    const b=click(inkStyle?pressGrid:index<2?presets:libraryRows,"tb-preset","",()=>{
      leaveHostColors();applyTheme(o,preset);
      refresh();p.commit();
    });
    b.dataset.key=paper;
    b.title=zh[face][0]+" · "+latin[west][0];
    named(b,name);
    const sample=add(b,"span","tb-paper-sample",inkStyle?"窗棂":index<2?"渡口":"文");
    sample.setAttribute("aria-hidden","true");
    sample.style.fontFamily=miniature(face);
    add(b,"span","tb-scene-name",name);
    const tick=add(b,"span","tb-checked","✓");
    tick.setAttribute("aria-hidden","true");
    return {b,paper,palette};
  });
  const savedStyles = add(colors, "section", "tb-saved-styles");
  named(savedStyles, "我的风格");
  const styleBar = add(savedStyles, "div", "tb-style-bar");
  const stylePicker = add(styleBar, "select", "tb-style-picker");
  named(stylePicker, "我的风格");
  const openSave = click(styleBar, "tb-style-open", "保存当前风格", () => {
    const opening = styleForm.hidden;
    if (opening) {
      nameInput.value = "";
      refreshStyles();
    }
    showStyleForm(opening);
  });
  openSave.setAttribute("aria-expanded", "false");
  const styleForm = add(savedStyles, "form", "tb-style-form");
  styleForm.hidden = true;
  const nameInput = add(styleForm, "input", "tb-style-name");
  Object.assign(nameInput, { type: "text", placeholder: "风格名称", autocomplete: "off", maxLength: styleNameLimit });
  named(nameInput, "风格名称");
  const saveStyle = add(styleForm, "button", "tb-style-save", "保存");
  saveStyle.type = "submit";
  const styleStatus = add(savedStyles, "div", "tb-style-status");
  styleStatus.setAttribute("role", "status");
  let library = [];
  let existingName = false;
  function showStyleForm(open) {
    styleForm.hidden = !open;
    openSave.setAttribute("aria-expanded", String(open));
    (open ? nameInput : openSave).focus();
  }
  function updateStyleAction() {
    const name = styleName(nameInput.value);
    existingName = library.some((entry) => entry.name === name);
    saveStyle.textContent = existingName ? "更新风格" : "保存";
  }
  function refreshStyles() {
    library = p.readStyles() ?? [];
    stylePicker.replaceChildren();
    add(stylePicker, "option", "", library.length ? "我的风格 · 选择应用" : "我的风格 · 暂无").value = "";
    const counts=new Map(),seen=new Map();
    for(const {name} of library)counts.set(name,(counts.get(name)??0)+1);
    for(const [i,entry] of library.entries()){
      const {name}=entry,duplicate=counts.get(name)>1;
      const order=(seen.get(name)??0)+1;seen.set(name,order);
      entry.choice=duplicate?"#".repeat(styleNameLimit+1)+i:name;
      add(stylePicker,"option","",duplicate?name+" · "+order:name).value=entry.choice;
    }
    updateStyleAction();
  }
  stylePicker.onfocus = refreshStyles;
  stylePicker.onchange = () => {
    const entry = library.find((entry) => entry.choice === stylePicker.value);
    if (!entry) return;
    const { colors: palette, appearance: look, ...settings } = captureStyle(entry.settings);
    if(look)o.appearance=appearance({...o.appearance,...look});
    else leaveHostColors();
    Object.assign(o, settings);
    // Reapplying an untouched preset should not create a custom colour entry.
    if(o.colors[o.paper]||!sameRecord(trio(o),palette[o.paper]))Object.assign(o.colors,palette);
    stylePicker.value = "";
    p.commit();
    refresh();
    styleStatus.textContent = "已应用「" + entry.name + "」";
  };
  nameInput.oninput = () => {
    styleStatus.textContent = "";
    updateStyleAction();
  };
  let enteringName=false;
  nameInput.oncompositionstart=()=>{enteringName=true};
  nameInput.oncompositionend=()=>{enteringName=false};
  styleForm.onsubmit = (event) => {
    event.preventDefault();
    if(enteringName||event.isComposing||event.keyCode===229)return;
    const name = styleName(nameInput.value);
    if (!name) {
      styleStatus.textContent = "请输入风格名称。";
      nameInput.focus();
      return;
    }
    const result = p.saveStyle(name, existingName, library.find(entry=>entry.name===name));
    if (result !== "saved") {
      refreshStyles();
      styleStatus.textContent = result==="stale"?"风格已在别处更改，请核对后再保存。":
        result==="ambiguous"?"同名记录有冲突，原记录已保留。请换个名称。":
        result==="duplicate"?"此名称已存在，可以改名或更新风格。":"未能确认保存，请重试。";
      return;
    }
    refreshStyles();
    showStyleForm(false);
    styleStatus.textContent = "已保存「" + name + "」";
  };
  refreshStyles();
  const paperTools=add(colors,"details","tb-more tb-custom-paper");
  add(paperTools,"summary","","纸色与墨色");
  const darks = add(paperTools, "div", "tb-chips"), lights = add(paperTools, "div", "tb-lights");
  const chips = {};
  for (const key of marks) {
    const dark = luminance(papers[key][1])<.4;
    const b = click(dark ? darks : lights, "tb-chip", "", () => change("paper", key));
    b.dataset.paper = key;
    named(b, papers[key][0]);
    const sw = add(b, "span", "tb-swatch", dark ? "文" : "");
    add(b, "span", "tb-caption", papers[key][0]);
    chips[key] = { b, sw };
  }
  const lines = [];
  const tuning = add(paperTools, "div", "tb-tuning");
  for (const [i, label] of ["背景", "文字", "点缀"].entries()) {
    let apply = function(c, editing) {
      const next = displayColors(p,specimen,o).slice();
      if(next[i].toUpperCase()===c.toUpperCase())return;
      leaveHostColors();next[i] = c.toUpperCase();
      o.colors[o.paper] = next;
      refresh(editing);
      p.commit();
    };
    const r = row(tuning, label);
    const pick = picker(r, label + "颜色", apply);
    const range = add(r, "input", "tb-slider tb-tone");
    Object.assign(range, { type: "range", min: 0, max: 100, step: 0.25 });
    named(range, label + "明度");
    const code = colorCode(r, label + "色值", () => displayColors(p,specimen,o)[i], apply);
    let base = null;
    range.onpointerdown = () => base = displayColors(p,specimen,o)[i];
    range.oninput = () => {
      base = base || displayColors(p,specimen,o)[i];
      apply(recolor(base, Number(range.value) / 100), range);
    };
    range.onchange = range.onblur = () => {
      base = null;
      refresh();
    };
    lines.push({ code, pick, range });
  }
  const ratio = add(paperTools, "div", "tb-ratio");
  ratio.setAttribute("role", "status");
  const selects={};
  for(const [k,label,options] of [["face","中文",zh],["latin","西文",latin]]){
    const sel=selects[k]=add(row(type,label),"select","tb-fontpick");named(sel,label);
    for(const [id,[name]] of Object.entries(options))add(sel,"option","",name).value=id;
    sel.onchange=()=>change(k,sel.value);
  }
  const choices=add(type,"details","tb-more tb-font-pairs");
  const prompt=add(choices,"summary","","推荐搭配");
  const picked=add(prompt,"span","tb-pair-chosen");
  const list=add(choices,"div","tb-pair-list");
  const shortName=option=>option[0].replace(/ · 本机$/,"");
  const fontPairs=[
    ["打字稿","zhaohua","xtype"],
    ["旧书页","nanxi","american"],
    ["轻印","xc15","ttbase"],
    ["铅排","xc35","ttb"],
    ["浓墨","xc40","tte"],
    ["油印","realtype","gnu"],
    ["手印","youcha","cutive"],
    ["手札","kai","courier"],
    ["校样","noto","ptmono"]
  ].map(([label,face,latinId])=>{
    const names=shortName(zh[face])+" × "+shortName(latin[latinId]);
    const b=click(list,"tb-font-pair","",()=>{
      if(o.face===face&&o.latin===latinId)return;
      o.face=face;
      o.latin=latinId;
      refresh();
      p.commit();
    });
    named(b,label+"，"+names);
    const meta=add(b,"span","tb-pair-caption");
    add(meta,"span","tb-pair-title",label);
    add(meta,"span","tb-pair-names",names);
    const proof=add(b,"span","tb-pair-proof","雨落窗棂。 Paris, 1926.");
    proof.style.fontFamily=fontStack(face,latinId,true);
    proof.setAttribute("aria-hidden","true");
    return {b,label,face,latinId};
  });
  add(choices,"div","tb-footnote","仅更换字体。「本机」字体缺字时自动替补。");
  const hint=add(type,"div","tb-footnote","方正仿宋需本机安装，缺字时使用朱雀仿宋。");
  const texture=pages[3].panel;
  const lampPanel = add(pages[lightingTab].panel, "section", "tb-lamp-controls");
  named(lampPanel, "灯光");
  const lampHeader = add(lampPanel, "div", "tb-lamp-heading");
  const lampToggle = click(lampHeader, "tb-lamp-toggle", "", () => updateLamp("enabled", !o.lamp.enabled));
  lampToggle.setAttribute("role", "switch");
  named(lampToggle, "灯光开关");
  add(lampToggle, "span", "", "开灯");
  add(lampToggle, "i", "tb-switch");
  click(lampHeader, "tb-lamp-reset", "恢复默认", () => change("lamp", { ...lampDefaults, enabled: o.lamp.enabled }));
  const lamps=add(lampPanel,"div","tb-rays");
  lamps.setAttribute("role","group");
  named(lamps,"照射方式");
  const modeButtons=Object.entries(lampModes).map(([mode,name])=>{
    const b=click(lamps,"tb-ray-btn",name,()=>{
      o.lamp.enabled=true;
      updateLamp("mode",mode);
    });
    b.dataset.beam=mode;
    return {b,mode};
  });
  const lampSliders = Object.entries(lampRanges).map(([key, [label, min, max, unit]]) => {
    const r = row(lampPanel, label);
    r.classList.add("tb-lamp-slider-row");
    const input = add(r, "input", "tb-slider");
    Object.assign(input, { type: "range", min, max, step: 1 });
    named(input, "灯光" + label);
    const output = add(r, "output", "tb-n");
    input.oninput = () => updateLamp(key, Number(input.value));
    return { key, input, output, min, max, unit };
  });
  const lampColorRow = row(lampPanel, "灯色");
  lampColorRow.classList.add("tb-lamp-color-row");
  const lampColor = add(lampColorRow, "div", "tb-lamp-color");
  const applyLampColor = (color, editing) => updateLamp("color", color.toUpperCase(), editing);
  const lampPick = picker(lampColor, "灯光颜色", applyLampColor);
  const lampCode = colorCode(lampColor, "灯光色值", () => o.lamp.color, applyLampColor);
  const lightHelp=add(lampPanel,"div","tb-footnote tb-ray-hint");
  add(texture,"div","tb-footnote","墨色 100% 为原色。机械偏移按行生效。");
    const sliders = {};
  const props = { size: "字号", leading: "行距", gap: "段距", columns: "行宽", tracking: "字距" };
  const nudge=(k,step)=>{
    const [a,b]=ranges[k];
    change(k,Number(Math.max(a,Math.min(b,o[k]+step)).toFixed(2)));
  };
  const stepButtons={};
  let linesDemo;
  for (const [key, label] of Object.entries({...props,...effects})) {
    const r = row(key in effects?texture:type, label);
    const [min, max, step] = ranges[key];
    const space=key==="leading"||key==="gap";
    if(space){
      r.classList.add("tb-leading-row");
      if(key==="gap")r.classList.add("tb-gap-row");
      const less=click(r,"tb-spacing-step","−",()=>nudge(key,-step));
      named(less,"减小"+label);
      stepButtons[key]={less};
    }
    const input = add(r, "input", "tb-slider");
    Object.assign(input, { type: "range", min, max, step });
    named(input, label);
    if(space){
      const more=click(r,"tb-spacing-step","＋",()=>nudge(key,step));
      named(more,"增大"+label);
      stepButtons[key].more=more;
    }
    if(key==="gap"){
      linesDemo=add(type,"div","tb-leading-sample");
      named(linesDemo,"行距与段距预览");
      add(linesDemo,"div","","夜风。 Paris, 1926.");
      add(linesDemo,"div","","窗边的灯还亮着。");
      add(linesDemo,"div","tb-para-preview","天亮时，雪停了。");
    }
    const out = add(r, "output", "tb-n");
    input.oninput = input.onchange = () => {
      const next=Number(input.value);
      if(Number.isFinite(next)&&next!==o[key])change(key,next);
    };
    sliders[key] = { input, out, min, max };
  }
  const amount=row(texture,"玻璃浓度");
  amount.classList.add("tb-glass-level");
  const glassInput=add(amount,"input","tb-slider");
  Object.assign(glassInput,{type:"range",min:0,max:100,step:1});
  named(glassInput,"玻璃浓度");
  const glassOutput=add(amount,"output","tb-n");
  glassInput.oninput=()=>change("glassTint",glassInput.valueAsNumber);
  add(texture,"div","tb-footnote","向左更通透，向右更浓。只改变浮动工具的底色。");
  add(type, "div", "tb-footnote", "前两行看行距，第三行另起一段。段距也适用于空一行分段的正文。");
  const toggles = {};
  for (const [k, name, note] of [

    ["quiet","隐去工具","落笔后隐去工具，靠近或轻触上下边缘唤回。"],
    ["follow", "当前行居中", "写到页面偏下时，当前行回到中间。"],
    ["focus", "聚焦当前段", "落笔时淡化远处段落，停笔、翻页时恢复。"],
    ["indent", "段首缩进", "中文段首空两字，原稿不变。"]
  ]) {
    const t = click(writing, "tb-option", "", () => change(k, !o[k]));
    t.setAttribute("role", "switch");
    named(t, name);
    const left = add(t, "span", "tb-choice");
    add(left, "span", "", name);
    add(left, "small", "", note);
    add(t, "i", "tb-switch");
    toggles[k] = t;
  }
  add(writing, "div", "tb-footnote", p.preview ? "向上翻阅后，点「回到落笔处」继续。试写页不保存正文，关闭前请导出。" : "回看上文后，点页脚的「回到落笔处」续写。");
  const syncAppearance=appearanceControls(pages[lookTab].panel,p,{add,click,named,state,refresh});
  const hostNote=add(colors,"div","tb-footnote","当前使用 Obsidian 配色。换纸、选用个人风格或调色，将恢复独立稿纸。");
  const actions = add(wrap, "div", "tb-actions");
  const reset = click(actions, "tb-reset", "还原此配色", () => {
    if(at===lookTab)o.appearance={...appearanceDefaults};
    else if(at===3)Object.assign(o,blank);
    else if(at===0){leaveHostColors();delete o.colors[o.paper]}
    else {
      const source = defaults(p.mobile);
      for (const key of at === 1 ? [...Object.keys(props), "face","latin"] : Object.keys(toggles)) o[key] = source[key];
    }
    refresh();
    p.commit();
  });
  const saveLook=click(actions,"tb-look-save","保存这套搭配",()=>{
    pages[0].tab.click();
    if(styleForm.hidden)openSave.click();
    else nameInput.focus();
    nameInput.scrollIntoView?.({block:"nearest"});
  });
  named(saveLook,"保存这套搭配");
  function change(k, v) {
    if(k==="paper")leaveHostColors();
    o[k] = v;
    refresh();
    p.commit();
  }
  function updateLamp(key, value, editing) {
    o.lamp[key] = value;
    refresh(editing);
    p.commit();
  }
  const syncPage=setupSegments(nav),syncRays=setupSegments(lamps);
  function refresh(editing) {
    setMaterial(wrap,o.appearance);
    syncAppearance();
    hostNote.hidden=o.appearance?.mode!=="host";
    dress(specimen, o,p);
    const amount=o.glassTint??42;
    glassInput.value=amount;
    glassInput.style.setProperty("--tb-pct",amount+"%");
    glassOutput.textContent=amount+"%";
    glassInput.setAttribute("aria-valuetext",amount+"%");
    const parent=host.closest?.(".tb-dialog");
    if(parent){setMaterial(parent,o.appearance);glassLevel(parent,amount)}
    lampToggle.setAttribute("aria-checked", String(o.lamp.enabled));
    for (const {b,mode} of modeButtons)state(b,o.lamp.mode===mode);
    lightHelp.textContent=lampDescriptions[o.lamp.mode]+"「环境」调整纸面底光。";
    lampPick.disabled = lampCode.disabled = !o.lamp.enabled;
    for (const { key, input, output, min, max, unit } of lampSliders) {
      const value = o.lamp[key];
      input.disabled = !o.lamp.enabled;
      input.value = value;
      input.style.setProperty("--tb-pct", 100 * (value - min) / (max - min) + "%");
      output.textContent = (key === "angle" && value > 0 ? "+" : "") + value + unit;
      input.setAttribute("aria-valuetext", output.textContent);
    }
    if (lampCode !== editing) lampCode.value = o.lamp.color;
    if (lampPick.value.toUpperCase() !== o.lamp.color) lampPick.value = o.lamp.color;
    pages.forEach(({ tab, panel }, i) => {
      state(tab, i === at);
      panel.hidden = i !== at;
    });
    syncPage();syncRays();
    reset.hidden = at === lightingTab;
    reset.textContent = ["还原此配色", "还原排版", "还原书写设置", "关闭纸墨效果"][at] ?? "";
    for (const [key, { b, sw }] of Object.entries(chips)) {
      const [bg, fg, mark] = trio(o, key);
      state(b, key === o.paper);
      sw.style.backgroundColor = bg;
      sw.style.color = fg;
      sw.style.setProperty("--chip-ink", mark);
    }
    const v = displayColors(p,specimen,o);
    lines.forEach(({ code, pick, range }, i) => {
      if (code !== editing) code.value = v[i].toUpperCase();
      if (pick.value.toUpperCase() !== v[i].toUpperCase()) pick.value = v[i];
      if (range !== editing) range.value = lightness(v[i]) * 100;
      range.style.setProperty("--tb-grad", "linear-gradient(to right,#08090A," + recolor(v[i], 0.5) + ",#f1f1ee)");
      range.setAttribute("aria-valuetext", Math.round(range.value) + "%");
    });
    const visibleInk = blend(v[0], v[1], .63 + .0037 * o.density);
    const illuminated = specimen.classList.contains("tb-lamp-on");
    const surface = illuminated ? specimen.style.getPropertyValue("--tb-lamp-surface") : v[0];
    const litPaper = illuminated
      ? blend(surface, hex(specimen.style.getPropertyValue("--tb-lamp-rgb").split(" ").map(Number)),
          Number(specimen.style.getPropertyValue("--tb-lamp-power")))
      : surface;
    // A stroke can disappear between the bright spot and the unlit paper.
    const low=luminance(surface),high=luminance(litPaper);
    const leastContrast=color=>{
      const value=luminance(color);
      return (value-low)*(value-high)<=0 ? 1 : Math.min(contrast(surface,color),contrast(litPaper,color));
    };
    const c = leastContrast(visibleInk);
    const a = leastContrast(v[2]);
    ratio.classList.toggle("tb-warn", c < 4.5 || a < 2.4);
    ratio.textContent = "文字对比度 " + c.toFixed(1) + " ∶ 1" + (c < 4.5 ? "　文字与纸色接近，请拉开明度差" : a < 2.4 ? "　光标与背景接近" : "");
    for(const k in selects)selects[k].value=o[k];
    hint.hidden=o.face!=="fz";
    let match="";
    for(const {b,label,face,latinId} of fontPairs){
      const active=face===o.face&&latinId===o.latin;
      state(b,active);
      if(active)match=label;
    }
    if(picked.textContent!==match)picked.textContent=match;
    for(const {b,paper} of themeButtons){
      const [page,ink,tone]=trio(o,paper);
      b.style.setProperty("--tb-sample-bg",page);
      b.style.setProperty("--tb-sample-ink",ink);
      b.style.setProperty("--tb-sample-tone",tone);
      state(b,paper===o.paper);
    }
    const chosenRoom=Object.hasOwn(pressRooms,o.paper);
    const shelfText=chosenRoom?papers[o.paper][0]:pressStyles.length+" 款";
    if(shelfChoice.textContent!==shelfText)shelfChoice.textContent=shelfText;
    if(chosenRoom)pressShelf.dataset.selected="true";else delete pressShelf.dataset.selected;
    moreThemes.querySelector("summary").textContent=!chosenRoom&&themeButtons.slice(2).some(t=>t.paper===o.paper)?"更多风格 · "+papers[o.paper][0]:"更多风格";
    paperTools.querySelector("summary").textContent=marks.includes(o.paper)?"纸色与墨色 · "+papers[o.paper][0]:"纸色与墨色";
    reset.hidden=at===lightingTab || (at===0&&(!o.colors[o.paper]||o.appearance?.mode==="host"));
    saveLook.hidden=at!==lookTab;
    if(at===lookTab)reset.textContent="还原界面设置";
    for (const [k, { input, out, min, max }] of Object.entries(sliders)) {
      input.value = o[k];
      input.style.setProperty("--tb-pct", 100 * (o[k] - min) / (max - min) + "%");
      out.textContent = k in effects ? o[k]+"%" : k === "size" ? o[k] + " px" : k === "columns" ? o[k] + " 字" : k === "leading" ? o[k].toFixed(2) + " 倍" : k === "tracking" ? Number((o[k] * 100).toFixed(1)) + "%" : o[k].toFixed(2) + " 字";
      input.setAttribute("aria-valuetext", out.textContent);
    }
    for(const [key,{less,more}] of Object.entries(stepButtons)){
      less.disabled=o[key]<=ranges[key][0];
      more.disabled=o[key]>=ranges[key][1];
    }
    linesDemo.classList.toggle("tb-sample-indent",o.indent);
    linesDemo.style.setProperty("--tb-demo-gap",o.gap+"em");
    linesDemo.style.setProperty("--tb-demo-leading",o.leading);
    linesDemo.style.fontFamily=specimen.style.getPropertyValue("--tb-font");
    for (const [key, b] of Object.entries(toggles)) b.setAttribute("aria-checked", String(o[key]));
  }
  wrap.tbSync=()=>{if(!wrap.contains(d.activeElement))refresh()};
  refresh();
  return actions;
}

// night/main.js
var ROOT = ".markdown-source-view.mod-cm6";
var labels = { focus: "聚焦当前段", follow: "当前行居中" };
var icons = { focus: "scan-line", follow: "align-vertical-justify-center" };
var storageKey = "typebar.local.preferences.2";
var legacyKey = "typebar.local.preferences.1";
var localEdits = ["input", "delete", "move", "undo", "redo"];
var metrics = (o) => [o.face,o.latin, o.size, o.leading, o.columns, o.tracking, o.gap, o.indent, o.follow].join("/");
function activeRoot(view) {
  const root = view.dom.closest(ROOT + ".tb-writing");
  return root && root.querySelector(".cm-editor") === view.dom ? root : null;
}
var proseStart = /^[\u3400-\u9fff\u300c\u300e\u201c\u2018\u300a\uff08\u2026\u2014]/;
// Only ordinary manuscript paragraphs participate. A blank Markdown
// separator receives the gap itself. Extra empty lines keep their full height.
// Headings, lists, blockquotes, tables, code, metadata, and embeds keep native
// block spacing. Lines in a wrapped paragraph never create extra separators.
const structuralStart=/^(?: {4}|\t| {0,3}(?:#{1,6}(?:\s|$)|>|-{3,}\s*$|(?:\*\s*){3,}$|(?:_\s*){3,}$|={3,}\s*$|(?:[-+*]|\d+[.)])(?:\s|$)|[~\x60]{3}|\$\$|:::+|!\[|<[/!A-Za-z]|\[\^[^\]]+\]:|\|))/;
const manuscriptGap=import_view2.Decoration.line({class:"tb-spaced"});
const paragraphBreak=import_view2.Decoration.line({class:"tb-para-break"});
function paragraphType(text) {
  if(!text.trim())return 0;
  if(structuralStart.test(text) || text.includes("|") && (text.endsWith("|")||text.indexOf("|")!==text.lastIndexOf("|")))return -1;
  return 1;
}
function paragraphMarks(doc) {
  let prev=-1,now=-1,next=-1,number=0;
  const check=n=>n<1||n>doc.lines?-1:paragraphType(doc.line(n).text);
  return line=>{
    const n=line.number;
    if(number===n-1 && number){prev=now;now=next}
    else {prev=check(n-1);now=paragraphType(line.text)}
    number=n;next=check(n+1);
    if(next!==1||now===-1)return null;
    if(now===1)return manuscriptGap;
    if(prev===1)return paragraphBreak;
    // Only the last line of an empty run looks backwards. Cap lookups in
    // very large runs to keep navigation through long manuscripts responsive.
    if(prev===0)for(let i=n-2;i>0&&i>=n-64;i--){
      const type=check(i);
      if(type!==0)return type===1?paragraphBreak:null;
    }
    return null;
  };
}

var lineMarks = [
  [null, import_view2.Decoration.line({ class: "tb-current" })],
  [import_view2.Decoration.line({ class: "tb-prose" }), import_view2.Decoration.line({ class: "tb-prose tb-current" })],
  [import_view2.Decoration.line({ class: "tb-prose tb-spaced" }), import_view2.Decoration.line({ class: "tb-prose tb-spaced tb-current" })]
];
const focusMarks=["tb-prose","tb-prose tb-spaced"].map(c=>["tb-near","tb-mid"].map(s=>import_view2.Decoration.line({class:c+" "+s})));
// Typebar companions. Only externally supplied content is a caret coordinate and
// the type of an edit. No transaction is created here and no note text is saved.
const TypebarMates=(()=>{
  "use strict";
  const drawings={"round": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 25 25\" class=\"tbk-round\" shape-rendering=\"crispEdges\" aria-hidden=\"true\"><path fill=\"#e1c9a0\" d=\"M0 15h1v1h-1zM0 16h1v1h-1zM0 17h1v1h-1zM0 18h1v1h-1zM1 14h1v1h-1zM1 15h1v1h-1zM1 16h1v1h-1zM1 17h1v1h-1zM1 18h1v1h-1zM1 19h1v1h-1zM2 15h1v1h-1zM2 16h1v1h-1zM2 17h1v1h-1zM2 18h1v1h-1zM2 19h1v1h-1zM2 20h1v1h-1zM3 14h1v1h-1zM3 15h1v1h-1zM3 16h1v1h-1zM3 17h1v1h-1zM3 18h1v1h-1zM3 19h1v1h-1zM3 20h1v1h-1zM4 12h1v1h-1zM4 13h1v1h-1zM4 14h1v1h-1zM4 15h1v1h-1zM4 16h1v1h-1zM4 17h1v1h-1zM4 18h1v1h-1zM4 19h1v1h-1zM4 20h1v1h-1zM4 21h1v1h-1zM5 10h1v1h-1zM5 11h1v1h-1zM5 12h1v1h-1zM5 13h1v1h-1zM5 14h1v1h-1zM5 15h1v1h-1zM5 16h1v1h-1zM5 17h1v1h-1zM5 18h1v1h-1zM5 19h1v1h-1zM5 20h1v1h-1zM5 21h1v1h-1zM5 22h1v1h-1zM5 23h1v1h-1zM6 4h1v1h-1zM6 5h1v1h-1zM6 6h1v1h-1zM6 7h1v1h-1zM6 8h1v1h-1zM6 9h1v1h-1zM6 10h1v1h-1zM6 11h1v1h-1zM6 12h1v1h-1zM6 13h1v1h-1zM6 14h1v1h-1zM6 15h1v1h-1zM6 16h1v1h-1zM6 17h1v1h-1zM6 18h1v1h-1zM6 19h1v1h-1zM6 20h1v1h-1zM6 21h1v1h-1zM6 22h1v1h-1zM6 23h1v1h-1zM6 24h1v1h-1zM7 3h1v1h-1zM7 4h1v1h-1zM7 5h1v1h-1zM7 6h1v1h-1zM7 7h1v1h-1zM7 8h1v1h-1zM7 9h1v1h-1zM7 10h1v1h-1zM7 11h1v1h-1zM7 12h1v1h-1zM7 13h1v1h-1zM7 14h1v1h-1zM7 15h1v1h-1zM7 16h1v1h-1zM7 17h1v1h-1zM7 18h1v1h-1zM7 19h1v1h-1zM7 20h1v1h-1zM7 21h1v1h-1zM7 22h1v1h-1zM7 23h1v1h-1zM7 24h1v1h-1zM8 2h1v1h-1zM8 3h1v1h-1zM8 4h1v1h-1zM8 5h1v1h-1zM8 6h1v1h-1zM8 7h1v1h-1zM8 8h1v1h-1zM8 9h1v1h-1zM8 10h1v1h-1zM8 11h1v1h-1zM8 12h1v1h-1zM8 13h1v1h-1zM8 14h1v1h-1zM8 15h1v1h-1zM8 16h1v1h-1zM8 17h1v1h-1zM8 18h1v1h-1zM8 19h1v1h-1zM8 20h1v1h-1zM8 21h1v1h-1zM8 22h1v1h-1zM8 23h1v1h-1zM8 24h1v1h-1zM9 1h1v1h-1zM9 2h1v1h-1zM9 3h1v1h-1zM9 4h1v1h-1zM9 5h1v1h-1zM9 6h1v1h-1zM9 7h1v1h-1zM9 8h1v1h-1zM9 9h1v1h-1zM9 10h1v1h-1zM9 11h1v1h-1zM9 12h1v1h-1zM9 13h1v1h-1zM9 14h1v1h-1zM9 15h1v1h-1zM9 16h1v1h-1zM9 17h1v1h-1zM9 18h1v1h-1zM9 19h1v1h-1zM9 20h1v1h-1zM9 21h1v1h-1zM9 22h1v1h-1zM9 23h1v1h-1zM9 24h1v1h-1zM10 1h1v1h-1zM10 2h1v1h-1zM10 3h1v1h-1zM10 4h1v1h-1zM10 5h1v1h-1zM10 6h1v1h-1zM10 7h1v1h-1zM10 8h1v1h-1zM10 9h1v1h-1zM10 10h1v1h-1zM10 11h1v1h-1zM10 12h1v1h-1zM10 13h1v1h-1zM10 14h1v1h-1zM10 15h1v1h-1zM10 16h1v1h-1zM10 17h1v1h-1zM10 18h1v1h-1zM10 19h1v1h-1zM10 20h1v1h-1zM10 21h1v1h-1zM10 22h1v1h-1zM10 23h1v1h-1zM10 24h1v1h-1zM11 0h1v1h-1zM11 1h1v1h-1zM11 2h1v1h-1zM11 3h1v1h-1zM11 4h1v1h-1zM11 5h1v1h-1zM11 6h1v1h-1zM11 7h1v1h-1zM11 8h1v1h-1zM11 9h1v1h-1zM11 10h1v1h-1zM11 11h1v1h-1zM11 12h1v1h-1zM11 13h1v1h-1zM11 14h1v1h-1zM11 15h1v1h-1zM11 16h1v1h-1zM11 17h1v1h-1zM11 18h1v1h-1zM11 19h1v1h-1zM11 20h1v1h-1zM11 21h1v1h-1zM11 22h1v1h-1zM11 23h1v1h-1zM11 24h1v1h-1zM12 0h1v1h-1zM12 1h1v1h-1zM12 2h1v1h-1zM12 3h1v1h-1zM12 4h1v1h-1zM12 5h1v1h-1zM12 6h1v1h-1zM12 7h1v1h-1zM12 8h1v1h-1zM12 9h1v1h-1zM12 10h1v1h-1zM12 11h1v1h-1zM12 12h1v1h-1zM12 13h1v1h-1zM12 14h1v1h-1zM12 15h1v1h-1zM12 16h1v1h-1zM12 17h1v1h-1zM12 18h1v1h-1zM12 19h1v1h-1zM12 20h1v1h-1zM12 21h1v1h-1zM12 22h1v1h-1zM12 23h1v1h-1zM12 24h1v1h-1zM13 0h1v1h-1zM13 1h1v1h-1zM13 2h1v1h-1zM13 3h1v1h-1zM13 4h1v1h-1zM13 5h1v1h-1zM13 6h1v1h-1zM13 7h1v1h-1zM13 8h1v1h-1zM13 9h1v1h-1zM13 10h1v1h-1zM13 11h1v1h-1zM13 12h1v1h-1zM13 13h1v1h-1zM13 14h1v1h-1zM13 15h1v1h-1zM13 16h1v1h-1zM13 17h1v1h-1zM13 18h1v1h-1zM13 19h1v1h-1zM13 20h1v1h-1zM13 21h1v1h-1zM13 22h1v1h-1zM13 23h1v1h-1zM13 24h1v1h-1zM14 0h1v1h-1zM14 1h1v1h-1zM14 2h1v1h-1zM14 3h1v1h-1zM14 4h1v1h-1zM14 5h1v1h-1zM14 6h1v1h-1zM14 7h1v1h-1zM14 8h1v1h-1zM14 9h1v1h-1zM14 10h1v1h-1zM14 11h1v1h-1zM14 12h1v1h-1zM14 13h1v1h-1zM14 14h1v1h-1zM14 15h1v1h-1zM14 16h1v1h-1zM14 17h1v1h-1zM14 18h1v1h-1zM14 19h1v1h-1zM14 20h1v1h-1zM14 21h1v1h-1zM14 22h1v1h-1zM14 23h1v1h-1zM14 24h1v1h-1zM15 0h1v1h-1zM15 1h1v1h-1zM15 2h1v1h-1zM15 3h1v1h-1zM15 4h1v1h-1zM15 5h1v1h-1zM15 6h1v1h-1zM15 7h1v1h-1zM15 8h1v1h-1zM15 9h1v1h-1zM15 10h1v1h-1zM15 11h1v1h-1zM15 12h1v1h-1zM15 13h1v1h-1zM15 14h1v1h-1zM15 15h1v1h-1zM15 16h1v1h-1zM15 17h1v1h-1zM15 18h1v1h-1zM15 19h1v1h-1zM15 20h1v1h-1zM15 21h1v1h-1zM15 22h1v1h-1zM15 23h1v1h-1zM15 24h1v1h-1zM16 0h1v1h-1zM16 1h1v1h-1zM16 2h1v1h-1zM16 3h1v1h-1zM16 4h1v1h-1zM16 5h1v1h-1zM16 6h1v1h-1zM16 7h1v1h-1zM16 8h1v1h-1zM16 9h1v1h-1zM16 10h1v1h-1zM16 11h1v1h-1zM16 12h1v1h-1zM16 13h1v1h-1zM16 14h1v1h-1zM16 15h1v1h-1zM16 16h1v1h-1zM16 17h1v1h-1zM16 18h1v1h-1zM16 19h1v1h-1zM16 21h1v1h-1zM16 22h1v1h-1zM16 23h1v1h-1zM16 24h1v1h-1zM17 0h1v1h-1zM17 1h1v1h-1zM17 2h1v1h-1zM17 3h1v1h-1zM17 4h1v1h-1zM17 5h1v1h-1zM17 6h1v1h-1zM17 7h1v1h-1zM17 8h1v1h-1zM17 9h1v1h-1zM17 10h1v1h-1zM17 11h1v1h-1zM17 12h1v1h-1zM17 13h1v1h-1zM17 14h1v1h-1zM17 15h1v1h-1zM17 16h1v1h-1zM17 17h1v1h-1zM17 18h1v1h-1zM17 21h1v1h-1zM17 22h1v1h-1zM17 23h1v1h-1zM17 24h1v1h-1zM18 1h1v1h-1zM18 2h1v1h-1zM18 3h1v1h-1zM18 4h1v1h-1zM18 5h1v1h-1zM18 6h1v1h-1zM18 7h1v1h-1zM18 8h1v1h-1zM18 9h1v1h-1zM18 10h1v1h-1zM18 11h1v1h-1zM18 12h1v1h-1zM18 13h1v1h-1zM18 14h1v1h-1zM18 15h1v1h-1zM18 16h1v1h-1zM18 17h1v1h-1zM18 22h1v1h-1zM18 23h1v1h-1zM19 1h1v1h-1zM19 2h1v1h-1zM19 3h1v1h-1zM19 4h1v1h-1zM19 5h1v1h-1zM19 6h1v1h-1zM19 7h1v1h-1zM19 8h1v1h-1zM19 9h1v1h-1zM19 10h1v1h-1zM19 11h1v1h-1zM19 12h1v1h-1zM19 13h1v1h-1zM19 14h1v1h-1zM19 15h1v1h-1zM20 2h1v1h-1zM20 3h1v1h-1zM20 4h1v1h-1zM20 5h1v1h-1zM20 6h1v1h-1zM20 7h1v1h-1zM20 8h1v1h-1zM20 9h1v1h-1zM20 10h1v1h-1zM20 11h1v1h-1zM20 12h1v1h-1zM20 13h1v1h-1zM21 2h1v1h-1zM21 3h1v1h-1zM21 4h1v1h-1zM21 5h1v1h-1zM21 6h1v1h-1zM21 7h1v1h-1zM21 8h1v1h-1zM21 9h1v1h-1zM21 10h1v1h-1zM21 11h1v1h-1zM21 12h1v1h-1zM22 3h1v1h-1zM22 4h1v1h-1zM22 5h1v1h-1zM22 6h1v1h-1zM22 7h1v1h-1zM22 8h1v1h-1zM22 9h1v1h-1zM22 10h1v1h-1zM23 4h1v1h-1zM23 5h1v1h-1zM23 6h1v1h-1zM23 7h1v1h-1zM23 8h1v1h-1zM23 9h1v1h-1z\"/><path fill=\"#ffffe7\" d=\"M12 6h1v1H12zM16 10h1v1H16zM19 10h1v1H19zM10 22h2v1H10zM15 22h2v1H15z\"/><path fill=\"#263532\" d=\"M11 1h7v1H11zM9 2h2v1H9zM18 2h2v1H18zM8 3h1v1H8zM20 3h2v1H20zM7 4h1v1H7zM22 4h1v1H22zM7 5h1v1H7zM22 5h1v1H22zM7 6h1v1H7zM13 6h2v1H13zM20 6h1v1H20zM22 6h1v1H22zM7 7h1v1H7zM12 7h3v1H12zM22 7h1v1H22zM7 8h1v1H7zM12 8h3v1H12zM22 8h1v1H22zM7 9h1v1H7zM16 9h7v1H16zM6 10h1v1H6zM13 10h3v1H13zM17 10h2v1H17zM20 10h2v1H20zM6 11h1v1H6zM14 11h7v1H14zM5 12h1v1H5zM20 12h1v1H20zM5 13h1v1H5zM15 13h5v1H15zM4 14h1v1H4zM16 14h1v1H16zM1 15h1v1H1zM4 15h1v1H4zM14 15h1v1H14zM17 15h2v1H17zM1 16h1v1H1zM3 16h1v1H3zM14 16h4v1H14zM1 17h1v1H1zM17 17h1v1H17zM1 18h1v1H1zM16 18h1v1H16zM2 19h1v1H2zM15 19h1v1H15zM4 20h2v1H4zM10 20h1v1H10zM13 20h2v1H13zM6 21h1v1H6zM10 21h2v1H10zM14 21h2v1H14zM6 22h1v1H6zM12 22h1v1H12zM17 22h1v1H17zM6 23h12v1H6z\"/><path fill=\"#548d73\" d=\"M9 6h1v1H9zM8 9h1v1H8zM7 10h2v1H7zM7 11h1v1H7zM6 12h1v1H6zM6 13h1v1H6zM6 14h1v1H6zM5 15h1v1H5zM4 16h1v1H4zM2 18h1v1H2zM3 19h2v1H3zM10 19h2v1H10zM6 20h1v1H6zM11 20h1v1H11zM7 21h1v1H7z\"/><path fill=\"#97c896\" d=\"M10 3h9v1H10zM8 4h14v1H8zM8 5h14v1H8zM8 6h1v1H8zM10 6h2v1H10zM15 6h5v1H15zM21 6h1v1H21zM8 7h4v1H8zM15 7h7v1H15zM8 8h2v1H8zM15 8h7v1H15zM9 9h7v1H9zM9 10h4v1H9zM8 11h6v1H8zM7 12h8v1H7zM7 13h6v1H7zM5 14h1v1H5zM7 14h9v1H7zM6 15h8v1H6zM2 16h1v1H2zM5 16h7v1H5zM2 17h10v1H2zM3 18h9v1H3zM5 19h5v1H5zM7 20h3v1H7zM12 20h1v1H12zM8 21h2v1H8zM12 21h2v1H12zM7 22h3v1H7zM13 22h2v1H13z\"/><path fill=\"#e59a67\" d=\"\"/><path fill=\"#c3ddaa\" d=\"M11 2h7v1H11zM9 3h1v1H9zM19 3h1v1H19z\"/><path fill=\"#edab81\" d=\"M10 8h2v1H10z\"/><path fill=\"#e4c694\" d=\"M12 19h3v1H12z\"/><path fill=\"#ffebbc\" d=\"M15 12h5v1H15zM13 13h2v1H13zM15 15h2v1H15zM12 16h2v1H12zM12 17h5v1H12zM12 18h4v1H12z\"/></svg>", "cat": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" class=\"tbk-cat\" shape-rendering=\"crispEdges\" aria-hidden=\"true\" focusable=\"false\">\n  <g class=\"tbk-cat-pose\">\n    <g class=\"tbk-cat-tail\">\n      <path fill=\"#d7bc96\" d=\"M1 13h2v1h1v2H3v2h1v2h1v1h4v2H3v-1H2v-1H1v-2H0v-5h1z\"/>\n      <path fill=\"#15161e\" d=\"M1 14h2v1H2v3h1v2h1v1h5v1H3v-1H2v-2H1z\"/>\n      <path fill=\"#42404c\" d=\"M1 14h1v1H1zM2 19h1v1H2z\"/>\n    </g>\n    <path fill=\"#d7bc96\" d=\"M8 13h10v2h1v4h1v1h1v3h-1v1h-5v-1h-1v1H6v-1H5v-6h1v-2h2z\"/>\n    <path fill=\"#101117\" d=\"M8 14h10v5h1v1h1v3H6v-6h1v-1h1z\"/>\n    <path fill=\"#262733\" d=\"M8 15h3v6H6v-3h1v-2h1z\"/>\n    <path fill=\"#41404c\" d=\"M7 16h2v1H7zM6 17h1v2H6z\"/>\n    <path fill=\"#14151d\" d=\"M7 18h3v1h1v3H9v-3H7z\"/>\n    <path fill=\"#30303d\" d=\"M11 16h5v1h1v3h-1v2h-4v-2h-1z\"/>\n    <path fill=\"#171820\" d=\"M14 19h1v4h-1zM17 17h1v4h-1z\"/>\n    <path fill=\"#464550\" d=\"M6 21h3v1H6zM16 21h3v1h-3z\"/>\n    <g class=\"tbk-cat-paw\">\n      <path fill=\"#11121a\" d=\"M11 20h3v3h-4v-2h1z\"/>\n      <path fill=\"#52505a\" d=\"M11 21h3v1h-3z\"/>\n    </g>\n    <g class=\"tbk-cat-collar\">\n      <path fill=\"#b95739\" d=\"M9 14h9v2h-8v-1H9z\"/>\n      <path fill=\"#e48750\" d=\"M11 15h6v1h-6z\"/>\n      <path fill=\"#ca802e\" d=\"M13 16h3v2h-1v1h-1v-1h-1z\"/>\n      <path fill=\"#ffca66\" d=\"M13 16h3v1h-3zM13 17h1v1h-1z\"/>\n      <path fill=\"#ffebbf\" d=\"M13 16h1v1h-1z\"/>\n    </g>\n    <g class=\"tbk-cat-head\">\n      <g class=\"tbk-cat-ear-near\">\n        <path fill=\"#f4d7ac\" d=\"M6 0h2v1h1v1h1v1h1v1h1v3H5V1h1z\"/>\n        <path fill=\"#15161e\" d=\"M6 1h2v1h1v1h1v1h1v3H6z\"/>\n        <path fill=\"#b76851\" d=\"M7 3h1v1h1v1H8v1H7z\"/>\n        <path fill=\"#f3ab77\" d=\"M7 3h1v1H7z\"/>\n      </g>\n      <g class=\"tbk-cat-ear-far\">\n        <path fill=\"#f4d7ac\" d=\"M20 0h2v7h-6V4h1V3h1V2h1V1h1z\"/>\n        <path fill=\"#15161e\" d=\"M20 1h1v6h-4V4h1V3h1V2h1z\"/>\n        <path fill=\"#c77d60\" d=\"M20 3v2h-2V4h1V3z\"/>\n      </g>\n      <path fill=\"#ecd1a5\" d=\"M10 3h8v1h-8zM5 6h17v1h1v6h-1v1h-2v1H8v-1H6v-1H5v-1H4V7h1z\"/>\n      <path fill=\"#181922\" d=\"M10 4h8v1h1v1h2v1h1v6h-2v1H8v-1H6v-1H5V7h1V6h2V5h2z\"/>\n      <path fill=\"#101117\" d=\"M9 14h10v1H9z\"/>\n      <path fill=\"#11121a\" d=\"M6 10h1v2h2v1h10v-1h2v-1h1v2h-2v1H8v-1H6z\"/>\n      <path fill=\"#313240\" d=\"M10 4h6v1h-5v1H9v1H7v1H6V7h1V6h1V5h2z\"/>\n      <path fill=\"#504e56\" d=\"M9 5h2v1H9zM7 6h1v1H7z\"/>\n      <g class=\"tbk-cat-eyes\">\n        <path fill=\"#f4a93d\" d=\"M10 7h3v1h1v2h-1v1h-3v-1H9V8h1zM17 7h3v1h1v2h-1v1h-3v-1h-1V8h1z\"/>\n        <path fill=\"#ffd775\" d=\"M9 8h3v2H9zM16 8h3v2h-3z\"/>\n        <g class=\"tbk-cat-gaze\">\n          <path fill=\"#15141b\" d=\"M12 8h1v2h-1zM19 8h1v2h-1z\"/>\n          <path fill=\"#fff2d7\" d=\"M11 8h1v1h-1zM18 8h1v1h-1z\"/>\n        </g>\n      </g>\n      <path class=\"tbk-cat-lids\" opacity=\"0\" fill=\"#edba72\" d=\"M9 9h1v1h3V9h1v1h-1v1h-3v-1H9zM16 9h1v1h3V9h1v1h-1v1h-3v-1h-1z\"/>\n      <path fill=\"#f2a278\" d=\"M14 11h2v1h-2z\"/>\n      <path fill=\"#8c7368\" d=\"M13 12h1v1h-1zM16 12h1v1h-1z\"/>\n      <g class=\"tbk-cat-whiskers\" fill=\"#c79c6d\">\n        <path d=\"M2 8h3v1H2zM5 9h3v1H5zM3 12h2v-1h3v1H5v1H3z\"/>\n        <path d=\"M21 9h2V8h1v1h-1v1h-2zM21 11h2v1h1v1h-1v-1h-2z\"/>\n      </g>\n    </g>\n  </g>\n  <path class=\"tbk-cat-dream\" opacity=\"0\" fill=\"#f9c679\" d=\"M0 3h4v2H3v1H2v1h2v1H0V6h1V5h1V4H0z\"/>\n</svg>\n"};
  const dogDrawings = {"pekingese":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAACx0lEQVR4AbSVy2tTQRTGv2ZjycLaUjRKwEc3DehGCRRxIVHBpaC4EQqiuKj/gKi48bHRbfsHFAoq6lJc1FRQRIm4UWzBN0SNUit1EXQV7+9wz3Vyb5J209Azc17zfefMzJ3mtMa/FQnmZ6da3WQ1tfUkAHjhzm3ll+ZNigMtm7HxE1+JpCsBi3/Xqtpd2WUYQ9tH22b8qyHpSODghZHNbaD5TQWzw8FJWOMSxjMEJD2YmtbTWl2N999E5UsfF4TUnz2y2QHoYsvWYUGCsA4Bw3PaCAiQQHBvuaivnxcTwKMXn+jstcdiJo6gX771Tlery/r04w8uE7YWLIyEAEcanAS6AKj+a1HTl0oq5FtGgg8dH7GZ139JlxdmRjQkBJGe/FG5G34O2IOHzuvFl5+oArTR7BM+c8QDHcWqTRmChx/+t2oZ0XD3yj4VB4dV3jMeWTJwFEjwETuxcx2ujGQIMhmxA5JYtQlQU6LhQmUgGiWKO7Cj33QfehJwSzgDT56bOW2dYFM9JJMnRzC7SlcCwFnlZ8B1xYbk+eQRvb1/TumuTo1t0LaN/eLqKv5lCEiKY5nJPzTI+C7ojgvBFeX2sIDCvChsI+CK8s54EgHkZfVV8rE5OP5Qx0YgAhy9OVRS6eBEH3rOwVkEM+2RCDg6Pqptfm8IcZ0uiJHDttAFa0JwI2BAeAaYqYTW0QEACMGmiOLYflT7wskjHxJzdhhytFJftm5EBSTzDjE7cLiOLkKbPEhCX6jbGUBCa2GARW9m5xIX1afBk2APxQiIQzJ67LjWlys6PDFu/wdCEsAhIZdz8O3B7iUJAUmQIOgAMLNddAIo54R+72bNnnPfHi5F+gayFmkjwIFAQie+kMPmqQaYrsjhWcAPCTb57ABrsV06EniQQweQ+fqNM7Z1gBDHxu9xfGlwfF0JSAbMBduFM0L3GDM2gGn5BwAA//8lev2oAAAABklEQVQDACVOn1jI49u7AAAAAElFTkSuQmCC","pug":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAAC60lEQVR4AbSUS0hUYRTHT7NpEUFOtnBIoiFwIiHIIpAgQivKCMLoQYwtws1ktYiQHpBBYRIFmQ1ERFRED4ggkkg0d0FQQmBlEIYounB8bFy40vs7zhm+e+/M6Ebxf893zvmf8/+eE5Fl/luSwJ/u9FwhLDa/ggJuw/7+QVm5KuoDMeDy8onlFaAomXosgMZVO7dr7drSNWIgBhCBB6hTovMJCUCCPDKVcWiijQlMZKYFMAax2DqMwE96k6JeA9mPT4AkJMjZvDZm1u33nsr5prtyo+WJ4uXz90opK9+glg911NMHH/gECORDV2e3/BuclOstZ6S946IC/8e37/novlhIoDlVo4T1JaVqbTsOHdgqNEQMILSvrlY5b581q7UadbKfkADxrx/uiBVVH74kbekeOXfrDSnhYEFFdaPU1F0W8iRoTo1NkBgICcSyh0aSPd2/LSFdtxO48vHTTzl2uk2b/n60S7ZsXFglIjRnhUp0PiEBJ6fDz30DUrL3io5//c/obcEhRo5xMYQEotHVMjY8pDO1wrL4QWELWJHFdlQ12FAtK2NQWRmXzbWpFYxBToCrlfTu8Z6TrVJ/tkPu3zxBXhvroMAHYVLBvScGVIDmNGYfOeB3D5uE+/3g6nE4CmZPM0DAfBrD5+CJBxGx5jTmsMCFa6+VR1FPZ2tuFTQFJBFiQnCYDNtKPAhdgQUpYkyhW4AIE3ABBy48XvXo6Diu8NvEpNXxPhEOpPfVwn2miCYUcQ7YCe+3x+Mt6Z/VBIm6AhPhJrBFLNkl8nJd38bc+y+9fXKq4Yg+QHzLmVUBHERepBt1vyGyEleIGGBVWEBdoqIcoxj4OywFrykME4E0OzNJSN8ES+cVx7xXzl7jM8YSRxTy0frdvjdALLcCHICIAREacoib4lHhESLO7NkaLHEbUx9ESCBIYJZsA/tMDnFEGLMlbo5YEEUFaMYqaIjFpwGW7QCWwxIn76KoAESKDPgGi7nWcq6dBwAA///xmi6zAAAABklEQVQDAGIEnUCSd0n9AAAAAElFTkSuQmCC"};
  const illustrations={
  "cat": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"tbk-etching\" viewBox=\"0 0 166 90\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><g stroke=\"currentColor\" opacity=\".65\" stroke-width=\"1.2\"><path d=\"M5 76.5q6-1 13-.5m12-1c37-.6 60 2 97-.3l23-1m2 1 10-.6M19 80q33-2 78 .8m15-2 28-1m-100 6 33 .4\" /></g><g class=\"tbk-feline\"><path fill=\"currentColor\" d=\"M51 57C60 39 67 26 89 21q34-8 51 13c12 14 12 36-12 40-12 2-37 2-56-1L45 71Z\" /><path class=\"tbk-under\" stroke-width=\"1.4\" d=\"M69 40Q85 16 116 23M83 29l10-4m25 0 5 2m3 1q7 4 11 11M62 50l6-5\" /><path class=\"tbk-under\" stroke-width=\"1.15\" d=\"M92 33l3-4m0 5 4-6m2 6 4-6m2 5 2-4m3 4 2-2M77 45l5-5m-1 7 6-7m-1 6 3-4\" /><path class=\"tbk-under\" stroke-width=\"1.8\" d=\"M105 58C99 48 107 37 121 39q13 3 11 16m-23 2q0-10 7-12\" /><path fill=\"currentColor\" stroke=\"currentColor\" stroke-width=\"3\" d=\"M68 58c-10 7-12 11-20 10L27 66c-12 2-16 11-2 11l49-3 14-7\" /><path class=\"tbk-under\" stroke-width=\"1.5\" d=\"M18 75c2-7 8-6 11-6m-4 7q1-4 5-5m1 5q1-3 4-4M52 70q13 3 22-12\" /><g class=\"tbk-head\"><path fill=\"currentColor\" d=\"M23 38l1-24q1-4 4-1l17 13q9-2 15 1l14-13q3-3 4 1l.8 25q9 13-4 23C68 70 52 72 39 68Q12 61 23 38Z\" /><path class=\"tbk-fill\" d=\"m27 18 11 10-9 4zm47 2-2 13-7-4Z\" opacity=\".76\" /><path class=\"tbk-under\" stroke-width=\"1.2\" d=\"m25 36 3-1m2-1 3-1m9-4 3 5m4-5 1 6m5-6-1 5m15 2 4 1m-46 3 4-2\" /><g class=\"tbk-nap tbk-under\" stroke-width=\"2.4\"><path d=\"M29 48q5 5 11 0m14-1q6 5 12-1\" /></g><g class=\"tbk-awake tbk-fill\"><path d=\"M28 46q6-3 13 0-7 9-13 0m26-1q6-4 13-1-6 10-13 1\" /><path stroke=\"currentColor\" stroke-width=\"2\" d=\"m35 44 .1 5m25-6 .1 5\" /></g><path class=\"tbk-fill\" d=\"M44 53q3-1 6-.2l-3 3.5Z\" /><path class=\"tbk-under\" stroke-width=\"1.35\" d=\"M47 56q-2 5-6 2m6-2q1 4 5 2\" /><path stroke=\"currentColor\" stroke-width=\"1.25\" d=\"M25 53 6 50m20 6-22 3m25 1-18 7M76 52l15-6m-15 9 19-1m-21 4 15 5\" /><path class=\"tbk-under\" stroke-width=\"1.2\" d=\"m34 54-13-2m12 5-12 1m15 2-9 4m32-11 14-3m-14 6 18-1m-18 4 12 3\" /></g><path class=\"tbk-under\" stroke-width=\"2\" d=\"M143 47c0 20-28 16-47 16-14 0-20 5-28 9\" /><g class=\"tbk-tail\"><path fill=\"currentColor\" d=\"M145 49q9 25-26 28c-17 2-30-5-46-1-5 1-12 0-10-5 2-7 21-10 40-7 25 4 36-2 42-15Z\" /><path class=\"tbk-under\" stroke-width=\"1.5\" d=\"M141 57q-6 13-36 10c-13-1-31-5-41 4m11 3q14-4 31 1\" /><path class=\"tbk-under\" stroke-width=\"1.1\" d=\"m97 68-5 4m-1-5-6 4m-2-4-5 4m35-1-4 4m11-4-4 4\" /></g></g></svg>",
  "pekingese": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"tbk-etching\" viewBox=\"0 0 166 90\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><g stroke=\"currentColor\" opacity=\".65\" stroke-width=\"1.2\"><path d=\"M5 76.5q6-1 13-.5m12-1c37-.6 60 2 97-.3l23-1m2 1 10-.6M19 80q33-2 78 .8m15-2 28-1m-100 6 33 .4\" /></g><g class=\"tbk-dog-ink\" stroke=\"currentColor\" stroke-width=\"2.3\"><path class=\"tbk-fill\" d=\"M110 44q24-25 33-13l-2-6q12 6 7 16l6-3q1 19-22 18l-25-3Z\" /><path d=\"M121 41q18-12 22-5m-15 8q12-7 17-4m-12 7q9-3 13-3\" stroke-width=\"1.4\" /><path class=\"tbk-fill\" d=\"M51 58q11-29 40-30c23-3 49 9 53 32l-5-3q2 5 11 9l-9 2 6 4-24 3-24-2-40 3-24-9Z\" /><path d=\"m92 33 8-1m2 3q23 0 28 15l-2-7q7 6 9 14m-11 12q-12 2-20-4l3 6q-10-1-18-7m35-2q-9-10-21-7m12 2 6 8m12-4 4 4\" stroke-width=\"1.35\" /><path class=\"tbk-fill\" d=\"M20 63Q5 56 13 40l-1-6 7 3c-1-12 8-18 21-21l-4-3 14 1 6-4-1 5 10-1-2 4q17 2 22 16l3-3q6 11 1 19l5-1q-2 11-12 15l2 4-15-3-2 4-19-2-23-2-10 3Z\" /><path fill=\"currentColor\" stroke-width=\".9\" d=\"M26 23C15 26 12 41 12 48l5-3-2 10 5-2q-1 8 7 11l2-6 5 2q-4-17 0-26l5-12Zm45 0c16 3 21 16 17 26l-2-1 2 6-5-1 1 7-8 3-3-6-4 4q3-13-2-22l-4-12Z\" /><path class=\"tbk-under\" stroke-width=\"1.3\" d=\"M26 29q-8 8-8 15m8-11q-7 16-2 21m4-13-1 12m46-25q10 5 11 15m-11-9q8 9 6 19m-6-10 2 10\" /><path stroke-width=\"1.35\" d=\"M34 32q5-6 11-5m-5 6q7-6 12-5m5-6 2 4m4 2 4 4M31 56q4 9 11 10m18-5 7-5\" /><path fill=\"currentColor\" stroke-width=\".8\" d=\"M33 39q5-6 11 1l5 4 7-5q7-6 11 2l-3 8 1 7-5 5-10 3-11-2-7-6 4-6Z\" /><g class=\"tbk-nap tbk-under\"><path d=\"M34 42q4 5 9 0m14 0q4 5 9-1\" stroke-width=\"2\" /></g><g class=\"tbk-awake tbk-fill\" stroke=\"none\"><circle cx=\"38\" cy=\"42\" r=\"2.4\" /><circle cx=\"62\" cy=\"42\" r=\"2.4\" /></g><path class=\"tbk-under\" stroke-width=\"1.55\" d=\"m46 49 7-.2-3 3.5Zm4 4q-1 5-6 2m6-2q1 4 6 2m-11 4h9\" /><path class=\"tbk-fill\" d=\"M15 72q-2-10 15-9l12 5q7 7-5 8l-20-1-6-1Zm40 2q-5-9 12-10l14-5-3 6 9 1-10 8Z\" /><path d=\"M21 74q0-5 4-6m3 5 3-4m31 5 3-5m4 5 3-4m14-36q9 8 8 17m-3-13q8 5 9 11m-14 6 8 5\" stroke-width=\"1.25\" /></g></svg>",
  "pug": "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"tbk-etching\" viewBox=\"0 0 166 90\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><g stroke=\"currentColor\" opacity=\".65\" stroke-width=\"1.2\"><path d=\"M5 76.5q6-1 13-.5m12-1c37-.6 60 2 97-.3l23-1m2 1 10-.6M19 80q33-2 78 .8m15-2 28-1m-100 6 33 .4\" /></g><g class=\"tbk-dog-ink\" stroke=\"currentColor\" stroke-width=\"2.45\"><path fill=\"none\" d=\"M123 42c8 7 30 3 28-11-2-12-19-7-17 1 1 7 9 5 10 2\" stroke-width=\"6.8\" /><path class=\"tbk-fill\" d=\"M50 59c9-21 25-36 51-32 21 1 43 11 44 32q1 13-12 15l-70 1Z\" /><path d=\"M108 63c-8-18 18-22 23-5m-23 3q-13 0-13 8t27 5m11-8q-5 4-12 4m-42-7 11 5m-2-10 6 4\" stroke-width=\"1.8\" /><path d=\"m90 32 11-2m-6 5 12-3m-3 4 8-2m-4 4 7-2m7 16q5 1 7 6m-16-1 8 4\" stroke-width=\"1.2\" /><g class=\"tbk-head\"><path class=\"tbk-fill\" d=\"M22 29C26 10 63 8 77 25q9 9 6 28c-3 14-21 18-37 17S9 65 13 47q0-12 9-18Z\" /><path fill=\"currentColor\" d=\"M34 20q-15-6-23 9-5 10 6 15l9-9ZM66 19q13-2 20 9 5 7-2 17L70 35Z\" /><path d=\"M30 33q4-8 13-6l6-3q6 5 12 3l4 5m-26-1 5-1 4 4 6-3 5 1M29 49l-4 4m43-3 3 4\" stroke-width=\"1.55\" /><path stroke-width=\"1.1\" fill=\"currentColor\" d=\"M28 36c-8 5-6 15 5 15l-3 5c4 13 24 13 31 8q10-6 3-14c13-2 9-17-3-15-4 0-6 5-7 9h-12q-5-11-14-8Z\" /><g class=\"tbk-under tbk-nap\"><path d=\"M26 43q5 5 10 1m22-1q5 5 11-1\" stroke-width=\"2.2\" /></g><g class=\"tbk-fill tbk-awake\" stroke=\"none\"><ellipse cx=\"31\" cy=\"43\" rx=\"3.3\" ry=\"3.4\" /><ellipse cx=\"63\" cy=\"43\" rx=\"3.3\" ry=\"3.4\" /></g><path class=\"tbk-under\" stroke-width=\"1.65\" d=\"M41 49q6-2 12 .1l-6 5Zm6 5q-4 6-9 2m9-2q4 5 9 1m-16 5q7 3 14 0\" /></g><path class=\"tbk-fill\" d=\"M13 68q2-6 18-4 13 1 11 9-4 5-25 2-6-1-4-7Zm40 5q1-10 15-10 16-4 15 7l-8 5-18 1Z\" /><path d=\"M20 74q-1-4 3-6m5 5q0-4 3-5m30 6q-1-5 4-6m3 5 3-5M80 26l9 7m-4-7 8 6\" stroke-width=\"1.6\" /></g></svg>"
};
  const names={round:'小霸王龙',cat:'墨猫',pekingese:'京巴犬',pug:'巴哥犬'};
  const kinds=Object.keys(names);
  const captions={round:'安静坐在行首，只随当前行移动。',cat:'守在行首，换行时轻轻一跃。',
    pekingese:'长毛京巴坐在行首，换行时轻轻跟过来。',pug:'巴哥守在行首，换行时轻轻一跃。'};
  const petDefaults = {size:32,opacity:6,gap:15,speed:1};
  const presets={round:{size:32,opacity:8,gap:12,speed:1},cat:petDefaults,pekingese:petDefaults,pug:petDefaults};
  const fields={
    size:['大小',16,44,1,'px'],
    opacity:['透明度',0,90,1,'%'],
    gap:['跟随距离',4,36,1,'px'],
    speed:['动画速度',.5,2,.1,'×']
  };
  function defaults(k){return {...presets[k]}}
  function safe(obj){
    const selected=obj?.kind;
    const hasSavedPreferences = obj && typeof obj === 'object' && !Array.isArray(obj);
    let mode = hasSavedPreferences ? 'follow' : 'rest';
    if (['beside','rest','follow'].includes(obj?.mode)) mode = obj.mode;
    const o = {kind:kinds.includes(selected)?selected:'round',on:obj?.on!==false,mode,side:obj?.side==='left'?'left':'right',art:obj?.art==='pixel'?'pixel':'ink',items:{}};
    for(const k of kinds){
      const current=o.items[k]=defaults(k);
      const saved=obj?.items?.[k];
      for(const [n,[,lo,hi,step]] of Object.entries(fields)){
        const value=saved?.[n];
        if(Number.isFinite(value)&&value>=lo&&value<=hi)current[n]=+(Math.round(value/step)*step).toFixed(1);
      }
    }
    return o;
  }
  const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
  function el(parent,tag,cls,text){
    const n=parent.ownerDocument.createElement(tag);if(cls)n.className=cls;
    if(text!=null)n.textContent=text;parent.appendChild(n);return n;
  }
  function btn(parent,cls,title,fn){
    const b=el(parent,'button',cls);b.type='button';b.title=title;b.setAttribute('aria-label',title);b.onclick=fn;return b
  }
  const icons={close:'M5 5L19 19M5 19L19 5',replay:'M4 11a8 8 0 1 1 2 6M4 5v6h6',reset:'M4 11a8 8 0 1 1 2 6M4 5v6h6',done:'M4 13l5 5L20 6'};
  function line(parent,key){
    const d=parent.ownerDocument,ns='http://www.w3.org/2000/svg';
    const s=d.createElementNS(ns,'svg'),p=d.createElementNS(ns,'path');
    s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.classList.add('tbk-line');
    p.setAttribute('d',icons[key]);s.appendChild(p);parent.appendChild(s);
  }
  const cache=new Map();
  function paint(node,k,conf,icon=false,ink=false){
    const variant=ink?'ink':'pixel';
    if(node.dataset.kind!==k||node.dataset.art!==variant){
      const cacheKey=variant+"."+k;
      const d=node.ownerDocument;
      const dog = !ink && dogDrawings[k];
      if (dog) {
        const sprite = d.createElement('img');
        sprite.alt = '';
        sprite.draggable = false;
        sprite.className = 'tbk-dog';
        sprite.src = dog;
        node.replaceChildren(sprite);
      } else {
        if (!cache.has(cacheKey)) {
          const parser = new d.defaultView.DOMParser();
          cache.set(cacheKey, parser.parseFromString(ink?illustrations[k]:drawings[k], 'image/svg+xml').documentElement);
        }
        node.replaceChildren(d.importNode(cache.get(cacheKey), true));
      }
      node.className='tbk-art'+(icon?' is-icon':'');
      node.dataset.kind=k;node.dataset.art=variant;node.setAttribute('aria-hidden','true');
    }
    if(conf){
      const size=figureSize(conf,ink);
      node.style.setProperty('--tbk-ill-w',size.width+'px');
      node.style.setProperty('--tbk-ill-h',size.height+'px');
      node.style.setProperty('--tbk-dim',conf.size+'px');
      node.style.setProperty('--tbk-time',(1/conf.speed).toFixed(3)+'s');
      node.style.opacity=String((100-conf.opacity)/100);
    }
    return node;
  }
  function icon(host,k){return paint(el(host,'span','tbk-art'),k,null,true)}
  function play(art,action){
    const cls='is-'+action;
    const repeated=art.classList.contains(cls);
    art.classList.remove('is-idle','is-sleep');
    for(const c of ['is-tap','is-hop','is-erase'])art.classList.toggle(c,c===cls);
    if(repeated&&art.getAnimations){
      for(const a of art.getAnimations({subtree:true})){
        if(a.animationName?.startsWith('tbk-')&&a.effect?.getTiming().iterations===1){
          a.currentTime=0;if(a.playState==='finished')a.play();
        }
      }
    }
  }
  function slot(node,conf,animate,x,y){
    node.style.transitionDuration=animate?(Math.round(125/conf.speed)+'ms'):'0ms';
    node.style.transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0)';
  }
  function place(cy,left,height,p){
    const {size,gap}=p;
    if(left<size+4)return null;
    return {x:clamp(left-size-gap,3,left-size-2),y:clamp(cy-size*.5,1,height-size-1)};
  }
  function restingPose(art,kind){
    art.classList.remove('is-tap','is-hop','is-erase','is-idle');
    art.classList.toggle('is-sleep',kind==='cat');
    art.style.removeProperty('--tbk-gaze');
  }
  // SVGs are part of the plugin. Only their state and paper colors change.
  function inkArt(q,kind=q.kind){
    return q.mode!=="follow" && q.art==="ink" && Object.hasOwn(illustrations,kind);
  }
  function figureSize(p,ink){
    const width=ink?Math.round(p.size*2.75):p.size;
    return {width,height:ink?Math.round(width*90/166):p.size};
  }
  // The last strip of paper is reserved for controls. Use an open interval
  // in that strip or the upper margin; never cover the manuscript or type bar.
  function paperCorner(view,root,sheet,artSize,gap) {
    const win=root.ownerDocument.defaultView;
    const vp=win.visualViewport;
    const box=root.getBoundingClientRect(),paper=sheet?.getBoundingClientRect()||box;
    const text=view.dom.getBoundingClientRect();
    const left=Math.max(paper.left,box.left,vp?.offsetLeft??0);
    const right=Math.min(paper.right,box.right,vp?vp.offsetLeft+vp.width:win.innerWidth);
    const top=Math.max(box.top,vp?.offsetTop??0);
    const bottom=Math.min(box.bottom,vp?vp.offsetTop+vp.height:win.innerHeight);
    if(right<=left || bottom<=top)return null;
    const sx=box.width/(root.clientWidth||1)||1,sy=box.height/(root.clientHeight||1)||1;
    const {width,height}=artSize;
    const side=root.dataset.tbSide;
    // Reserve the buttons even through their fade-out. The quick light strip
    // replaces both toolbars completely and leaves the upper margin free.
    const selectors=side==="lighting"?".tb-quick":
      ".tb-side,.tb-desk button,.tb-foot-actions,.tb-count,.tb-resume";
    const avoid=Array.from(root.querySelectorAll(selectors))
      .filter(n=>!n.hidden && (!n.classList.contains("tb-count") || root.hasAttribute("data-tb-foot")))
      .map(n=>n.getBoundingClientRect()).filter(b=>b.width>0&&b.height>0);
    const bands=[[Math.max(top,text.bottom),bottom],[top,Math.min(text.top,bottom)]];
    let best,score=0;
    for(let row=0;row<bands.length;row++){
      const [a,b]=bands[row];
      if(b-a<8)continue;
      const intervals=[[left+4*sx,right-4*sx]];
      for(const r of avoid){
        if(r.bottom<=a+2||r.top>=b-2)continue;
        const before=r.left-5*sx,after=r.right+5*sx;
        for(let i=intervals.length-1;i>=0;i--){
          const [x1,x2]=intervals[i];
          if(after<=x1 || before>=x2)continue;
          intervals.splice(i,1);
          if(x1<before)intervals.push([x1,before]);
          if(x2>after)intervals.push([after,x2]);
        }
      }
      for(const [x1,x2] of intervals){
        const scale=Math.min(1,(x2-x1)/(width*sx),(b-a-6*sy)/(height*sy));
        if(scale<=0)continue;
        const w=width*scale*sx,h=height*scale*sy;
        const x=clamp(right-gap*sx-w,x1,Math.max(x1,x2-w));
        const weight=scale+(row===0 ? .22 : 0)+.19*(x2-left)/(right-left);
        if(weight>score){
          score=weight;
          best={x:(x-box.left)/sx,y:((a+b-h)/2-box.top)/sy,scale};
        }
      }
      if(score>=1.2)break;
    }
    // Only possible with a very small visual viewport, e.g. a floating keyboard.
    // Keep a small mark in the safe corner until its normal space returns.
    if(!best){
      const scale=Math.min(1,Math.max(.16,16/width),(right-left)/(sx*width),(bottom-top)/(sy*height));
      best={x:Math.max(0,(right-box.left)/sx-width*scale-2),y:Math.max(0,(top-box.top)/sy+2),scale};
    }
    return best;
  }
// The pet has its own quiet seat. No text, selection or editor width changes.
  // Measure outside the text column; where only the remaining page is empty,
  // confirm the document end is rendered and leave at least a full line free.
  function besideSeat(view,root,sheet,size,gap,side){
    const win=root.ownerDocument.defaultView;
    const viewport=win.visualViewport;
    const box=root.getBoundingClientRect();
    const desk=view.dom.getBoundingClientRect();
    if(!box.width || !box.height || !desk.width || !desk.height)return null;
    const sx=box.width/(root.clientWidth||box.width),sy=box.height/(root.clientHeight||box.height);
    const paper=sheet?.getBoundingClientRect()||box;
    const scroll=view.scrollDOM.getBoundingClientRect();
    const column=view.contentDOM.getBoundingClientRect();
    if(!column.width||!paper.width||!scroll.width)return null;
    const L=side==="left";
    const reserve=6*sx;
    const inner=5*sx;
    const gutter=Math.max(0,(scroll.width-(view.scrollDOM.clientWidth||scroll.width/sx)*sx)*.5);
    const left=Math.max(box.left,paper.left,scroll.left+gutter,viewport?.offsetLeft??0)+reserve;
    const right=Math.min(box.right,paper.right,scroll.right-gutter,viewport?viewport.offsetLeft+viewport.width:win.innerWidth)-reserve;
    const top=Math.max(box.top,desk.top,scroll.top,viewport?.offsetTop??0)+sy*14;
    const bottom=Math.min(box.bottom,desk.bottom,scroll.bottom,viewport?viewport.offsetTop+viewport.height:win.innerHeight)-sy*14;
    if(right-left<435*sx || bottom-top<126*sy)return null;
    const width=size.width*sx,height=size.height*sy;
    const center=top+.66*(bottom-top);
    const target=(x,y,f,place)=>({
      x:(x-box.left)/sx,y:(y-box.top)/sy,scale:f,place
    });
    const outside=L?column.left:column.right;
    const clear=L?outside-left:right-outside;
    const f=Math.min(1,(clear-inner)/width);
    const fullLine=(view.defaultLineHeight||26)*sy;
    const horizontalSafe=view.contentDOM.scrollWidth<=view.contentDOM.clientWidth+1;
    function inMargin(){
      if(!horizontalSafe||f<=0)return null;
      const w=f*width,h=f*height;
      const pad=Math.max(inner,Math.min(gap*sx,clear-w));
      const x=L?outside-pad-w:outside+pad;
      const y=clamp(center-h/2,top,bottom-h);
      if(x<left-.5 || x+w>right+.5 || y<top || y+h>bottom)return null;
      return target(x,y,f,"beside");
    }
    if(f>=.70&&width*f>=Math.min(width,44*sx)){
      const seat=inMargin();
      if(seat)return seat;
    }
    if(view.viewport.to>=view.state.doc.length){
      const last=view.contentDOM.lastElementChild;
      const end=last?.getBoundingClientRect();
      if(end&&end.height>0&&end.bottom>=scroll.top-1){
        const y=top+.795*(bottom-top)-height/2;
        const pad=clamp(gap,5,36)*sx;
        const x=L?left+pad:right-pad-width;
        if(end.bottom+fullLine<=y && y+height<=bottom && x>=left && x+width<=right){
          const occupied=Array.from(root.querySelectorAll(
            ".embedded-backlinks,.metadata-container,.inline-title,.cm-panels,.cm-tooltip,.cm-widgetBuffer"
          )).some(n=>{
            const b=n.getBoundingClientRect();
            return b.width>0&&b.height>0&&b.right>x&&b.left<x+width&&b.bottom>y&&b.top<y+height;
          });
          if(!occupied)return target(x,y,1,"tail");
        }
      }
    }
    // If even the outline would be illegible, use the existing footer seat.
    return width*f>=Math.min(width,38*sx)?inMargin():null;
  }

  // Keep the original print paths unchanged. Only group pre-existing strokes
  // so the face can lift independently of the paws and the tail.
  function prepareDog(node,k){
    const group=node.querySelector?.(".tbk-dog-ink");
    if(!group || group.querySelector(".tbk-near-tail"))return;
    const original=Array.from(group.children);
    function wrap(start,end,name){
      const part=original.slice(start,end);
      if(!part.length)return;
      const child=node.ownerDocument.createElementNS("http://www.w3.org/2000/svg","g");
      child.setAttribute("class",name);
      group.insertBefore(child,part[0]);
      for(const stroke of part)child.appendChild(stroke);
    }
    if(k==="pekingese"){
      wrap(4,12,"tbk-near-head");
      wrap(0,2,"tbk-near-tail");
    }else if(k==="pug"){
      wrap(0,1,"tbk-near-tail");
    }
  }

  function follow(view,get,active){
    const doc=view.dom.ownerDocument,win=doc.defaultView,dom=view.dom;
    // New tabs may create the editor before putting it in an Obsidian leaf.
    let root=dom.closest(".markdown-source-view.mod-cm6")||dom;
    let overlay,art,node,sheet,previous,dead=false,composing=false,timer,sleep,op="",frame=0,woke=false,ctx,scroll=false;
    let observers,observation,reevaluate=true;
    function clear(){win.clearTimeout(timer);win.clearTimeout(sleep)}
    function wake(){
      if(!art)return;
      clear();art.classList.remove("is-idle","is-sleep");
      timer=win.setTimeout(()=>{if(art){play(art,"idle");art.classList.add("is-idle")}},6400);
      sleep=win.setTimeout(()=>art?.classList.add("is-sleep"),23000);
    }
    function schedule(){
      if(!dead&&!frame)frame=win.requestAnimationFrame(draw);
    }
    function remove(){
      if(!overlay)return;
      clear();observers?.disconnect();observation?.disconnect();
      root.classList.remove("tbk-on","tbk-present");
      for(const name of ["--tbk-room","--tbk-seat","--tbk-space"])root.style.removeProperty(name);
      overlay.remove();overlay=art=node=sheet=previous=observers=observation=null;op="";
    }
    function mount(q){
      const current=dom.closest(".markdown-source-view.mod-cm6");
      if(current && current!==root){remove();root=current}
      if(!overlay){
        overlay=el(root,"div","tbk-overlay");
        overlay.setAttribute("aria-hidden","true");
        node=el(overlay,"div","tbk-rider");
        art=el(node,"span","tbk-art");
        sheet=root.querySelector(":scope > .tb-paper-sheet");
        if(win.ResizeObserver){
          observers=new win.ResizeObserver(schedule);
          for(const n of [root,sheet,dom,view.scrollDOM,view.contentDOM,...root.querySelectorAll(".tb-quick,.tb-side,.tb-desk,.tb-foot-actions,.tb-count,.tb-resume")])
            if(n)observers.observe(n);
        }
        if(win.MutationObserver){
          observation=new win.MutationObserver(schedule);
          observation.observe(root,{attributes:true,attributeFilter:["data-tb-side","data-tb-foot","class","data-tb-paper"]});
        }
      }
      const p=q.items[q.kind],ink=inkArt(q);
      const follows=q.mode==="follow";
      const changed=overlay.dataset.mode!==q.mode || art.dataset.kind!==q.kind || art.dataset.art!==(ink?"ink":"pixel");
      if(changed){previous=null;op="";clear()}
      overlay.dataset.mode=q.mode;
      overlay.dataset.side=q.side||"right";
      paint(art,q.kind,p,false,ink);
      if(q.mode==="beside"&&ink&&q.kind!=="cat")prepareDog(art,q.kind);
      root.classList.toggle("tbk-on",follows);
      root.classList.add("tbk-present");
      root.style.setProperty("--tbk-seat",figureSize(p,ink).width+"px");
      root.style.setProperty("--tbk-space",p.gap+"px");
      if(follows){
        if(changed)art.classList.remove("is-sleep","is-idle");
        root.style.setProperty("--tbk-room",(p.size+p.gap+5)+"px");
      }else{
        restingPose(art,q.kind);
        root.style.removeProperty("--tbk-room");
      }
    }
    function park(q,p){
      const size=figureSize(p,inkArt(q));
      const beside=q.mode==="beside"&&!root.hasAttribute("data-tb-side")&&!root.classList.contains("tb-proof");
      let spot=beside?besideSeat(view,root,sheet,size,p.gap,q.side):null;
      reevaluate=beside&&spot?.place!=="beside";
      if(!spot)spot=paperCorner(view,root,sheet,size,p.gap);
      if(!spot)return;
      const place=spot.place||"paper";
      if(overlay.dataset.place!==place){
        clear();restingPose(art,q.kind);previous=null;
        overlay.dataset.place=place;
      }
      node.style.transitionDuration="0ms";
      node.style.transform="translate3d("+Math.round(spot.x)+"px,"+Math.round(spot.y)+"px,0) scale("+spot.scale.toFixed(4)+")";
      op="";scroll=woke=false;
    }
    function draw(){
      frame=0;if(dead)return;
      const q=get();
      if(!q.on||!active()||!dom.isConnected){remove();return}
      if(!overlay)mount(q);
      const p=q.items[q.kind];
      if(q.mode!=="follow" || root.classList.contains("tb-proof") || root.hasAttribute("data-tb-side"))return park(q,p);
      const selection=view.state.selection,head=selection.main.head;
      if(head<view.viewport.from || head>view.viewport.to)return park(q,p);
      const preedit=composing||view.composing||view.compositionStarted;
      const caret=view.coordsAtPos(head,selection.main.assoc||1);
      if(!caret)return park(q,p);
      const box=root.getBoundingClientRect(),sc=view.scrollDOM.getBoundingClientRect();
      const content=view.contentDOM.getBoundingClientRect(),mid=(caret.top+caret.bottom)/2;
      const sx=view.scaleX||1,sy=view.scaleY||1;
      const vv=win.visualViewport;
      const top=Math.max(sc.top,box.top,vv?.offsetTop??0);
      const bottom=Math.min(sc.bottom,box.bottom,vv?vv.offsetTop+vv.height:win.innerHeight);
      if(mid<top || mid>bottom || bottom-top<sy*(p.size+3) || caret.left<sc.left-1 || caret.left>sc.right+1)
        return park(q,p);
      const cursorX=(caret.right-box.left)/sx,contentLeft=(content.left-box.left)/sx;
      const target=place((mid-box.top)/sy,contentLeft,box.height/sy,p);
      if(!target||target.x+p.size>contentLeft-1 || target.x*sx+box.left<Math.max(sc.left,vv?.offsetLeft??0))return park(q,p);
      const old=previous;
      target.y=clamp(target.y,(top-box.top)/sy+1,(bottom-box.top)/sy-p.size-1);
      if(overlay.dataset.place!=="line"){
        overlay.dataset.place="line";
        art.classList.remove("is-sleep","is-idle");
      }
      const jump=old&&Math.abs(old.y-target.y)>12;
      const glide=!!old&&!scroll&&!preedit&&Math.abs(old.x-target.x)<100&&Math.abs(old.y-target.y)<102;
      if(!old||old.x!==target.x||old.y!==target.y)slot(node,p,glide,target.x,target.y);
      if(q.kind!=="round"&&!preedit){
        const right=(content.right-box.left)/sx;
        const gaze=clamp((cursorX-contentLeft)/Math.max(1,right-contentLeft),0,1);
        art.style.setProperty("--tbk-gaze",((gaze-.5)*1.3).toFixed(2)+"px");
        if(!old||op||woke)wake();
        if(op)play(art,(jump&&!scroll&&op==="tap")?"hop":op);
      }
      previous=target;op="";woke=scroll=false;
    }
    function blur(){composing=false;schedule()}
    const start=()=>{composing=true;schedule()};
    const end=e=>{composing=false;op=get().mode==="follow"&&e.data?"tap":"";schedule()};
    const drag=()=>{
      if(!active()||!get().on)return;
      if(get().mode==="follow"){scroll=true;schedule()}
      else if(get().mode==="beside"&&reevaluate)schedule();
    };
    const refresh=()=>{
      if(dead)return;
      const q=get();
      if(!q.on||!active()){remove();return}
      mount(q);woke=true;schedule();
    };
    function hooks(thing,on){
      if(!thing)return;
      const how=on?"addEventListener":"removeEventListener";
      thing[how]("compositionstart",start);thing[how]("compositionend",end);
      if(thing===view.contentDOM)thing[how]("blur",blur,true);
    }
    function rebind(){
      if(view.contentDOM.editContext!==ctx){hooks(ctx,false);ctx=view.contentDOM.editContext;hooks(ctx,true)}
    }
    function update(u){
      if(dead)return;
      rebind();
      if(!active()||!get().on){remove();return}
      if(!overlay||u.geometryChanged)schedule();
      if(get().mode==="beside"&&reevaluate&&(u.docChanged||u.viewportChanged))schedule();
      if(get().mode!=="follow")return;
      if(u.docChanged){
        const edits=u.transactions.filter(t=>t.docChanged);
        if(edits.some(t=>t.isUserEvent("delete")))op="erase";
        else if(edits.some(t=>t.isUserEvent("input")))op="tap";
      }
      if(u.selectionSet||u.focusChanged)woke=true;
      if(u.docChanged||u.selectionSet||u.viewportChanged||u.focusChanged)schedule();
    }
    view.scrollDOM.addEventListener("scroll",drag,{passive:true});
    doc.addEventListener("visibilitychange",schedule);
    win.visualViewport?.addEventListener("resize",schedule);win.visualViewport?.addEventListener("scroll",schedule);
    win.addEventListener("resize",schedule);hooks(view.contentDOM,true);rebind();schedule();
    function destroy(){
      dead=true;win.cancelAnimationFrame(frame);clear();
      hooks(ctx,false);hooks(view.contentDOM,false);
      win.removeEventListener("resize",schedule);doc.removeEventListener("visibilitychange",schedule);
      win.visualViewport?.removeEventListener("resize",schedule);win.visualViewport?.removeEventListener("scroll",schedule);
      view.scrollDOM.removeEventListener("scroll",drag);remove();
    }
    return {update,refresh,destroy,schedule};
  }

  function panel(host,q,save,close){
    const win=host.ownerDocument.defaultView;
    let clock=0,step=0,closed=false;
    const pane=el(host,'section','tbk-box');
    const top=el(pane,'div','tbk-top');
    el(top,'strong','tbk-title','伴写');
    const on=btn(top,'tbk-switch','启用伴写',()=>{q.on=!q.on;apply(true)});
    on.setAttribute('role','switch');
    const modeSwitch=el(pane,'div','tbk-modes');
    modeSwitch.setAttribute('role','group');
    modeSwitch.setAttribute('aria-label','伴写方式');
    const modeButtons={};
    for(const [mode,title] of [['beside','陪在身旁'],['rest','纸边常驻'],['follow','跟随行首']]){
      const button=btn(modeSwitch,'tbk-mode',title,()=>{q.mode=mode;apply(true)});
      button.textContent=title;
      modeButtons[mode]=button;
    }
    const syncMode=setupSegments(modeSwitch);
    const cards=el(pane,'div','tbk-cards');
    const buttons={};
    for(const k of kinds){
      const b=buttons[k]=btn(cards,'tbk-card',names[k],()=>{q.kind=k;q.on=true;apply(true)});
      icon(b,k);el(b,'span','tbk-name',names[k]);
    }
    const look=el(pane,'div','tbk-look');
    const lookLabel=el(look,'span','','纸边画风');
    const variant=el(look,'select','tbk-variant');
    variant.setAttribute('aria-label','纸边画风');
    for(const [value,name] of [['ink','手绘墨线'],['pixel','原版像素']])el(variant,'option','',name).value=value;
    variant.onchange=()=>{q.art=variant.value;apply(true)};
    const location=el(look,'select','tbk-position');
    location.setAttribute('aria-label','陪伴位置');
    for(const [value,name] of [['right','右侧'],['left','左侧']])el(location,'option','',name).value=value;
    location.onchange=()=>{q.side=location.value;apply(true)};
    const strip=el(pane,'div','tbk-strip');
    const stage=el(strip,'div','tbk-demo');
    const text=el(stage,'span','tbk-verse');
    const ghost=el(text,'span','tbk-ink');
    el(text,'span','tbk-caret');
    const rider=el(stage,'span','tbk-demo-rider');
    const figure=el(rider,'span','tbk-art');
    const replay=btn(strip,'tbk-replay','重播动作',()=>startDemo());line(replay,'replay');
    const caption=el(pane,'div','tbk-caption');
    const inputs={};
    const sliders=el(pane,'div','tbk-ranges');
    for(const [key,[name,lo,hi,increment,unit]] of Object.entries(fields)){
      const label=el(sliders,'label','tbk-row');
      const keyLabel=el(label,'span','tbk-key',name);
      const inp=el(label,'input','tbk-range');
      Object.assign(inp,{type:'range',min:lo,max:hi,step:increment});
      inp.setAttribute('aria-label',name);
      const value=el(label,'output','tbk-out');
      inputs[key]={inp,value,keyLabel,lo,hi,unit};
      inp.oninput=()=>{
        q.items[q.kind][key]=Number(inp.value);apply(false);
      };
      inp.onchange=()=>startDemo();
    }
    const base=el(pane,'div','tbk-base');
    const restore=btn(base,'tbk-reset','还原当前款',()=>{q.items[q.kind]=defaults(q.kind);apply(true)});
    line(restore,'reset');el(restore,'span','','还原当前款');
    const finish=btn(base,'tbk-done','完成',close);finish.textContent='完成';
    function render(){
      const rests=q.mode!=='follow',beside=q.mode==='beside';
      on.setAttribute('aria-checked',String(q.on));
      for(const [mode,button] of Object.entries(modeButtons))button.setAttribute('aria-pressed',String(mode===q.mode));
      syncMode();
      look.hidden=!rests||(!beside&&q.kind==='round');
      lookLabel.textContent=beside?'陪伴':'纸边画风';
      location.hidden=!beside;
      variant.hidden=q.kind==='round';
      location.value=q.side||'right';variant.value=q.art;
      pane.dataset.side=location.value;
      for(const k of kinds){
        buttons[k].setAttribute('aria-pressed',String(k===q.kind));
        paint(buttons[k].firstElementChild,k,null,true,inkArt(q,k));
      }
      const p=q.items[q.kind];
      for(const [key,{inp,value,keyLabel,lo,hi,unit}] of Object.entries(inputs)){
        const v=p[key];
        const asWidth=key==='size'&&inkArt(q);
        const formatted=(key==='speed'?v.toFixed(1):asWidth?figureSize(p,true).width:v)+(unit==='px'?' ':'')+unit;
        if(key==='size'){
          keyLabel.textContent=asWidth?'图宽':'大小';
          inp.setAttribute('aria-label',keyLabel.textContent);
        }
        inp.value=String(v);value.textContent=formatted;inp.setAttribute('aria-valuetext',formatted);
        inp.style.setProperty('--pc',((v-lo)/(hi-lo)*100)+'%');
        inp.disabled=!q.on||(rests&&key==='speed');
        if(key==='speed')inp.parentElement.hidden=beside;
        if(key==='gap'){
          keyLabel.textContent=beside?'留白距离':rests?'纸边距离':'跟随距离';
          inp.setAttribute('aria-label',keyLabel.textContent);
        }
      }
      if(!q.on)caption.textContent='伴写已关闭，选择任意一款即可开启。';
      else if(beside)caption.textContent=names[q.kind]+'陪在'+(q.side==='left'?'左':'右')+'侧，空间不足时移到页角。';
      else caption.textContent=rests?(q.kind==='round'?'小霸王龙保留原画，始终陪在页角。':'一直留在纸边，遇到工具会自动让位。'):captions[q.kind];
      pane.classList.toggle('tbk-disabled',!q.on);
      pane.dataset.kind=q.kind;
      pane.dataset.mode=q.mode;
      paint(figure,q.kind,p,false,inkArt(q));
      if(rests)restingPose(figure,q.kind);else figure.classList.remove('is-sleep');
      rider.hidden=!q.on;replay.hidden=rests;replay.disabled=!q.on;
    }
    function demo(animate){
      if(closed)return;
      const p=q.items[q.kind];
      const w=stage.clientWidth;
      if(q.mode!=='follow'){
        const {width,height}=figureSize(p,inkArt(q));
        const textRoom=Math.max(18,w-width-p.gap-34);
        ghost.textContent='雪落在灯光里。'.slice(0,Math.floor(textRoom/18));
        const left=q.mode==='beside'&&q.side==='left';
        text.style.left=(left?width+p.gap+12:12)+'px';
        slot(rider,p,false,left?8:Math.max(0,w-width-12),Math.max(0,(stage.clientHeight-height)/2));
        return 7;
      }
      const max=Math.min(7,Math.max(3,Math.floor((w-2*(p.size+p.gap)-4)/18)));
      const letters='雪落在灯光里。'.slice(0,max);
      const n=Math.min(step,max);
      ghost.textContent=letters.slice(0,n);
      const tx=clamp(w/2-letters.length*8.7,p.size+p.gap+3,w-letters.length*17.4-3);
      text.style.left=Math.round(tx)+'px';
      slot(rider,p,animate,clamp(tx-p.gap-p.size,1,w-p.size-1),(stage.clientHeight-p.size)/2);
      figure.style.setProperty('--tbk-gaze',((n/max-.5)*1.3)+'px');
      if(animate&&q.kind!=='round')play(figure,n===1?'hop':'tap');
      return max;
    }
    function tickDemo(){
      if(closed||!q.on||!pane.isConnected)return;
      step++;
      const max=demo(true);
      if(step<max)clock=win.setTimeout(tickDemo,345/q.items[q.kind].speed);
    }
    function startDemo(){
      win.clearTimeout(clock);
      step=(!q.on||q.mode!=='follow'||win.matchMedia?.('(prefers-reduced-motion: reduce)').matches)?7:0;
      demo(false);
      if(q.on&&step===0)clock=win.setTimeout(tickDemo,120);
    }
    function apply(replayNow){
      render();save(q);
      if(replayNow)startDemo();else demo(false);
    }
    const resize=win.ResizeObserver?new win.ResizeObserver(()=>demo(false)):null;
    resize?.observe(stage);render();startDemo();
    return ()=>{closed=true;win.clearTimeout(clock);resize?.disconnect();pane.remove()};
  }
  return {follow,panel,safe};
})();
const mateStorage='typebar.local.companion.1';
class CompanionSettings extends import_obsidian.Modal{
  constructor(p){super(p.app);this.p=p}
  onOpen(){
    this.setTitle('铅字 · 伴写设置');
    this.modalEl.classList.add('tbk-modal');
    setMaterial(this.modalEl,this.p.options.appearance);
    glassLevel(this.modalEl,this.p.options.glassTint);
    this.glass=glassSurface(this.modalEl,[this.modalEl]);
    this.clean=TypebarMates.panel(this.contentEl,this.p.mates,()=>this.p.commitMates(),()=>this.close());
  }
  onClose(){this.glass?.destroy();this.clean?.();this.p.companionDialog=null}
}
function addCompanionSettings(host,plugin){
  const b=host.ownerDocument.createElement('button');
  b.type='button';b.className='tbk-settings-btn';b.textContent='伴写 · 形象与位置';
  b.onclick=()=>plugin.showMates();
  (host.querySelector('.tb-pref .tb-pane[aria-label=书写]')||host.querySelector('.tb-pref')||host).appendChild(b);
}
// Book layouts are optional display settings. Nothing here is inserted into a note.
const pageThemes = new Set(["folio", "letter", "snow", "studio0", "studio3",...pressStyles.map(x=>x[1])]);
const scenes = { off:"静音", rain:"窗雨", fire:"壁炉", train:"远行列车", clock:"钟摆" };
const jotKey = "typebar.local.jots.1";
const statsKey = "typebar.local.day.1";
const soundKey = "typebar.local.volume.1";
const desks = new WeakMap();

function applyTheme(o, preset) {
  const [,paper,face,latin,,amounts] = preset;
  Object.assign(o, {paper, face, latin});
  Object.keys(effects).forEach((k,i) => {o[k]=amounts[i]});
}
function writerStart(pad) {
  const o=defaults(pad);
  applyTheme(o,sets[0]);
  return Object.assign(o, {
    focus:true, tracking:.025, gap:.25, leading:pad?1.9:1.95,
    lamp:{...lampDefaults,enabled:true}
  });
}
function dayKey(timestamp) {
  const now=new Date(timestamp);
  return [now.getFullYear(),now.getMonth()+1,now.getDate()].join("-");
}
function nonSpaceLength(text) {
  let length=0;
  for (const ch of text) if (!/\s/u.test(ch)) length++;
  return length;
}
function localEdit(tr) {
  return tr.docChanged && !tr.annotation(import_state2.Transaction.remote)
    && localEdits.some(key=>tr.isUserEvent(key));
}
// Count changed fragments only. No manuscript, file name, or historical timeline
// is stored in stats. A minute without input ends an active writing interval.
function recordWriting(plugin, transactions, clock=Date.now()) {
  let changed=false, delta=0;
  for (const tr of transactions) {
    if (!localEdit(tr)) continue;
    changed=true;
    tr.changes.iterChanges((from,to,_a,_b,insert)=>{
      if (from!==to) delta-=nonSpaceLength(tr.startState.doc.sliceString(from,to));
      if (insert.length) delta+=nonSpaceLength(insert.toString());
    });
  }
  if (!changed) return;
  const daily=writingDay(plugin,clock);
  const interval=clock-daily.previous;
  if (daily.previous && interval>0 && interval<60000) daily.ms+=interval;
  daily.previous=clock;
  daily.net+=delta;
  daily.dirty=true;
  if (daily.timer==null) daily.timer=setTimeout(()=>flushDay(plugin),4500);
}
function dayNumber(day){
  if(typeof day!=="string"||!/^\d{4}-\d{1,2}-\d{1,2}$/.test(day))return null;
  const [y,m,d]=day.split("-").map(Number);
  const t=new Date(y,m-1,d);
  return dayKey(t.getTime())===day ? t.getTime() : null;
}
function loadDay(plugin){
  const saved=plugin.app.loadLocalStorage(statsKey);
  if(saved==null)return null;
  if(!isRecord(saved)||dayNumber(saved.day)==null||!Number.isSafeInteger(saved.net)||
     !Number.isFinite(saved.ms)||saved.ms<0)throw new Error("进度记录暂时无法读取");
  return saved;
}
function writingDay(plugin,clock=Date.now()) {
  const day=dayKey(clock);
  if(plugin.writingStats?.day===day)return plugin.writingStats;
  flushDay(plugin);
  let saved;
  try{saved=loadDay(plugin)}catch{plugin.warn("今日进度暂时无法读取，本次增量会在保存时合并。")}
  const current=saved?.day===day?saved:{net:0,ms:0};
  return plugin.writingStats={
    day,net:current.net,ms:current.ms,baseNet:current.net,baseMs:current.ms,
    previous:0,timer:null,dirty:false,pending:null
  };
}
function flushDay(plugin) {
  const s=plugin.writingStats;
  if(!s)return;
  if(s.timer!=null)clearTimeout(s.timer);
  s.timer=null;
  if(!s.dirty)return;
  try{
    const saved=loadDay(plugin);
    // A sleeping window must never replace the next day's progress.
    if(saved && dayNumber(saved.day)>dayNumber(s.day)){
      s.dirty=false;s.pending=null;
      return;
    }
    if(s.pending && sameRecord(s.pending.value,saved)){
      // A previous save succeeded but its read-back was interrupted.
      s.baseNet=s.pending.net;s.baseMs=s.pending.ms;
    }
    const current=saved?.day===s.day?saved:{net:0,ms:0};
    const net=current.net+(s.net-s.baseNet),ms=current.ms+(s.ms-s.baseMs);
    if(!Number.isSafeInteger(net)||!Number.isFinite(ms)||ms<0)throw new Error("进度值无效");
    const value={...saved,day:s.day,net,ms};
    if(!sameRecord(saved,value)){
      s.pending={value,net:s.net,ms:s.ms};
      saveVerified(plugin,statsKey,value);
    }
    s.net=s.baseNet=net;s.ms=s.baseMs=ms;
    s.dirty=false;s.pending=null;
  }catch{plugin.warn("今日进度尚未确认保存，继续写作时会重试。")}
}
function jotEntries(p) {
  const list=p.app.loadLocalStorage(jotKey);
  if(list==null)return [];
  if(!Array.isArray(list)||list.some(item=>!isRecord(item)||typeof item.path!=="string"||!item.path||typeof item.text!=="string"))
    throw new Error("便笺数据无法读取");
  return list;
}
function jotAt(entries,path){
  let record;
  for(const item of entries)if(item.path===path){
    if(record)throw new Error("同一路径有多份便笺，已保留全部记录");
    record=item;
  }
  return record;
}
function writeJot(p,path,text,previous) {
  if(typeof path!=="string"||!path||typeof text!=="string")return false;
  const list=jotEntries(p),old=jotAt(list,path);
  if((old?.text??"")===text)return true;
  if((old?.text??"")!==previous)return false;
  const next=list.slice();
  if(!old)next.push({path,text});
  else if(text)next[list.indexOf(old)]={...old,text};
  else next.splice(list.indexOf(old),1);
  saveVerified(p,jotKey,next);
  return true;
}
function moveJot(p,file,oldPath) {
  if(!oldPath||!file?.path||file.path===oldPath)return;
  try {
    const list=jotEntries(p);
    const counts=new Map();
    for(const {path} of list)counts.set(path,(counts.get(path)||0)+1);
    let changed=false,collision=false;
    const next=list.map(item=>{
      if(item.path!==oldPath&&!item.path.startsWith(oldPath+"/"))return item;
      const path=file.path+item.path.slice(oldPath.length);
      if(counts.get(item.path)!==1||counts.has(path)){
        collision=true;
        return item;
      }
      changed=true;
      return {...item,path};
    });
    if(changed)saveVerified(p,jotKey,next);
    if(collision)new import_obsidian.Notice("便笺路径有冲突。冲突的记录仍留在原位置。");
  } catch {p.warn("便笺迁移未能确认保存，请保留原位置的便笺。")}
}
function deskItem(plugin,root) {
  for (const item of plugin.mounted) {
    if (item.root===root && activeRoot(item.view)===root) return item;
  }
  return null;
}
function resumeWriting(item) {
  if (!item || item.mark==null) return false;
  const cm=item.view;
  if (cm.composing || cm.compositionStarted) return false;
  const pos=Math.min(cm.state.doc.length,Math.max(0,item.mark));
  cm.dispatch({
    selection:{anchor:pos},
    effects:import_view2.EditorView.scrollIntoView(pos, {y:"center"}),
    annotations:import_state2.Transaction.addToHistory.of(false)
  });
  cm.focus();
  return true;
}

// Local, opt-in sound. The native playback graph loops two unequal buffers.
// No microphone, external sounds, scheduled ticks or per-frame JS processing.
function createTypebarAudio(win, onFailure) {
  const rate = 22050;
  let engine = null, paused = false, disposed = false, revision = 0, cancelWake;
  let scene = "off", keys = false, volume = 0;
  let seed = 9417;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) & 0x3fffffff) / 1073741824;
  const pcm = (ctx, duration, channels = 1) =>
    ctx.createBuffer(channels, Math.round(duration * rate), rate);

  // A short damped resonance mixed with a filtered impulse. Wrap tails at loop seams.
  function strike(out, time, hz, decay, level, roughness, filter = .64) {
    const phase = 2 * Math.PI * hz / rate, c = Math.cos(phase), s = Math.sin(phase);
    const release = Math.exp(-1 / (decay * rate)), len = Math.ceil(7 * decay * rate);
    let u = 0, v = 1, n = 0, j = Math.floor(time * rate) % out.length;
    for (let i = 0; i < len; i++) {
      const wave = u * c + v * s;
      v = v * c - u * s;
      u = wave;
      n += filter * (rand() * 2 - 1 - n);
      out[j] += Math.min(1, i / 12) * level * (wave + (n - wave) * roughness);
      if (++j === out.length) j = 0;
      level *= release;
    }
  }
  function bed(ctx, kind) {
    const buf = pcm(ctx, 11.31, 2), left = buf.getChannelData(0), right = buf.getChannelData(1);
    const rain = kind === "rain", rail = kind === "train";
    for (const out of [left, right]) {
      let bass = 0, low = 0, mid = 0, air = 0, current = .8, target = .85;
      for (let i = 0; i < out.length + 4096; i++) {
        const x = 2 * rand() - 1;
        if (i % rate === 0) target = .65 + .35 * rand();
        current += (target - current) * .00015;
        bass += (x - bass) * .011;
        low += (x - low) * .034;
        mid += (x - mid) * .16;
        air += (x - air) * .58;
        const y = current * (rain
          ? .14 * (air - low) + .10 * (mid - bass) + .018 * (x - air)
          : (rail ? .97 : .77) * (low - bass) + .10 * (mid - low) + (rail ? .027 : .009) * (air - mid));
        if (i < out.length) out[i] = y;
        else {
          const j = i - out.length;
          out[j] += (y - out[j]) * (1 - j / 4096);
        }
      }
    }
    for (let i = 0; i < left.length; i++) {
      const cross = (left[i] - right[i]) * .24;
      left[i] -= cross;
      right[i] += cross;
    }
    return buf;
  }
  function details(ctx, kind) {
    const buf = pcm(ctx, kind === "clock" ? 8 : kind === "train" ? 16.8 : 17.93);
    const out = buf.getChannelData(0);
    if (kind === "clock") {
      for (let i = 0; i < 8; i++) {
        const t = i + .12, a = i % 2 ? 1 : .8;
        strike(out, t, i % 2 ? 575 : 458, .014, .21 * a, .55);
        strike(out, t, 1770 * a, .005, .13, .7);
        strike(out, t + .023, 780 * a, .011, .048, .7);
      }
    } else if (kind === "train") {
      for (let i = 0; i < 20; i++) {
        const t = i * .84 + .013 * rand(), amp = .14 + .15 * rand();
        strike(out, t, 86, .05, amp, .74, .15);
        strike(out, t + .145, 96, .037, amp * .75, .79, .2);
        strike(out, t + .142, 480, .024, amp * .18, .85, .35);
      }
    } else if (kind === "rain") {
      for (let i = 0; i < 750; i++) {
        strike(out, 17.93 * rand(), 480 + 1540 * rand(), .003 + .007 * rand(), .02 + .092 * rand(), .65);
      }
    } else {
      for (let i = 0; i < 84; i++) {
        const t = 17.93 * rand(), amp = .04 + .20 * rand();
        strike(out, t, 130 + 180 * rand(), .022, amp, .77, .36);
        strike(out, t, 1150 + 1650 * rand(), .003, amp * .78, .72);
        strike(out, t + .088 * rand(), 680 + 400 * rand(), .005, amp * .3, .9);
      }
    }
    return buf;
  }
  function keyBuffer(ctx, enter) {
    const buf = pcm(ctx, enter ? .43 : .11), out = buf.getChannelData(0);
    strike(out, 0, 220 + rand() * 60, .011, .32, .62);
    strike(out, .002, 960 + rand() * 380, .004, .21, .64);
    strike(out, .026 + rand() * .007, 470 + rand() * 120, .008, .14, .78);
    if (enter) {
      strike(out, .029, 1250, .054, .076, .07);
      strike(out, .029, 2840, .025, .022, .06);
      strike(out, .073, 168, .027, .21, .83, .26);
    }
    return buf;
  }

  function shut() {
    const e = engine;
    engine = null;
    cancelWake?.();
    if (!e) return;
    try { e.master?.disconnect(); } catch {}
    for (const src of e.live) {
      src.onended = null;
      try { src.stop(); } catch {}
      try { src.disconnect(); } catch {}
    }
    e.live.clear();
    try { e.ctx.close()?.catch(() => {}); } catch {}
  }
  function fail(err) {
    shut();
    scene = "off"; keys = false;
    try { onFailure?.(err); } catch {}
    return false;
  }
  function play(e, buf, loop) {
    const layer = loop ? e.layer : null;
    const src = e.ctx.createBufferSource();
    e.live.add(src);
    src.buffer = buf;
    src.loop = loop;
    src.connect(layer ? layer.bus : e.master);
    src.onended = () => {
      src.disconnect();
      if (layer && --layer.count === 0) layer.bus.disconnect();
      e.live.delete(src);
    };
    src.start();
  }
  function fadeOut(e, loops) {
    const t = e.ctx.currentTime;
    if (loops && e.layer) e.layer.bus.gain.setTargetAtTime(0, t, .022);
    for (const src of e.live) {
      if (src.loop === loops && !e.fading.has(src)) {
        e.fading.add(src);
        src.stop(loops ? t + .11 : t);
      }
    }
  }
  async function apply(wake = false) {
    const rev = ++revision;
    cancelWake?.();
    if (disposed) return false;
    if ((!keys && scene === "off") || volume === 0) { shut(); return true; }
    if (paused) return true;
    try {
      if (!engine) {
        const Context = win.AudioContext || win.webkitAudioContext;
        const ctx = new Context();
        engine = {ctx, live: new Set(), fading: new WeakSet(), kind: "off", last: -1};
        engine.master = ctx.createGain();
        engine.master.gain.value = 0;
        engine.master.connect(ctx.destination);
      }
      const e = engine;
      if (wake || e.ctx.state !== "running") {
        // Some platforms leave resume() pending when user activation is absent.
        const start = e.ctx.resume();
        let timer, finish;
        const guard = new Promise(resolve => {
          finish = cancelWake = resolve;
          timer = setTimeout(resolve, 2000);
        });
        try { await Promise.race([start, guard]); }
        finally {
          clearTimeout(timer);
          if (cancelWake === finish) cancelWake = null;
        }
        if (rev !== revision) return false;
        if (e.ctx.state !== "running") throw new Error("无法启动声音");
      }
      if (scene !== e.kind) {
        const room = scene !== "off" && scene !== "clock" ? bed(e.ctx, scene) : null;
        const accents = scene !== "off" ? details(e.ctx, scene) : null;
        fadeOut(e, true);
        e.kind = scene;
        if (accents) {
          const bus = e.ctx.createGain();
          bus.gain.value = 0;
          bus.connect(e.master);
          e.layer = {bus, count: room ? 2 : 1};
          if (room) play(e, room, true);
          play(e, accents, true);
          bus.gain.setTargetAtTime(1, e.ctx.currentTime, .023);
        } else e.layer = null;
      }
      if (keys && !e.clicks) e.clicks = Array.from({length:5}, (_, i) => keyBuffer(e.ctx, i === 4));
      if (!keys && e.clicks) { fadeOut(e, false); e.clicks = null; }
      e.master.gain.setTargetAtTime(volume * .008, e.ctx.currentTime, .017);
      return true;
    } catch (err) { return rev === revision && fail(err); }
  }
  return {
    set(next, taps, amount) {
      scene = ["rain","fire","train","clock"].includes(next) ? next : "off";
      keys = taps === true;
      volume = Number.isFinite(amount) ? Math.max(0, Math.min(100, amount)) : 0;
      return apply();
    },
    hit(isReturn) {
      const e = engine;
      if (paused || !keys || !e?.clicks || e.ctx.state !== "running") return false;
      if (e.ctx.currentTime - e.last < .032) return false;
      e.last = e.ctx.currentTime;
      try { play(e, e.clicks[isReturn ? 4 : Math.floor(rand() * 4)], false); return true; }
      catch (err) { return fail(err); }
    },
    async suspend() {
      const rev = ++revision;
      cancelWake?.();
      paused = true;
      if (disposed) return false;
      try {
        if (engine) { fadeOut(engine, false); await engine.ctx.suspend(); }
        return true;
      } catch (err) { return rev === revision && fail(err); }
    },
    resume() { paused = false; return apply(true); },
    destroy() { ++revision; disposed = true; shut(); }
  };
}

function readLampAnchor(view) {
  const root = activeRoot(view);
  if (!root?.classList.contains("tb-lamp-on") || view.composing || view.compositionStarted) return null;
  const field = root.querySelector(":scope > .tb-lamp-field");
  if (field?.dataset.mode!=="up")return null;
  const cursor = view.state.selection.main;
  if (root.classList.contains("tb-proof")) return field ? {field,height:"74%"} : null;
  if (!field || cursor.head < view.viewport.from || cursor.head > view.viewport.to) return null;
  const caret = view.coordsAtPos(cursor.head, cursor.assoc || 1);
  if (!caret) return null;
  const bounds = field.getBoundingClientRect();
  const viewport = view.scrollDOM.getBoundingClientRect();
  const top = Math.max(bounds.top, viewport.top);
  const bottom = Math.min(bounds.bottom, viewport.bottom);
  if (!bounds.height || !field.clientHeight || caret.bottom < top || caret.top > bottom) return null;
  const scale = bounds.height / field.clientHeight;
  const measured=parseFloat(view.dom.ownerDocument.defaultView.getComputedStyle(view.contentDOM).lineHeight)||view.defaultLineHeight;
  const belowLine = Math.max(22,Math.min(bounds.height*.115,measured*2.1));
  const y = (caret.bottom - bounds.top) / scale + belowLine;
  return { field, height: Math.round(Math.min(y, field.clientHeight + belowLine)) + "px" };
}
function typography(mounted,owner) {
  return import_view2.ViewPlugin.fromClass(class {
    constructor(view) {
      this.view = view;
      this.decorations = import_view2.Decoration.none;
      mounted.add(this);
      if(owner.studio)owner.scheduleStudio();
      this.resetMark();
      this.paint(activeRoot(view));
      this.bindMate=()=>{
        this.mate?.destroy();
        this.mateDoc=view.dom.ownerDocument;
        this.mate=TypebarMates.follow(view,()=>owner.mates,()=>!!activeRoot(view)&&owner.loadedMates);
      };
      this.bindMate();
      this.lampMeasure = {
        read: () => {
          const root=activeRoot(view);
          if(!root || view.composing || view.compositionStarted)return null;
          const desk=desks.get(root);
          const mark=this.mark;
          let away=false;
          if(mark!=null){
            away=mark<view.viewport.from||mark>view.viewport.to||view.state.selection.main.head!==mark;
            if(!away){
              const at=view.coordsAtPos(mark),box=view.scrollDOM.getBoundingClientRect();
              away=!at || at.bottom<box.top || at.top>box.bottom;
            }
          }
          return {anchor:readLampAnchor(view),desk,away};
        },
        write: (data) => {
          if(!data)return;
          const {anchor,desk,away}=data;
          desk?.showReturn(away);
          if (!anchor?.field.isConnected) return;
          if (anchor.field.style.getPropertyValue("--tb-lamp-origin-y") !== anchor.height) {
            anchor.field.style.setProperty("--tb-lamp-origin-y", anchor.height);
          }
        }
      };
      view.scrollDOM.addEventListener("scroll", this.requestLamp, { passive: true });
      view.contentDOM.addEventListener("compositionend", this.requestLamp);
      this.requestLamp();
    }
    requestLamp = () => {
      const r=activeRoot(this.view);
      if (r && (r.classList.contains("tb-lamp-on") || this.mark!=null)) this.view.requestMeasure(this.lampMeasure);
    };
    // This is an integer scoped to one active CM instance. Nothing from the
    // document or its identity goes into local settings.
    resetMark() {
      this.mark = null;
      this.beforeIME = null;
      this.context?.removeEventListener("compositionend", this.finishIME);
      this.context = null;
    }
    finishIME = (e) => {
      const old = this.beforeIME;
      if (old && e.data === "" && this.view.state.doc.length === old.length) {
        this.mark=old.pos;
        if(this.root)desks.get(this.root)?.remember(this.mark,old.length);
      }
      this.beforeIME = null;
    };
    track(u) {
      for (const tr of u.transactions) {
        if (!tr.docChanged) continue;
        const local = localEdit(tr);
        if (local) {
          if ((this.view.compositionStarted || this.view.composing) && !this.beforeIME) {
            this.beforeIME = { pos: this.mark, length: tr.startState.doc.length };
            const target = this.view.contentDOM.editContext || this.view.contentDOM;
            if (this.context !== target) {
              this.context?.removeEventListener("compositionend", this.finishIME);
              this.context = target;
              target.addEventListener("compositionend", this.finishIME);
            }
          }
          this.mark = tr.newSelection.main.head;
        } else {
          this.beforeIME = null;
          if (this.mark != null) this.mark = tr.changes.mapPos(this.mark, -1, import_state2.MapMode.TrackDel);
        }
      }
    }
    paint(root) {
      this.root = root;
      if (!root) {
        this.decorations = import_view2.Decoration.none;
        return;
      }
      const v = this.view, doc = v.state.doc;
      const active=doc.lineAt(v.state.selection.main.head);
      const activeNumber=active.number;
      this.activeLine = active.from;
      const out = [];
      let last = -1;
      const spacing=paragraphMarks(doc);
      for (const range of v.visibleRanges) {
        let pos = range.from;
        while (pos <= range.to) {
          const line = doc.lineAt(pos);
          if (line.from > last) {
            const space=spacing(line);
            const kind=proseStart.test(line.text)?(space===manuscriptGap?2:1):0;
            if(space&&kind!==2)out.push(space.range(line.from));
            const diff=Math.abs(line.number-activeNumber);
            const decoration=diff>0 && diff<3 && kind>0
              ? focusMarks[kind-1][diff-1]
              : lineMarks[kind][Number(diff===0)];
            if (decoration) out.push(decoration.range(line.from));
            last = line.from;
          }
          pos = line.to + 1;
        }
      }
      this.decorations = import_view2.Decoration.set(out);
    }
    update(u) {
      const moved=this.mateDoc!==u.view.dom.ownerDocument;
      if(moved)this.bindMate();
      const root=activeRoot(u.view),changed=moved||root!==this.root;
      if(changed)this.mate.refresh();
      this.mate.update(u);
      if (root && (changed || u.docChanged || u.selectionSet || u.viewportChanged || u.geometryChanged)) {
        this.requestLamp();
      }
      if (changed) this.resetMark();
      if (root && u.docChanged) {
        this.track(u);
        if (u.transactions.some(localEdit)) {
          const desk=desks.get(root);
          desk?.remember(this.mark,u.state.doc.length);
          recordWriting(owner,u.transactions);
          desk?.reflectEdit(u.transactions);
        }
      }
      if (root && u.selectionSet && (!u.state.selection.main.empty||!u.docChanged&&!u.view.composing))desks.get(root)?.stopFlow();
      if (!changed && !root) return;
      if (!changed && !u.docChanged && !u.viewportChanged) {
        if (!u.selectionSet || this.activeLine === u.state.doc.lineAt(u.state.selection.main.head).from) return;
      }
      this.paint(root);
    }
    destroy() {
      this.resetMark();
      this.view.scrollDOM.removeEventListener("scroll", this.requestLamp);
      this.view.contentDOM.removeEventListener("compositionend", this.requestLamp);
      this.mate.destroy();mounted.delete(this);
      if(owner.studio)owner.scheduleStudio();
    }
  }, { decorations: (p) => p.decorations });
}
// No tracking, remote buttons, or network probes. Only an explicit click can
// open an external site. A missing funding URL is a supported release state.
function projectInfo(host,plugin) {
  const doc=host.ownerDocument;
  const bar=doc.createElement("footer");
  bar.className="tb-project";
  const about=doc.createElement("span");
  about.textContent="铅字 "+plugin.manifest.version+" · MIT";
  bar.append(about);
  const link=(text,url)=>{
    const a=doc.createElement("a");
    a.textContent=text;
    a.href=url;
    a.target="_blank";
    a.rel="noopener noreferrer";
    bar.append(a);
  };
  link("GitHub ↗","https://github.com/code-name007/obsidian-typebar");
  const address=plugin.manifest.fundingUrl;
  if(typeof address==="string"&&/^https:\/\/(?:www\.)?buymeacoffee\.com\/[A-Za-z0-9_-]+\/?$/.test(address)){
    link("Buy Me a Coffee ↗",address);
  }else{
    const support=doc.createElement("span");
    support.className="tb-project-later";
    support.textContent="Buy Me a Coffee · 暂未开放";
    bar.append(support);
  }
  (host.querySelector(".tb-pref")||host).append(bar);
}

var Preferences = class extends import_obsidian.PluginSettingTab {
  constructor(app, p) {
    super(app, p);
    this.owner = p;
  }
  display() {
    controls(this.containerEl, this.owner);
    addCompanionSettings(this.containerEl,this.owner);
    projectInfo(this.containerEl,this.owner);
  }
};
var PaperDialog = class extends import_obsidian.Modal {
  constructor(p) {
    super(p.app);
    this.owner = p;
  }
  onOpen() {
    this.setTitle("铅字 · 排版");
    this.modalEl.classList.add("tb-dialog");
    setMaterial(this.modalEl,this.owner.options.appearance);
    glassLevel(this.modalEl,this.owner.options.glassTint);
    this.glass=glassSurface(this.modalEl,[this.modalEl]);
    const actions = controls(this.contentEl, this.owner);
    addCompanionSettings(this.contentEl,this.owner);
    const close = actions.createEl("button", { text: "完成", type: "button", cls: "mod-cta" });
    close.onclick = () => this.close();
  }
  onClose() {
    this.glass?.destroy();
    this.contentEl.replaceChildren();
    this.owner.dialog = null;
  }
};
// One desk per Markdown view. It owns only its controls and presentation.
function writingDesk(plugin, view, root) {
  const doc=root.ownerDocument, win=doc.defaultView;
  const cm=root.querySelector(".cm-editor");
  const scope=new win.AbortController();
  const listen=(target,type,callback,options={})=>target?.addEventListener(type,callback,{...options,signal:scope.signal});
  const make=(parent,tag,cls,text)=>{
    const el=doc.createElement(tag);
    el.className=cls;
    if (text!=null) el.textContent=text;
    if (tag==="button") el.type="button";
    parent.append(el);
    return el;
  };
  const label=(el,name)=>el.setAttribute("aria-label",name);
  const button=(parent,title,icon,onClick,text="")=>{
    const el=make(parent,"button","tb-desk-key");
    label(el,title); el.title=title;
    if (icon) import_obsidian.setIcon(el,icon);
    if (text) make(el,"span","tb-key-text",text);
    el.onclick=onClick;
    return el;
  };
  const focus=()=>{ if (!dead && view.file===file) view.editor.focus() };
  const file=view.file;
  const sheet=make(root,"div","tb-paper-sheet");
  sheet.setAttribute("aria-hidden","true");
  const field=make(root,"span","tb-lamp-field");
  field.setAttribute("aria-hidden","true");
  const bar=make(root,"div","tb-desk");
  bar.setAttribute("role","group");label(bar,"写作工具");
  root.prepend(bar);
  const foot=make(root,"div","tb-desk-foot");
  const panel=make(root,"aside","tb-side");panel.hidden=true;
  const quick=make(root,"div","tb-quick");quick.hidden=true;
  const leaf=root.closest(".workspace-leaf");
  let mode="",dead=false,refreshPanel=null,leaving=null;
  let restTimer,footTimer,returnTimer,edgeTimer,previouslyPaused=false,peeking=false;
  const cancelEdge=()=>{win.clearTimeout(edgeTimer);edgeTimer=null};
  let sound=null,scene="off",keys=false,volume=24;
  let review=false;
  let active=true;
  let localKeys=null;
  const confirmMemo=e=>{
    if(mode!=="jot"||e.isComposing||e.keyCode===229||e.key!=="Enter"||!(e.ctrlKey||e.metaKey)||
      e.altKey||e.shiftKey||e.target!==panel.querySelector(".tb-jot-text"))return;
    e.preventDefault();
    e.stopPropagation();
    close();
    return false;
  };
  const releaseKeys=()=>{
    if(localKeys)plugin.app.keymap.popScope(localKeys);
    localKeys=null;
  };
  function ownKeys(event) {
    if(!mode || localKeys || !plugin.app.keymap || !(panel.contains(event.target)||quick.contains(event.target)))return;
    // In particular, Mod+Enter in the memo must not reach an editor command.
    const textControl=event.target.matches("textarea,input[type=text]");
    const inputKeys=new import_obsidian.Scope(textControl?undefined:plugin.app.scope);
    inputKeys.register([],"Escape",e=>{
      if(e.isComposing || e.keyCode===229 || !mode || !(panel.contains(e.target)||quick.contains(e.target)))return;
      e.preventDefault();e.stopPropagation();close();
      return false;
    });
    inputKeys.register(["Mod"],"Enter",confirmMemo);
    localKeys=inputKeys;
    plugin.app.keymap.pushScope(inputKeys);
  }
  try {
    const amount=plugin.app.loadLocalStorage(soundKey);
    if (Number.isFinite(amount)) volume=Math.min(100,Math.max(0,Math.round(amount)));
  } catch {plugin.warn()}
  const nav=make(bar,"div","tb-glass-set tb-studio-nav");
  nav.setAttribute("role","group");label(nav,"稿件导航");
  const files=button(nav,"切换文件","folder-open",()=>navigate(false),"文件");
  files.classList.add("tb-switch-file");
  const chapters=button(nav,"章节目录","list-tree",()=>show("chapters"),"目录");
  chapters.classList.add("tb-catalog");
  make(bar,"div","tb-spacer");
  const group=make(bar,"div","tb-glass-set");
  group.setAttribute("role","group");label(group,"稿件工具");
  const proof=button(group,"校读","book-open",toggleProof,"校读");
  proof.classList.add("tb-proof-key");
  const jot=button(group,"灵感便笺","notebook-pen",()=>show("jot"));
  const settings=button(group,"排版与配色",null,()=>show("settings"),"Aa");
  settings.classList.add("tb-type-key");
  const assistant=button(group,"打开智能体侧栏","messages-square",()=>navigate(true));
  assistant.classList.add("tb-agent");
  const expandKey=button(group,"单页全窗","maximize",exit);
  expandKey.classList.add("tb-page-window");
  function navigate(useAgent){
    if(!close(false))return;
    releaseKeys();
    if(useAgent)void plugin.showAssistant();
    else plugin.showFiles();
  }
  const counter=make(foot,"span","tb-count");
  counter.title="今日在铅字中净增的非空白字符。两次输入间隔不到一分钟时计入写作时长。";
  const footerGroup=make(foot,"div","tb-foot-actions");
  const ambient=button(footerGroup,"环境音","audio-lines",()=>show("audio"));
  const lamp=button(footerGroup,"灯光","sun-dim",()=>show("lighting"),"调灯");
  lamp.classList.add("tb-light-key");
  const resume=button(foot,"回到落笔处","corner-down-left",goBack,"回到落笔处");
  resume.classList.add("tb-resume");
  resume.hidden=true;
  const panelButtons={chapters,settings,lighting:lamp,jot,audio:ambient};
  const glass=glassSurface(root,[nav,group,footerGroup,resume,panel,quick]);
  for (const control of Object.values(panelButtons)) control.setAttribute("aria-expanded","false");
  const names={chapters:"章节目录",settings:"稿纸与排版",lighting:"灯光",jot:"灵感便笺",audio:"环境音"};
  function soundStatus(){
    const playing=!!volume && (scene!=="off"||keys);
    ambient.classList.toggle("is-audible",playing && !review);
    ambient.title=playing?("环境音 · "+(review?"暂停":scene==="off"?"打字机":scenes[scene])):"环境音";
  }
  function playback(){
    const pause=Boolean(doc.hidden||review||!active);
    if (pause!==previouslyPaused) {
      previouslyPaused=pause;
      if (pause) sound?.suspend();else sound?.resume();
    }
    soundStatus();
  }
  function applySound() {
    if (!sound && (scene!=="off"||keys) && volume>0) {
      sound=createTypebarAudio(win,()=>{
        if(dead)return;
        keys=false;scene="off";
        if(mode==="audio")refreshPanel?.();
        soundStatus();
        new import_obsidian.Notice("声音暂时无法播放，请重新开启。");
      });
      if (previouslyPaused) sound.suspend();
    }
    sound?.set(scene,keys,volume);
    soundStatus();
    if(mode==="audio")refreshPanel?.();
  }
  function updateStats() {
    const s=writingDay(plugin);
    const mins=Math.floor(s.ms/60000);
    const time=s.ms>0&&!mins?"不足 1 分钟":mins+" 分钟";
    counter.textContent="今日 "+(s.net>0?"+":"")+s.net+" 字  ·  "+time;
  }
  function revealFoot(){
    if(dead||mode)return;
    win.clearTimeout(footTimer);
    if (!root.hasAttribute("data-tb-foot")) {
      updateStats();root.dataset.tbFoot="visible";
    }
    footTimer=win.setTimeout(()=>{delete root.dataset.tbFoot},4200);
  }
  function refresh() {
    if(dead)return;
    const expand=plugin.solo===view&&active;
    const title=expand?"返回分栏":"单页全窗";
    if(expandKey.title!==title){
      label(expandKey,title);
      expandKey.title=title;
      import_obsidian.setIcon(expandKey,expand?"minimize":"maximize");
    }
    expandKey.setAttribute("aria-pressed",String(expand));
    assistant.hidden=!plugin.hasAssistant();
    // A CSS-only overlay preserves Obsidian's saved split and sidebar state.
    if (leaf && leaf===view.leaf?.containerEl) leaf.classList.toggle("tb-window",expand);
    root.classList.toggle("tb-windowed",expand&&!!leaf);
    proof.setAttribute("aria-pressed",String(review));
    const next=review?"继续写":"校读";
    proof.title=next;label(proof,next);
    proof.querySelector("span.tb-key-text").textContent=next;
    lamp.classList.toggle("is-lit",plugin.options.lamp.enabled);
    lamp.title=plugin.options.lamp.enabled?"调节灯光":"灯光已关，点此调节";
    if (root.hasAttribute("data-tb-foot")) updateStats();
    refreshPanel?.();
  }
  function goBack() {
    const item=deskItem(plugin,root);
    if (!close(false)) return;
    if (resumeWriting(item)) {
      resume.hidden=true;
      if(plugin.options.quiet)root.classList.add("tb-typing");
    }else focus();
  }
  function showReturn(away){
    if(dead)return;
    win.clearTimeout(returnTimer);
    if (!away || review) {resume.hidden=true;return}
    if (resume.hidden) returnTimer=win.setTimeout(()=>{
      if(!dead&&!review) resume.hidden=false;
    },160);
  }
  function exit() {
    if(close(false))plugin.soloWindow(view);
  }
  function toggleProof() {
    if(!close(false))return;
    const isActive=deskItem(plugin,root);
    if(isActive?.view.composing || isActive?.view.compositionStarted)return;
    review=!review;
    plugin.reflow(root,()=>{
      root.classList.toggle("tb-proof",review);
      root.classList.remove("tb-flow","tb-typing");
      root.classList.add("tb-resting");
      if (review) resume.hidden=true;
      refresh();playback();
      isActive?.requestLamp();
    });
    focus();
  }
  function close(refocus=true,force=false) {
    if(leaving && !leaving()&&!force) return false;
    releaseKeys();
    leaving=null;
    const last=mode;
    if(last){
      const pane=last==="lighting"?quick:panel;
      glass.release(pane);
      if(refocus&&!dead)glass.morph(pane,panelButtons[last],false);
      else glass.cancelMorph();
    }
    cancelEdge();
    peeking=false;
    mode="";refreshPanel=null;
    panel.hidden=quick.hidden=true;
    panel.replaceChildren();quick.replaceChildren();
    root.removeAttribute("data-tb-side");
    foot.inert=false;
    if (last) panelButtons[last].setAttribute("aria-expanded","false");
    if(refocus)focus();
    return true;
  }
  function show(key,peek=false) {
    if(dead||!Object.hasOwn(names,key))return;
    if(mode===key){close();return}
    const transfer=mode?glass.snapshot(mode==="lighting"?quick:panel):null;
    if(!close(false))return;
    mode=key;
    peeking=peek;
    stopFlow();
    delete root.dataset.tbFoot;
    root.classList.remove("tb-typing");
    root.dataset.tbSide=key;
    foot.inert=true;
    panelButtons[key].setAttribute("aria-expanded","true");
    if(key==="lighting"){
      quick.hidden=false;
      openLight();
      glass.morph(lamp,quick,true,transfer);
      return;
    }
    panel.hidden=false;
    label(panel,names[key]);
    const header=make(panel,"div","tb-side-title");
    make(header,"span","tb-side-label",names[key]);
    const back=button(header,"收起","x",()=>close());
    const body=make(panel,"div","tb-side-body");
    switch(key) {
      case "chapters": openChapters(body);break;
      case "jot": openJot(body);break;
      case "audio": openSound(body);break;
      case "settings":
        controls(body,plugin);
        addCompanionSettings(body,plugin);
        // Keep a sheet already open in another pane in sync.
        refreshPanel=()=>body.querySelector(".tb-pref")?.tbSync?.();
        break;
    }
    if(key!=="jot" && key!=="chapters")back.focus({preventScroll:true});
    if(!peek && panel.contains(doc.activeElement))ownKeys({target:doc.activeElement});
    glass.morph(panelButtons[key],panel,true,transfer);
  }
  function openChapters(body){
    const title=make(body,"div","tb-index-book",file?.basename||"未命名");
    title.title=title.textContent;
    const headings=plugin.app.metadataCache.getFileCache(file)?.headings||[];
    const position=view.editor.getCursor().line;
    const jump=(line)=>{
      close();
      const pos={line:Math.max(0,Math.min(line,view.editor.lastLine())),ch:0};
      view.editor.setCursor(pos);view.editor.scrollIntoView({from:pos,to:pos},true);
    };
    const row=(name,line,level=1)=>{
      const b=button(body,name,null,()=>jump(line),name);
      b.classList.add("tb-index-line");
      b.style.setProperty("--tb-level",Math.min(4,Math.max(0,level-1)));
      return b;
    };
    let current=row("篇首",0);
    for(const h of headings) {
      const line=h.position.start.line;
      const b=row(h.heading,line,h.level);
      if(line<=position)current=b;
    }
    current.setAttribute("aria-current","location");
    if(!headings.length)make(body,"p","tb-side-help","正文中的一级、二级等标题会显示在这里。");
    const marked=deskItem(plugin,root)?.mark;
    if(marked!=null)button(body,"回到落笔处","corner-down-left",goBack,"回到落笔处").classList.add("tb-index-return");
    body.scrollTop=Math.max(0,current.offsetTop-body.clientHeight/2);
    if(!peeking)current.focus({preventScroll:true});
  }
  function openLight() {
    label(quick,"灯光");quick.setAttribute("role","group");
    const power=button(quick,"灯光开关","power",()=>{
      const light=plugin.options.lamp;
      light.enabled=!light.enabled;
      if(light.enabled&&!light.brightness)light.brightness=lampDefaults.brightness;
      plugin.commit();
    });
    power.setAttribute("role","switch");
    const typeHolder=make(quick,"label","tb-quick-parameter tb-quick-mode");
    const direction=make(typeHolder,"select","tb-quick-select tb-direction");
    label(direction,"照射方式");
    const shortNames={down:"下照",left:"斜照",up:"上照"};
    const modes=Object.entries(lampModes).map(([key,name])=>{
      const option=make(direction,"option","",name);
      option.value=key;
      return {key,name,option};
    });
    const sizeLabels=()=>{
      const small=root.clientWidth<=410;
      for(const {option,key,name} of modes)option.textContent=small?shortNames[key]:name;
    };
    sizeLabels();
    const observer=win.ResizeObserver?new win.ResizeObserver(sizeLabels):null;
    observer?.observe(root);
    leaving=()=>{observer?.disconnect();return true};
    direction.onchange=()=>{
      const light=plugin.options.lamp;
      light.mode=direction.value;
      light.enabled=true;
      plugin.commit();
    };
    const group=make(quick,"label","tb-quick-parameter");
    const selector=make(group,"select","tb-quick-select");
    label(selector,"灯光参数");
    for(const k of Object.keys(lampRanges)) {
      make(selector,"option","",lampRanges[k][0]).value=k;
    }
    const handle=make(quick,"input","tb-quick-range");handle.type="range";
    const number=make(quick,"output","tb-quick-value");
    const color=make(quick,"label","tb-quick-color");
    color.title="灯色";
    const input=make(color,"input","tb-color-source");
    input.type="color";label(input,"灯光颜色");
    button(quick,"完成调灯","check",()=>close());
    handle.oninput=()=>{
      const light=plugin.options.lamp;
      light[selector.value]=handle.valueAsNumber;
      light.enabled=true;
      plugin.commit();
    };
    input.oninput=input.onchange=()=>{
      const next=input.value.toUpperCase();
      const light=plugin.options.lamp;
      if(light.enabled&&next===light.color)return;
      light.color=next;light.enabled=true;
      plugin.commit();
    };
    selector.onchange=()=>refreshPanel();
    refreshPanel=()=>{
      const light=plugin.options.lamp;
      const [name,min,max,unit]=lampRanges[selector.value];
      const value=light[selector.value];
      const enabled=light.enabled;
      direction.value=light.mode;
      direction.title=lampModes[light.mode];
      power.setAttribute("aria-checked",String(enabled));
      power.title=enabled?"关灯":"开灯";
      label(handle,"灯光"+name);
      handle.min=min;handle.max=max;handle.step=1;
      if(handle.valueAsNumber!==value)handle.value=value;
      handle.style.setProperty("--tb-pct",(value-min)/(max-min)*100+"%");
      number.textContent=enabled?value+unit:"已关";
      handle.setAttribute("aria-valuetext",value+unit);
      if(input.value.toUpperCase()!==light.color)input.value=light.color;
      color.style.setProperty("--tb-swatch",light.color);
    };
    refreshPanel();handle.focus({preventScroll:true});
    if(doc.activeElement===handle)ownKeys({target:handle});
  }
  function openJot(body) {
    const area=make(body,"textarea","tb-jot-text");
    label(area,"本篇灵感便笺");area.placeholder="先记下这个念头…";area.spellcheck=false;
    const info=make(body,"div","tb-jot-note");
    const status=make(info,"span","tb-jot-state","仅存本机，独立于正文");
    status.setAttribute("role","status");
    button(info,"完成","check",()=>close(),"完成");
    let stored="",failed=false;
    const pending=plugin.failedJots.get(file);
    let rescue=pending;
    const clearBackup=()=>{if(rescue&&plugin.failedJots.get(file)===rescue)plugin.failedJots.delete(file)};
    const saveBackup=()=>{
      rescue={text:area.value,original:stored};
      plugin.failedJots.set(file,rescue);
    };
    try {
      if(!file?.path)throw new Error();
      stored=jotAt(jotEntries(plugin),file.path)?.text??"";
      area.value=pending?.text??stored;
      if(pending)stored=pending.original;
    }catch {
      if(pending){
        area.value=pending.text;area.readOnly=true;
        status.textContent="本机暂时无法保存。请先复制暂存的便笺。";
        return;
      }
      area.disabled=true;
      status.textContent="便笺暂时无法读取，请稍后重试。";
      return;
    }
    const retry=make(body,"div","tb-jot-recovery");
    retry.hidden=true;
    button(retry,"复制并收起","copy",async()=>{
      const backup=area.value;
      try {
        await win.navigator.clipboard.writeText(backup);
        if(dead||area.value!==backup||!panel.contains(area))return;
        clearBackup();
        leaving=null;
        close();
        new import_obsidian.Notice("未保存的便笺已复制到剪贴板。");
      }catch{
        if(dead||area.value!==backup||!panel.contains(area))return;
        area.focus();area.select();
        status.textContent="请手动复制已选文字。";
      }
    },"复制并收起");
    const persist=()=>{
      if(area.value===stored){
        clearBackup();
        if(!retry.hidden){
          retry.hidden=true;failed=false;
          status.classList.remove("is-error");
          status.textContent="本机内容未变";
        }
        return true;
      }
      try {
        if(!writeJot(plugin,file.path,area.value,stored)){
          saveBackup();
          retry.hidden=false;
          status.textContent="便笺已在别处更改，请先复制新内容。";
          status.classList.add("is-error");return false;
        }
        stored=area.value;
        clearBackup();
        failed=false;retry.hidden=true;
        status.classList.remove("is-error");
        status.textContent="已存本机，独立于正文";
        return true;
      } catch {
        retry.hidden=false;
        saveBackup();
        status.textContent="暂存于本次会话，请复制或重试。";
        status.classList.add("is-error");
        if(!failed)new import_obsidian.Notice("便笺尚未保存，请先复制内容。");
        failed=true;
        return false;
      }
    };
    area.oninput=e=>{if(!e.isComposing)persist()};
    area.oncompositionend=persist;
    leaving=persist;
    area.focus({preventScroll:true});
    if(doc.activeElement===area) ownKeys({target:area});
    if(pending){
      retry.hidden=false;
      status.classList.add("is-error");
      status.textContent="已找回暂存。点完成重试保存，或复制并收起。";
    }
    area.setSelectionRange(area.value.length,area.value.length);
  }
  function openSound(body) {
    const list=make(body,"div","tb-sound-list");
    const icons={off:"volume-x",rain:"cloud-rain",fire:"flame",train:"train-front",clock:"clock"};
    const items=Object.entries(scenes).map(([key,name])=>{
      const b=button(list,name,icons[key],()=>{scene=key;applySound()},key==="off"?"无环境音":name);
      return {b,key};
    });
    const keysButton=button(body,"打字机声","keyboard",()=>{keys=!keys;applySound()},"打字与回车声");
    keysButton.classList.add("tb-sound-keys");
    keysButton.setAttribute("role","switch");
    make(keysButton,"i","tb-switch");
    const r=make(body,"div","tb-sound-volume");
    make(r,"span","","音量");
    const slider=make(r,"input","tb-quick-range");slider.type="range";
    label(slider,"声音音量");slider.min=0;slider.max=100;
    const amount=make(r,"output","tb-quick-value");
    slider.oninput=()=>{volume=slider.valueAsNumber;applySound()};
    slider.onchange=()=>{try{saveVerified(plugin,soundKey,volume)}catch{plugin.warn("本次音量未能确认保存。")}};
    const msg=make(body,"p","tb-side-help");
    refreshPanel=()=>{
      items.forEach(({b,key})=>b.setAttribute("aria-pressed",String(scene===key)));
      keysButton.setAttribute("aria-checked",String(keys));
      slider.value=volume;slider.style.setProperty("--tb-pct",volume+"%");
      amount.value=volume+"%";
      msg.textContent=review?"校读中已暂停声音。":"仅本次写作生效，退出后静音。";
    };
    refreshPanel();
  }
  function stopFlow(){
    win.clearTimeout(restTimer);
    root.classList.remove("tb-flow");
    root.classList.add("tb-resting");
  }
  function writing(){
    if(dead)return;
    cancelEdge();
    if(mode&&!close(false))return;
    glass.cancelMorph();
    delete root.dataset.tbFoot;
    resume.hidden=true;
    root.classList.add("tb-typing");
    if (review)return;
    root.classList.add("tb-flow");
    root.classList.remove("tb-resting");
    win.clearTimeout(restTimer);
    restTimer=win.setTimeout(stopFlow,4400);
  }
  function reflectEdit(transactions) {
    writing();
    if(review || !keys || !sound)return;
    // CodeMirror consumes Enter before a browser can emit an input event.
    // Match only local keystrokes, without passing manuscript text to audio.
    for(const tr of transactions) {
      if(!localEdit(tr))continue;
      const kind=tr.annotation(import_state2.Transaction.userEvent)||"";
      const composing=tr.isUserEvent("input.type.compose") || tr.isUserEvent("input.compose");
      if(composing || !/^(?:input(?:\.type)?|delete(?:\.selection|\.backward|\.forward)?)$/.test(kind))continue;
      let line=false;
      if(kind.startsWith("input"))tr.changes.iterChanges((_a,_b,_c,_d,insert)=>{
        if(insert.lines>1)line=true;
      });
      sound.hit(line);
      break;
    }
  }
  function onInput(e){
    if(!e.target.closest?.(".cm-content"))return;
    writing();
    if(e.isComposing||review)return;
    if(e.type==="compositionend"){
      if(!e.data)return;
      if(keys)sound?.hit(false);
    }
    const n=plugin.options.strike;
    if(!n||win.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const line=cm.querySelector(".tb-current,.cm-activeLine");
    line?.animate?.([{translate:"0 "+(-n*.009)+"px"},{translate:"0 0"}],{duration:105,easing:"ease-out"});
  }
  function wake(){
    root.classList.remove("tb-typing");
  }
  function edge(event) {
    if(event.pointerType==="touch"&&event.type!=="pointerdown")return;
    if(peeking && mode==="chapters" && event.clientX>panel.getBoundingClientRect().right+18)close(false);
    if(mode)return;
    const box=root.getBoundingClientRect();
    const y=event.clientY-box.top;
    if(y<=Math.max(54,bar.offsetHeight)) wake();
    else if(y>=box.height-64)revealFoot();
    // Deliberate dwell only, with no focus capture, keyboard changes or reflow.
    if(event.type!=="pointermove" || event.pointerType!=="mouse" || event.buttons ||
       box.width<900 || event.clientX-box.left>11 || y<84 || y>box.height-84 ||
       !plugin.options.quiet || !root.classList.contains("tb-windowed")){
      cancelEdge();
      return;
    }
    if(!edgeTimer)edgeTimer=win.setTimeout(()=>{
      edgeTimer=null;
      const editor=deskItem(plugin,root)?.view;
      if(dead || mode || !active || !editor?.state.selection.main.empty || editor.composing || editor.compositionStarted)return;
      show("chapters",true);
    },400);
  }
  function escape(e) {
    if (e.key!=="Escape" || e.isComposing || e.keyCode===229 || e.defaultPrevented) return;
    const item=deskItem(plugin,root);
    if(item?.view.composing||item?.view.compositionStarted)return;
    if(mode) {
      e.preventDefault();e.stopPropagation();close();return;
    }
    // Leave editor shortcuts, selections, suggestions, and inline title editing alone.
    if (!e.target.closest?.(".cm-content") || !item?.view.state.selection.main.empty ||
        doc.querySelector(".suggestion-container:not([style*='display: none']),.modal-container,.cm-tooltip-autocomplete") ||
        cm.querySelector(".cm-vim-panel,.cm-fat-cursor")) return;
    if (review || root.classList.contains("tb-windowed")){
      e.preventDefault();e.stopPropagation();
      if(review)toggleProof();else exit();
    }
  }
  listen(quick,"focusin",ownKeys);
  listen(quick,"focusout",releaseKeys);
  listen(panel,"focusin",ownKeys);
  listen(panel,"focusout",releaseKeys);
  listen(root,"keydown",escape);
  listen(root,"pointermove",edge,{passive:true});
  listen(root,"pointerleave",()=>{cancelEdge();if(peeking)close(false)},{passive:true});
  listen(panel,"pointerdown",()=>{peeking=false},{passive:true});
  listen(root,"pointerdown",edge,{passive:true});
  listen(cm,"input",onInput,{capture:true});
  listen(cm,"compositionend",onInput);
  listen(cm,"compositionstart",writing);
  listen(cm,"pointerdown",()=>{
    if(mode)close(false);
    stopFlow();
  },{capture:true});
  for(const evt of ["wheel","touchmove"])listen(cm,evt,stopFlow,{passive:true});
  listen(bar,"focusin",wake);
  listen(foot,"focusin",revealFoot);
  listen(doc,"visibilitychange",playback);
  const api={
    refresh,show,close,toggleProof,showReturn,reflectEdit,stopFlow,material:glass.material,
    yieldKeys(){
      if(!root.contains(doc.activeElement))releaseKeys();
      cancelEdge();
    },
    remember(mark,length){plugin.remember(view,file,mark,length)},
    activate(isActive) {
      if(active===isActive){
        if(root.classList.contains("tb-windowed")!==!!(isActive&&plugin.solo===view&&leaf))refresh();
        return;
      }
      active=isActive;
      if(!active) {
        stopFlow();
        if(mode) close(false);
        if(plugin.writingStats)plugin.writingStats.previous=0;
      }
      refresh();
      playback();
    },
    destroy(){
      dead=true;
      scope.abort();
      cancelEdge();
      win.clearTimeout(footTimer);win.clearTimeout(restTimer);win.clearTimeout(returnTimer);
      sound?.destroy();sound=null;
      close(false,true);
      if(plugin.writingStats)plugin.writingStats.previous=0;
      flushDay(plugin);
      leaf?.classList.remove("tb-window");
      root.classList.remove("tb-windowed","tb-resting","tb-flow","tb-proof");
      delete root.dataset.tbFoot;
      glass.destroy();
      dropLamp(field);
      for (const el of [bar,foot,panel,quick,sheet,field])el.remove();
      desks.delete(root);
    }
  };
  desks.set(root,api);
  refresh();
  return api;
}

// One switch per vault and device. Obsidian keeps ownership of its layout,
// Markdown editors, tabs and non-Markdown panes.
const studioKey="typebar.local.studio.1";
const studioShellProps=["--tb-studio-bg","--tb-studio-ink","--tb-studio-accent"];
function normalLeaf(workspace,leaf) {
  if(!leaf)return false;
  const area=leaf.getRoot?.();
  if(area && (area===workspace.leftSplit||area===workspace.rightSplit))return false;
  return !leaf.containerEl?.closest?.(".workspace-split.mod-left-split,.workspace-split.mod-right-split");
}
function studioBody(workspace){
  const base=workspace.containerEl;
  return base?.closest?.(".app-container")||base||null;
}
function studioMarkdown(workspace) {
  return (workspace.getLeavesOfType?.("markdown")||[]).filter(leaf=>
    normalLeaf(workspace,leaf)&&!leaf.isDeferred&&leaf.view?.getMode&&
    (!leaf.view.getViewType||leaf.view.getViewType()==="markdown"));
}
function tintWorkspace(host,o){
  const r=studioRooms[roomFor(o)];
  const colors=[r.base,r.ink,r.accent];
  for(let i=0;i<colors.length;i++)if(host.style.getPropertyValue(studioShellProps[i])!==colors[i])
    host.style.setProperty(studioShellProps[i],colors[i]);
  if(!host.classList.contains("tb-studio"))host.classList.add("tb-studio");
}
function clearWorkspace(host) {
  host.classList.remove("tb-studio");
  for(const prop of studioShellProps)host.style.removeProperty(prop);
}
function studioViewRoot(view,reading=false){
  const parent=view?.contentEl||view?.containerEl;
  if(!parent)return null;
  const selector=reading?".markdown-reading-view":ROOT;
  // Do not enter Markdown embedded inside an agent, callout, or other editor.
  const root=parent.querySelector(":scope > "+selector);
  if(root)return root;
  const nested=parent.querySelector(selector);
  return nested&&!nested.parentElement?.closest?.(".markdown-embed,.internal-embed,.cm-editor,.markdown-preview-view")?nested:null;
}
// Obsidian can render a single Return as <br> inside a single paragraph.
// Give its next line a zero-width strut. An empty inline box preserves text
// when selecting/copying, unlike an extra block or an inserted line break.
function readingBreaks(root){
  const d=root.ownerDocument,Watch=d?.defaultView?.MutationObserver;
  if(!Watch||!root.querySelectorAll)return ()=>{};
  const cls="tb-return-space",owned=new WeakSet();
  const main=".markdown-reading-view.tb-reading>.markdown-preview-view>.markdown-preview-sizer>div.el-p>p";
  function decorate(br){
    if(!br.parentElement?.matches(main)||br.closest(".markdown-reading-view")!==root)return;
    const next=br.nextSibling;
    if(!next||next.nodeName==="BR"||owned.has(next))return;
    const gap=d.createElement("span");
    owned.add(gap);
    gap.className=cls;
    gap.setAttribute("data-tb-return","");
    gap.setAttribute("aria-hidden","true");
    br.after(gap);
  }
  function visit(node){
    if(node.nodeType!==1||owned.has(node))return;
    if(node.nodeName==="BR")decorate(node);
    else for(const br of node.querySelectorAll("br"))decorate(br);
  }
  const observer=new Watch(records=>{
    for(const change of records){
      if(change.target.nodeName==="P"&&change.target.matches(main)){
        // A partial render may replace text after the break, or remove it.
        if(change.addedNodes.length===1&&owned.has(change.addedNodes[0]))continue;
        for(const gap of change.target.querySelectorAll(":scope > ."+cls)){
          if(owned.has(gap)&&(gap.previousSibling?.nodeName!=="BR"||!gap.nextSibling||gap.nextSibling.nodeName==="BR"))gap.remove();
        }
        visit(change.target);
      }else for(const element of change.addedNodes)visit(element);
    }
  });
  visit(root);
  observer.observe(root,{childList:true,subtree:true});
  return ()=>{
    observer.disconnect();
    for(const marker of root.querySelectorAll("."+cls))if(owned.has(marker))marker.remove();
  };
}

function studioReader(view,p) {
  const root=studioViewRoot(view,true);
  if(!root)return null;
  const item={
    root,doc:root.ownerDocument,file:view.file,
    paint(){
      root.classList.add("tb-reading");
      dress(root,p.options,p);
    },
    destroy(){
      item.releaseBreaks?.();
      root.classList.remove("tb-reading");
      undress(root);
    }
  };
  item.paint();
  item.releaseBreaks=readingBreaks(root);
  return item;
}

var Typebar = class extends import_obsidian.Plugin {
  onload() {
    this.mobile = !!import_obsidian.Platform.isMobile;
    this.options = defaults(this.mobile);
    try {
      const current = this.app.loadLocalStorage(storageKey);
      const prev = current == null ? this.app.loadLocalStorage(legacyKey) : null;
      this.options = current==null&&prev==null ? writerStart(this.mobile) : validate(current ?? prev, this.mobile);
      if (prev != null) {
        this.options.paper = "carbon";
        saveVerified(this,storageKey,this.options);
      }
    } catch {
      this.warn();
    }
    this.savedOptions=JSON.parse(JSON.stringify(this.options));
    this.metrics = metrics(this.options);
    this.writingStats=null;
    this.mounted = /* @__PURE__ */ new Set();
    this.pages = /* @__PURE__ */ new Map();
    this.initStudio();
    this.loadedMates=true;
    this.mates=TypebarMates.safe();
    try{this.mates=TypebarMates.safe(this.app.loadLocalStorage(mateStorage))}catch{this.warn("伴写设置暂时无法读取，原记录会保留。")}
    this.savedMates=JSON.parse(JSON.stringify(this.mates));
    this.addCommand({
      id:"write-with-rex",name:"用小霸王龙写作",icon:"footprints",
      editorCheckCallback:(check,editor,view)=>{
        if(!(view instanceof import_obsidian.MarkdownView)||view.getMode()!=="source")return false;
        if(check)return true;
        this.ensureWriting(view);
        if(this.pages.has(view)){
          this.mates.on=true;this.mates.kind="round";this.mates.mode="follow";
          this.commitMates();
        }
        return true;
      }
    });
    this.addCommand({id:"companion",name:"伴写设置",icon:"paw-print",callback:()=>this.showMates()});

    this.registerEditorExtension(this.editorExtensions());
    for (const [id,name,icon] of [
      ["lighting","调节灯光","sun-dim"],["jot","灵感便笺","notebook-pen"],
      ["proof","切换校读","book-open"],["audio","环境音","audio-lines"],
      ["chapters","章节目录","panel-left"],["settings","写作风格","type"]
    ]) {
      this.addCommand({ id, name, icon, checkCallback: (check)=>{
        const view=this.app.workspace.getActiveViewOfType(import_obsidian.MarkdownView);
        if(!view||view.getMode()!=="source")return false;
        if(check)return true;
        this.ensureWriting(view);
        const desk=this.pages.get(view)?.desk;
        if(!desk)return false;
        if(id==="proof")desk.toggleProof();else desk.show(id);
        return true;
      }});
    }
    this.ribbon=this.addRibbonIcon("type","铅字 · 开启沉浸写作主题",()=>this.setStudio(!this.studio));
    this.updateRibbon();
    this.addCommand({
      id:"toggle",name:"进入或退出沉浸写作主题",icon:"type",
      callback:()=>this.setStudio(!this.studio)
    });
    this.addCommand({
      id:"page-window",name:"单页全窗或返回分栏",icon:"maximize",
      editorCheckCallback:(check,editor,view)=>{
        if(!(view instanceof import_obsidian.MarkdownView)||view.getMode()!=="source")return false;
        if(!check){this.ensureWriting(view);this.soloWindow(view)}
        return true;
      }
    });
    this.addCommand({ id: "layout", name: "调整字模与稿纸", icon: "sliders-horizontal", callback: () => {
      if (this.dialog) return;
      this.dialog = new PaperDialog(this);
      this.dialog.open();
    } });
    this.addCommand({
      id: "return-to-writing",
      name: "回到落笔处",
      icon: "corner-down-left",
      editorCheckCallback: (check, editor, view) => {
        if (!(view instanceof import_obsidian.MarkdownView) || view.getMode() !== "source") return false;
        const entry = this.pages.get(view);
        if (!entry || entry.file !== view.file || view.leaf?.view !== view || !view.containerEl.contains(entry.root)) return false;
        for (const item of this.mounted) {
          const cm = item.view;
          if (item.root !== entry.root || activeRoot(cm) !== entry.root) continue;
          if (cm.composing || cm.compositionStarted) return false;
          if (check) return true;
          if (item.mark == null) {
            new import_obsidian.Notice("本页还没有落笔位置。");
            return true;
          }
          return resumeWriting(item);
        }
        return false;
      }
    });
    for (const [k, title] of Object.entries(labels)) {
      this.addCommand({
        id: k,
        name: "切换" + title,
        icon: icons[k],
        editorCheckCallback: (check, editor, view) => {
          if (!(view instanceof import_obsidian.MarkdownView) || view.getMode() !== "source" || !this.pages.has(view)) return false;
          if (!check) {
            this.options[k] = !this.options[k];
            this.commit();
            new import_obsidian.Notice(title + (this.options[k] ? "已开启" : "已关闭"));
          }
          return true;
        }
      });
    }
    this.addCommand({id:"workspace-appearance",name:"全局主题与液态玻璃",icon:"palette",callback:()=>{
      if(this.dialog)return;
      this.dialog=new PaperDialog(this);
      this.dialog.open();
      this.dialog?.contentEl?.querySelector(".tb-tab[aria-label='界面']")?.click();
    }});
    this.addSettingTab(new Preferences(this.app, this));
    for (const event of ["layout-change", "file-open", "active-leaf-change", "window-open", "window-close"]) {
      this.registerEvent(this.app.workspace.on(event, () => this.scheduleStudio()));
    }
    if(this.app.workspace.onLayoutReady)this.app.workspace.onLayoutReady(()=>{
      if(!this.studioStopped&&(this.studio||hasPinnedTheme(this)))this.scheduleStudio();
    });
    this.registerEvent(this.app.workspace.on("css-change",()=>this.themeChanged()));
    // Obsidian can switch light/dark bases independently of theme updates.
    this.onHostModeChange=()=>{if(this.options.appearance.mode==="host")this.themeChanged()};
    if (this.app.vault?.on) this.registerEvent(this.app.vault.on("rename",(file,path)=>moveJot(this,file,path)));
  }
  writerDefaults(pad=this.mobile){return writerStart(pad)}
  editorExtensions(){
    return [
      typography(this.mounted,this),
      typebarFollow(view=>{
        const root=activeRoot(view);
        return !!root && this.options.follow && !root.classList.contains("tb-proof");
      })
    ];
  }
  showMates(){
    if(this.companionDialog)return;
    this.companionDialog=new CompanionSettings(this);this.companionDialog.open();
  }
  commitMates(){
    try{savePreference(this,mateStorage,this.mates,"savedMates")}catch{this.warn("伴写设置暂时只在本次会话生效。")}
    for(const item of this.mounted)item.mate.refresh();
  }
  readStyles() {
    try {
      const stored=rawStyles(this);
      const entries=[];
      for(const item of stored){
        const name=styleName(item?.name);
        if(!name||!isRecord(item.settings))continue;
        const options=validate(item.settings,this.mobile);
        if(options.lamp&&!item.settings.lamp?.mode)options.lamp.mode="up";
        if(typeof item.settings.lamp?.enabled!=="boolean"&&item.settings.paper!=="lamp")delete options.lamp;
        // Pre-2.0 styles inherit the current workspace and glass preferences.
        if(!isRecord(item.settings.appearance))delete options.appearance;
        const entry={name,settings:captureStyle(options)};
        // Compare against the version actually shown to the user when they
        // pressed Update. Keep this stamp out of saved data and exported styles.
        Object.defineProperty(entry,"revision",{value:JSON.stringify(item)});
        entries.push(entry);
      }
      return entries;
    } catch {
      this.warn("风格列表暂时无法读取，已保留原有记录。");
      return null;
    }
  }
  saveStyle(name,overwrite,expected) {
    name=styleName(name);
    if(!name)return "error";
    try {
      const entries=rawStyles(this).slice();
      const matches=[];
      for(let i=0;i<entries.length;i++)if(styleName(entries[i]?.name)===name)matches.push(i);
      if(matches.length>1)return "ambiguous";
      const index=matches[0],old=entries[index];
      if(index!=null&&!overwrite)return "duplicate";
      if(expected&&(!old||expected.revision!==JSON.stringify(old)))return "stale";
      if(index!=null&&!isRecord(old?.settings))return "ambiguous";
      const chosen=captureStyle(this.options);
      if(index==null)entries.push({name,settings:chosen});
      else {
        // Only replace the chosen style. Keep metadata and fields outside
        // this version's schema without rewriting unrelated rows.
        const settings={...old.settings,...chosen};
        if(isRecord(old.settings.lamp))settings.lamp={...old.settings.lamp,...chosen.lamp};
        if(isRecord(old.settings.appearance))settings.appearance={...old.settings.appearance,...chosen.appearance};
        if(isRecord(old.settings.colors))settings.colors={...old.settings.colors,...chosen.colors};
        entries[index]={...old,name,settings};
      }
      saveVerified(this,styleStorage,entries);
      return "saved";
    } catch {
      this.warn("风格未能确认保存。请检查本机存储空间后重试。");
      return "error";
    }
  }
  warn(message="铅字暂时无法存取本机排版偏好。") {
    this.warnings??=new Set();
    if(this.warnings.has(message))return;
    this.warnings.add(message);
    new import_obsidian.Notice(message);
  }
  commit() {
    try {
      savePreference(this,storageKey,this.options,"savedOptions");
    } catch {
      this.warn("排版设置未能确认保存，当前窗口仍可继续写作。");
    }
    this.refreshWorkspace();
    const material=this.options.appearance.glass+":"+this.options.appearance.still;
    const next = metrics(this.options);
    for (const { root,desk } of this.pages.values()) {
      if (next === this.metrics) dress(root, this.options,this);
      else this.reflow(root, () => dress(root, this.options,this));
      desk?.refresh();
    }
    if(material!==this.glassKey){
      this.glassKey=material;
      for(const entry of this.pages.values())entry.desk?.material?.();
      this.dialog?.glass?.material?.();
    }
    this.metrics = next;
    for(const e of this.readers.values())e.paint();
    for (const item of this.mounted) item.requestLamp();
  }
  reflow(root, change, keepPosition = true) {
    const main = root.querySelector(".cm-editor");
    const item = Array.from(this.mounted).find((m) => m.view.dom === main);
    const view = item?.view, state = view?.state;
    const snapshot = keepPosition && view?.inView && !view.composing && !view.compositionStarted ? view.scrollSnapshot?.() : null;
    change();
    if (!item || !root.isConnected) return;
    queueMicrotask(() => {
      if (!this.mounted.has(item)) return;
      if (!view.composing && !view.compositionStarted) {
        view.dispatch(snapshot && state === view.state ? { effects: snapshot } : {});
      }
      view.requestMeasure();
    });
  }
  detach(view, keepPosition = false) {
    const entry = this.pages.get(view);
    if (!entry) return;
    const root = entry.root;
    if(this.solo===view)this.solo=null;
    if(this.lastWriter===view)this.lastWriter=null;
    for (const item of this.mounted) if (item.root === root) item.resetMark();
    this.reflow(root, () => {
      entry.desk?.destroy();
      root.classList.remove("tb-writing");
      for(const item of this.mounted)if(item.root===root)item.mate.refresh();
      undress(root);
      this.pages.delete(view);
    }, keepPosition);
  }
  initStudio(){
    this.studio=false;
    this.studioStopped=false;
    this.printFonts=new Map();
    this.studioFrame=null;
    this.studioQueued=false;
    this.studioObservers=new Map();
    this.studioHosts=new Set();
    this.uiBindings=new Map();
    this.nativeColors=new WeakMap();
    this.lookSignature="";
    this.glassKey="";
    this.readers=new Map();
    this.lastWriter=null;
    this.solo=null;
    this.spots=new WeakMap();
    this.failedJots=new WeakMap();
    try{this.studio=this.app.loadLocalStorage(studioKey)===true}catch{this.warn()}
  }
  updateRibbon(){
    const label=this.studio?"铅字 · 关闭沉浸写作主题":"铅字 · 开启沉浸写作主题";
    if(!this.ribbon?.setAttribute)return;
    this.ribbon.setAttribute("aria-label",label);
    this.ribbon.setAttribute("aria-pressed",String(this.studio));
    this.ribbon.classList.toggle("is-active",this.studio);
    this.ribbon.classList.add("tb-studio-toggle");
  }
  setStudio(next,persist=true){
    if(this.studioStopped)return;
    this.solo=null;
    this.studio=!!next;
    if(persist){
      try{saveVerified(this,studioKey,this.studio)}catch{this.warn("沉浸模式开关暂时只在本次会话生效。")}
    }
    this.updateRibbon();
    if(this.studio) {
      this.sweep();
      this.scheduleStudio();
    }else{
      this.stopStudio();
    }
  }
  stopStudio(){
    this.assistantRequest=null;
    this.cancelStudioFrame();
    for(const holder of this.studioObservers.values())holder.observer.disconnect();
    this.studioObservers.clear();
    for(const view of Array.from(this.pages.keys()))this.detach(view,true);
    for(const entry of this.readers.values())entry.destroy();
    this.readers.clear();
    this.releaseWorkspace();
    if(hasPinnedTheme(this))this.updateStudioHosts([]);
    this.lastWriter=null;this.solo=null;
    this.spots=new WeakMap();
    if(!this.dialog)for(const bank of this.printFonts.values())bank.close();
  }
  cancelStudioFrame(){
    if(this.studioFrame)this.studioFrame.win.cancelAnimationFrame(this.studioFrame.id);
    this.studioFrame=null;
  }
  scheduleStudio(){
    if(this.studioStopped||(!this.studio&&!this.pages.size&&!hasPinnedTheme(this))||this.studioQueued)return;
    this.studioQueued=true;
    queueMicrotask(()=>{
      this.studioQueued=false;
      if(this.studioStopped||(!this.studio&&!this.pages.size&&!hasPinnedTheme(this)))return;
      this.sweep();
      // Deferred views can swap their DOM immediately after the file event.
      const win=this.app.workspace.containerEl?.ownerDocument?.defaultView;
      if((!this.studio&&!hasPinnedTheme(this))||!win||this.studioFrame)return;
      this.studioFrame={win,id:win.requestAnimationFrame(()=>{
        this.studioFrame=null;
        if(!this.studioStopped&&(this.studio||hasPinnedTheme(this)))this.sweep();
      })};
    });
  }
  releaseWorkspace(){
    for(const binding of this.uiBindings.values())binding.destroy();
    this.uiBindings.clear();this.studioHosts.clear();
    this.nativeColors=new WeakMap();this.lookSignature="";
  }
  themeChanged(){
    if(this.studioStopped)return;
    this.nativeColors=new WeakMap();
    for(const binding of this.uiBindings.values())binding.paint(this.options);
    if(this.options.appearance.mode==="host"){
      for(const {root,desk} of this.pages.values()){dress(root,this.options,this);desk?.refresh()}
      for(const entry of this.readers.values())entry.paint();
      this.dialog?.contentEl?.querySelector(".tb-pref")?.tbSync?.();
    }
    for(const item of this.mounted)if(item.root)item.view.requestMeasure();
  }
  refreshWorkspace(){
    if(!this.uiBindings||this.studioStopped)return;
    const o=this.options;
    const signature=[roomFor(o),o.appearance.mode,o.appearance.glass,o.appearance.still,o.appearance.pinned].join("/");
    if(this.lookSignature===signature)return;
    this.lookSignature=signature;
    this.nativeColors=new WeakMap();
    if(this.studio||hasPinnedTheme(this))this.updateStudioHosts(studioMarkdown(this.app.workspace));
    else if(this.uiBindings.size)this.releaseWorkspace();
  }
  updateStudioHosts(leaves){
    const ws=this.app.workspace;
    const hosts=new Set();
    const host=studioBody(ws);
    if(host)hosts.add(host);
    const include=leaf=>{
      const win=leaf?.containerEl?.closest?.(".app-container");
      if(win&&win.ownerDocument!==host?.ownerDocument)hosts.add(win);
    };
    for(const leaf of leaves)include(leaf);
    ws.iterateAllLeaves?.(include);
    for(const [el,binding] of this.uiBindings)if(!hosts.has(el)){
      binding.destroy();this.uiBindings.delete(el);this.nativeColors.delete(el.ownerDocument);
    }
    for(const el of hosts){
      if(!this.uiBindings.has(el))this.uiBindings.set(el,bindWorkspace(el,this.onHostModeChange));
      this.uiBindings.get(el).paint(this.options);
    }
    this.studioHosts=hosts;
  }
  watchRoot(view){
    const parent=view.contentEl||view.containerEl;
    const main=studioViewRoot(view);
    const preview=studioViewRoot(view,true);
    const prev=this.studioObservers.get(view);
    if(prev&&prev.doc===parent?.ownerDocument&&prev.parent===parent&&prev.main===main&&prev.preview===preview)return;
    prev?.observer.disconnect();
    const Watch=parent?.ownerDocument?.defaultView?.MutationObserver;
    if(!Watch)return;
    // Observe only the container and editor shell. Never follow the typing DOM.
    const observer=new Watch(records=>{
      if(records.some(r=>r.type==="attributes"||r.target===parent||
        [...r.addedNodes,...r.removedNodes].some(node=>node.matches?.(".cm-editor"))))this.scheduleStudio();
    });
    observer.observe(parent,{childList:true});
    for(const t of [main,preview])if(t)observer.observe(t,{childList:t===main,attributes:true,attributeFilter:["style","hidden"]});
    this.studioObservers.set(view,{parent,main,preview,observer,doc:parent.ownerDocument});
  }
  soloWindow(view){
    if(!this.pages.has(view))return;
    this.solo=this.solo===view?null:view;
    for(const entry of this.pages.values())entry.desk?.refresh();
    this.scheduleStudio();
  }
  ensureWriting(view) {
    if(!this.studio)this.setStudio(true);
    else this.sweep();
    if(view&&!this.pages.has(view)&&view.getMode?.()==="source"&&normalLeaf(this.app.workspace,view.leaf))this.attach(view);
    return this.pages.get(view);
  }
  // These actions call only Obsidian navigation. They never send a prompt.
  showFiles(){
    this.solo=null;
    this.sweep();
    const commands=this.app.commands;
    try{
      if(commands?.commands?.["switcher:open"]&&commands.executeCommandById("switcher:open")!==false)return;
    }catch{/* The native explorer is still available when the switcher is missing. */}
    const ws=this.app.workspace;
    const explorer=ws.getLeavesOfType("file-explorer")[0];
    if(explorer)Promise.resolve().then(()=>{
      if(!this.studioStopped&&ws.getLeavesOfType("file-explorer").includes(explorer))return ws.revealLeaf(explorer);
    }).catch(()=>{
      if(!this.studioStopped)new import_obsidian.Notice("文件列表暂时无法打开，请使用快速切换。");
    });
    else new import_obsidian.Notice("请在 Obsidian 启用文件列表或快速切换。");
  }
  hasAssistant(){
    return !!this.app.workspace.getLeavesOfType?.("claudian-view")?.some(l=>l.view?.getViewType?.()==="claudian-view") ||
      !!this.app.commands?.commands?.["realclaudian:open-view"];
  }
  async showAssistant(){
    if(this.studioStopped)return;
    this.solo=null;
    this.sweep();
    const ws=this.app.workspace,start=ws.activeLeaf,startView=start?.view,startFile=startView?.file;
    const token=this.assistantRequest={};
    const current=()=>this.assistantRequest===token&&!this.studioStopped;
    try{
      const choices=ws.getLeavesOfType("claudian-view").filter(l=>l.view?.getViewType?.()==="claudian-view");
      const leaf=choices.find(l=>!normalLeaf(ws,l))??choices[0];
      if(leaf){
        const target=leaf.view;
        await ws.revealLeaf(leaf);
        // The user may have switched files without changing the leaf itself.
        if(!current()||start?.view!==startView||startView?.file!==startFile||
           (ws.activeLeaf!==start&&ws.activeLeaf!==leaf)||leaf.view!==target||
           leaf.containerEl?.isConnected===false||target?.getViewType?.()!=="claudian-view"||
           !ws.getLeavesOfType("claudian-view").includes(leaf))return;
        ws.setActiveLeaf(leaf,{focus:true});
      }else if(this.app.commands?.commands?.["realclaudian:open-view"]){
        if(this.app.commands.executeCommandById("realclaudian:open-view")===false)
          new import_obsidian.Notice("智能体暂时无法打开，请从侧栏重试。");
      }else new import_obsidian.Notice("请从侧栏打开智能体。");
    }catch{
      if(current())new import_obsidian.Notice("智能体面板暂时无法打开，稿件仍在写作模式。");
    }finally{
      if(current())this.assistantRequest=null;
    }
  }
  remember(view,file,position,length){
    if(!this.studio||!file||view.file!==file||this.pages.get(view)?.file!==file)return;
    if(Number.isInteger(position))this.spots.set(file,{position,length});
    else this.spots.delete(file);
  }
  restoreSpot(view,entry) {
    if(!this.studio||!entry.file||this.pages.get(view)!==entry||view.file!==entry.file)return;
    const spot=this.spots.get(entry.file);
    if(!spot)return;
    const item=deskItem(this,entry.root);
    if(!item || item.mark!=null || item.view.state.doc.length!==spot.length || spot.position>spot.length)return;
    item.mark=spot.position;
    item.requestLamp();
  }
  sweep(){
    if(this.studioStopped||this.sweeping||(!this.studio&&!this.pages.size&&!hasPinnedTheme(this)))return;
    this.sweeping=true;
    try{
      if(!this.studio&&hasPinnedTheme(this)){this.updateStudioHosts([]);return}
      const ws=this.app.workspace, leaves=studioMarkdown(ws);
      const present=new Set(leaves.map(l=>l.view));
      const active=ws.activeLeaf;
      if(this.studio)this.updateStudioHosts(leaves);
      for(const [v,holder] of this.studioObservers)if(!present.has(v)){
        holder.observer.disconnect();this.studioObservers.delete(v);
      }
      if(this.solo && this.solo.leaf!==active)this.solo=null;
      for(const [v,entry] of this.pages){
        if(!present.has(v)||v.leaf?.view!==v||v.getMode()!=="source"||v.file!==entry.file||
           entry.doc!==entry.root.ownerDocument||studioViewRoot(v)!==entry.root || entry.root.querySelector(":scope > .cm-editor")!==entry.editor){
          this.detach(v);
        }
      }
      for(const [v,entry] of this.readers){
        if(!present.has(v)||v.leaf?.view!==v||v.getMode()!=="preview"||entry.file!==v.file||
           entry.doc!==entry.root.ownerDocument||studioViewRoot(v,true)!==entry.root){
          entry.destroy();this.readers.delete(v);
        }
      }
      if(this.studio)for(const leaf of leaves){
        const view=leaf.view;
        this.watchRoot(view);
        if(!view.file)continue;
        if(view.getMode()==="source"){
          if(!this.pages.has(view))this.attach(view);
          else this.restoreSpot(view,this.pages.get(view));
        }else if(view.getMode()==="preview"&&!this.readers.has(view)){
          const target=studioReader(view,this);
          if(target)this.readers.set(view,target);
        }
      }
      // Native sidebars, including chat panels, do not replace a manuscript.
      const ownsFocus=this.pages.has(active?.view);
      const fromSide=active&&(!normalLeaf(ws,active)||active.view?.getViewType?.()==="claudian-view");
      const keepLast=(fromSide||!active)&&this.pages.has(this.lastWriter)&&this.lastWriter.containerEl?.getClientRects().length>0;
      const chosen=ownsFocus?active.view:keepLast?this.lastWriter:
        fromSide?[...this.pages.keys()].find(v=>v.containerEl?.getClientRects().length):null;
      this.lastWriter=chosen||null;
      for(const [v,entry] of this.pages){
        if(v.leaf!==active)entry.desk?.yieldKeys?.();
        if(v!==chosen)entry.desk?.activate(false);
      }
      if(chosen)this.pages.get(chosen)?.desk?.activate(true);
    }finally{this.sweeping=false}
  }
  attach(view) {
    if(!view||this.pages.has(view)||view.getMode()!=="source")return;
    const root=studioViewRoot(view);
    const editor=root?.querySelector(":scope > .cm-editor");
    if(!root||!editor||!root.isConnected)return;
    const entry={root,editor,file:view.file,doc:root.ownerDocument};
    this.pages.set(view,entry);
    try{
      this.reflow(root,()=>{
        root.classList.add("tb-writing");
        entry.desk=writingDesk(this,view,root);
        dress(root,this.options,this);
        for (const item of this.mounted) {
          if(activeRoot(item.view)!==root)continue;
          item.mate.refresh();item.requestLamp();
        }
      });
      if(this.studio)queueMicrotask(()=>this.restoreSpot(view,entry));
    }catch(error){
      this.detach(view);
      throw error;
    }
    return entry;
  }
  toggle(view = this.app.workspace.getActiveViewOfType(import_obsidian.MarkdownView)) {
    if(!view){this.setStudio(!this.studio);return}
    if(this.pages.has(view))this.detach(view,true);else this.attach(view);
  }

  onunload() {
    this.studioStopped=true;
    for(const bank of this.printFonts.values())bank.close();
    this.studio=false;
    this.stopStudio();
    flushDay(this);
    this.loadedMates=false;this.companionDialog?.close();
    for(const item of this.mounted)item.mate.destroy();
    this.dialog?.close();

  }
};
module.exports = Typebar;

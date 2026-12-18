// Compiled together with main.js so the same palette drives the optional
// standalone theme and every workspace window, including detached windows.
const studioRooms=/* room-data */ null;
const appearanceDefaults={mode:"global",room:"auto",glass:"light",pinned:false,still:false};
function appearance(value){
  const v=value||{};
  return {
    mode:["global","host","paper"].includes(v.mode)?v.mode:"global",
    glass:["off","light","regular","heavy"].includes(v.glass)?v.glass:"light",
    room:typeof v.room==="string"&&Object.hasOwn(studioRooms,v.room)?v.room:"auto",
    pinned:v.pinned===true,
    still:v.still===true
  };
}
function roomFor(o){
  const chosen=o.appearance?.room;
  if(typeof chosen==="string"&&Object.hasOwn(studioRooms,chosen))return chosen;
  const key=o.paper;
  if(["snow","blueprint","fjord"].includes(key))return "snow";
  if(["press","proofsheet","studio3","ivory"].includes(key))return "press";
  if(["cedar","mist","sage","pine","letter","studio4","wire"].includes(key))return "cedar";
  return "lantern";
}
function hasPinnedTheme(p){
  const a=p.options?.appearance;
  return !p.studioStopped && a?.mode==="global" && a.pinned;
}
// Keep the default economical on constrained renderers. An explicit choice
// of regular or heavy glass still takes precedence. This is never persisted.
function simpleRenderer(el){
  const win=el?.ownerDocument?.defaultView;
  if(!win)return false;
  const cores=win.navigator?.hardwareConcurrency;
  return (cores>0&&cores<=2)||win.CSS?.supports?.("backdrop-filter","blur(2px)")===false;
}
function setMaterial(el,value){
  if(!el?.dataset)return;
  const a=value||appearanceDefaults;
  if(el.dataset.tbGlass!==a.glass)el.dataset.tbGlass=a.glass;
  if(a.glass==="light"&&simpleRenderer(el)){if(el.dataset.tbLite==null)el.dataset.tbLite=""}
  else if(el.dataset.tbLite!=null)delete el.dataset.tbLite;
  if(a.still){if(el.dataset.tbStill==null)el.dataset.tbStill=""}
  else if(el.dataset.tbStill!=null)delete el.dataset.tbStill;
}
function stillGlass(el){
  return !!el?.closest?.('[data-tb-still],[data-tb-lite],[data-tb-glass="off"]');
}
function nativePalette(doc){
  // Sample only the computed colors of a temporary, empty element. The canvas
  // converts CSS color syntaxes (including OKLCH) to sRGB. No screen sampling.
  const win=doc?.defaultView;
  if(!doc?.body?.append||!win?.getComputedStyle)return null;
  const probe=doc.createElement("span");
  probe.style.cssText="position:absolute;visibility:hidden;pointer-events:none;width:0;height:0;";
  probe.setAttribute("aria-hidden","true");
  const canvas=doc.createElement("canvas");canvas.width=canvas.height=1;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx)return null;
  const dark=doc.body.classList.contains("theme-dark");
  const fallback=dark?["#242321","#F3ECE1","#F1C28B"]:["#F7F5F1","#262524","#8D4128"];
  doc.body.append(probe);
  try{
    const sample=(prop,base)=>{
      probe.style.setProperty("color","var("+prop+","+base+")","important");
      const actual=win.getComputedStyle(probe).color;
      ctx.fillStyle=base;ctx.fillRect(0,0,1,1);
      ctx.fillStyle=actual;ctx.fillRect(0,0,1,1);
      return hex(Array.from(ctx.getImageData(0,0,1,1).data.slice(0,3)));
    };
    const bg=sample("--background-primary",fallback[0]);
    const ink=sample("--text-normal",fallback[1]);
    const accent=sample("--interactive-accent",fallback[2]);
    const neutral=isPaleSheet(bg)?"#17191B":"#F0EFEA";
    return [bg,contrast(bg,ink)>=4.5?ink:neutral,contrast(bg,accent)>=2.4?accent:neutral];
  }finally{probe.remove()}
}
function displayColors(plugin,root,o){
  if(o.appearance?.mode!=="host"||!plugin?.nativeColors)return trio(o);
  const doc=root?.ownerDocument;
  if(!doc?.body)return trio(o);
  if(!plugin.nativeColors.has(doc))plugin.nativeColors.set(doc,nativePalette(doc));
  return plugin.nativeColors.get(doc)||trio(o);
}
function workspaceSurface(host){
  // Menus and prompts are siblings of the primary app container. Test views
  // and embedded workspaces must never promote themselves to another window.
  const doc=host.ownerDocument;
  return host.parentElement===doc?.body&&host.matches?.(".app-container")?doc.body:host;
}
function bindWorkspace(host,onBaseChange){
  const doc=host.ownerDocument,win=doc?.defaultView;
  const surface=workspaceSurface(host);
  const saved=new Map(["tbUi","tbRoom","tbGlass","tbStill","tbLite"].map(k=>[k,surface.dataset?.[k]]));
  const originalClass=host.classList.contains("tb-studio");
  const originals=studioShellProps.map(k=>[k,host.style.getPropertyValue(k),host.style.getPropertyPriority?.(k)]);
  let tinted=false;
  function restoreShell(){
    if(!tinted)return;
    clearWorkspace(host);
    if(originalClass)host.classList.add("tb-studio");
    for(const [key,v,priority] of originals)if(v)host.style.setProperty(key,v,priority);
    tinted=false;
  }
  const controller=win?.AbortController?new win.AbortController():null;
  const reduce=win?.matchMedia?.("(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active), (prefers-contrast: more)");
  const previous=new WeakMap(),flights=new Map();
  const docks=new Map(),appearing=new Map();
  let popupObserver=null,resize=null,origin=null;
  let baseMonitor=null,previousBase;
  function observeBase(){
    if(mode==="host"&&onBaseChange&&doc?.body&&win?.MutationObserver){
      if(baseMonitor)return;
      previousBase=doc.body.classList.contains("theme-dark");
      baseMonitor=new win.MutationObserver(()=>{
        const next=doc.body.classList.contains("theme-dark");
        if(next===previousBase||stopped||mode!=="host")return;
        previousBase=next;onBaseChange();
      });
      baseMonitor.observe(doc.body,{attributes:true,attributeFilter:["class"]});
    }else{baseMonitor?.disconnect();baseMonitor=null}
  }
  let point=null,frame=0,hot=null,queued=0,mode="",stopped=false,stamp="";
  const listen=(node,type,fn)=>{
    if(controller&&node?.addEventListener)node.addEventListener(type,fn,{passive:true,signal:controller.signal});
  };
  const movable=()=>!!win&&!stopped&&!doc.hidden&&!reduce?.matches&&mode==="global"&&!stillGlass(surface);
  function releaseHot(){
    if(hot){
      hot.classList.remove("tb-ui-glint");
      hot.style.removeProperty("--tb-glint-x");
      hot.style.removeProperty("--tb-glint-y");
    }
    hot=null;
  }
  function reset(){
    if(frame)win.cancelAnimationFrame(frame);
    if(queued)win.cancelAnimationFrame(queued);
    frame=queued=0;point=origin=null;releaseHot();
    for(const item of flights.values())item.cancel();
    flights.clear();
    for(const effect of appearing.values())effect.cancel();
    appearing.clear();
  }
  function move(e){
    if(!movable()||e.pointerType==="touch"||(!hot&&!point&&e.target.isContentEditable))return;
    const target=e.target.closest?.(".workspace-tab-header-inner,.workspace-ribbon .clickable-icon,.sidebar-toggle-button .clickable-icon,.nav-file-title,.vertical-tab-nav-item,.menu-item:not(.is-disabled)");
    if(!target||!surface.contains(target)){
      point=null;if(hot)releaseHot();return;
    }
    point={target,x:e.clientX,y:e.clientY};
    if(!frame)frame=win.requestAnimationFrame(()=>{
      frame=0;
      if(!point?.target.isConnected||!movable())return;
      const {target,x,y}=point;
      if(target!==hot)releaseHot();
      const r=target.getBoundingClientRect();
      hot=target;
      target.style.setProperty("--tb-glint-x",Math.round(x-r.left)+"px");
      target.style.setProperty("--tb-glint-y",Math.round(y-r.top)+"px");
      if(!target.classList.contains("tb-ui-glint"))target.classList.add("tb-ui-glint");
    });
  }
  function trackEffect(node,frames,config){
    const effect=node.animate(frames,config);
    appearing.get(node)?.cancel();appearing.set(node,effect);
    effect.onfinish=effect.oncancel=()=>{if(appearing.get(node)===effect)appearing.delete(node)};
  }
  // Preserve the native dock's actual width, hit targets and scroll position.
  // Interpolate only its visible edge and frost. No resize loop or polling.
  function watchDock(el){
    const width=el.clientWidth;
    const open=width>45&&!el.classList.contains("is-sidedock-collapsed");
    let state=docks.get(el);
    if(!state){
      state={open,prev:el.style.getPropertyValue("--tb-dock-frost"),priority:el.style.getPropertyPriority("--tb-dock-frost")};
      docks.set(el,state);resize?.observe(el);
    }
    const opening=open&&!state.open;
    state.open=open;
    if(!open){appearing.get(el)?.cancel();return}
    const limit=Math.max(6,Math.min(26,Math.round(width*.052)));
    if(limit!==state.limit){state.limit=limit;el.style.setProperty("--tb-dock-frost",limit+"px")}
    if(!opening||!el.animate||!movable())return;
    const start=el.classList.contains("mod-right-split")?"inset(0 0 0 82%)":"inset(0 82% 0 0)";
    trackEffect(el,[{clipPath:start,"--tb-slide-blur":"2px"},{clipPath:"inset(0 0 0 0)","--tb-slide-blur":limit+"px"}],
      {id:"tb-dock-reveal",duration:245,easing:"cubic-bezier(.24,.78,.3,1)"});
  }
  function unwatchDock(el,state){
    resize?.unobserve(el);appearing.get(el)?.cancel();docks.delete(el);
    if(state.prev)el.style.setProperty("--tb-dock-frost",state.prev,state.priority);
    else el.style.removeProperty("--tb-dock-frost");
  }
  function openPopup(el){
    if(!el?.animate||!el.isConnected||!movable()||appearing.has(el))return;
    const box=el.getBoundingClientRect();
    if(!box.width||!box.height)return;
    const recent=origin&&win.performance.now()-origin.time<600&&el.matches(".menu");
    const x=recent?Math.min(box.width,Math.max(0,origin.x-box.left)):box.width*.5;
    const y=recent?Math.min(box.height,Math.max(0,origin.y-box.top)):0;
    const pivot=x+"px "+y+"px";
    trackEffect(el,[{transformOrigin:pivot,scale:recent?".93 .88":".985 .97",opacity:.42},
      {transformOrigin:pivot,scale:"1 1",opacity:1}],
      {id:"tb-popup-reveal",duration:190,easing:"cubic-bezier(.18,.76,.28,1.08)"});
  }
  function stopEffects(){
    reset();popupObserver?.disconnect();popupObserver=null;
    resize?.disconnect();resize=null;
    for(const [dock,state] of docks)unwatchDock(dock,state);
  }
  function observeTools(){
    if(!movable())return;
    if(!resize&&win.ResizeObserver)resize=new win.ResizeObserver(entries=>{
      for(const {target} of entries)if(docks.has(target)&&movable())watchDock(target);
    });
    // Only the window's direct overlay layer. Never observe editor contents.
    if(popupObserver||!win.MutationObserver||!surface.append)return;
    popupObserver=new win.MutationObserver(records=>{
      if(!movable())return;
      for(const record of records)for(const node of record.addedNodes){
        if(node.matches?.(".menu,.prompt,.suggestion-container"))openPopup(node);
        else if(node.matches?.(".modal-container"))openPopup(node.querySelector(":scope > .prompt"));
      }
    });
    popupObserver.observe(surface,{childList:true});
  }
  function sweepTabs(){
    queued=0;
    if(!movable()||!host.querySelectorAll)return;
    observeTools();
    const current=new Set(host.querySelectorAll(".workspace-split.mod-sidedock"));
    for(const [el,state] of docks)if(!current.has(el))unwatchDock(el,state);
    for(const el of current)watchDock(el);
    // Use only visible tab strips. Never replace tabs, assign keyboard focus,
    // measure manuscript glyphs, or intercept Obsidian's drag events.
    for(const tab of host.querySelectorAll(".workspace-tab-header-container .workspace-tab-header.is-active .workspace-tab-header-inner")){
      const strip=tab.closest(".workspace-tab-header-container");
      const before=previous.get(strip);
      previous.set(strip,tab);
      if(!before||before===tab||!strip.contains(before)||!tab.animate||!doc.body)continue;
      const from=before.getBoundingClientRect(),to=tab.getBoundingClientRect();
      const bounds=strip.getBoundingClientRect();
      if(!from.width||!to.width||!to.height||Math.abs(from.y-to.y)>9||
         Math.abs(from.x-to.x)<1||Math.min(from.left,to.left)<bounds.left-1||
         Math.max(from.right,to.right)>bounds.right+1)continue;
      const last=flights.get(strip);
      const x=last?.chip.getBoundingClientRect()||from;
      last?.cancel();
      const chip=doc.createElement("span");
      chip.className="tb-tab-flight";chip.setAttribute("aria-hidden","true");
      chip.style.cssText="left:"+to.left+"px;top:"+to.top+"px;width:"+to.width+"px;height:"+to.height+"px";
      surface.append(chip);
      const dx=x.x-to.x+(x.width-to.width)/2;
      const scale=Math.min(4,Math.max(.25,x.width/to.width));
      const transition=chip.animate([
        {transform:"translateX("+dx+"px) scaleX("+scale+")",opacity:.45},
        {transform:"translateX("+dx*.28+"px) scaleX("+((scale+1)*.575)+")",opacity:.62,offset:.42},
        {transform:"translateX(0) scaleX(1)",opacity:0}
      ],{id:"tb-tab-transfer",duration:285,easing:"cubic-bezier(.24,.75,.26,1)"});
      const done=()=>{chip.remove();if(flights.get(strip)?.chip===chip)flights.delete(strip)};
      flights.set(strip,{chip,cancel(){transition.cancel();done()}});
      transition.onfinish=transition.oncancel=done;
    }
  }
  const schedule=()=>{if(movable()&&!queued&&win.requestAnimationFrame)queued=win.requestAnimationFrame(sweepTabs)};
  listen(surface,"pointermove",move);listen(surface,"pointerleave",reset);listen(win,"blur",reset);
  const updateEffects=()=>{stopEffects();schedule()};
  listen(surface,"pointerdown",e=>{
    if(movable()&&e.target.closest?.("button,.clickable-icon,.workspace-tab-header,.nav-file-title,.nav-folder-title"))
      origin={x:e.clientX,y:e.clientY,time:win.performance.now()};
    else origin=null;
  });
  listen(doc,"visibilitychange",updateEffects);listen(reduce,"change",updateEffects);
  function paint(o){
    const view=o.appearance||appearanceDefaults;
    const room=roomFor(o);
    const key=[view.mode,room,view.glass,view.still].join("/");
    if(key!==stamp&&surface.dataset){
      stopEffects();stamp=key;mode=view.mode;
      observeBase();
      surface.dataset.tbUi=view.mode;
      if(mode==="global"){
        surface.dataset.tbRoom=room;
        setMaterial(surface,view);
      }else{
        delete surface.dataset.tbRoom;delete surface.dataset.tbGlass;delete surface.dataset.tbStill;delete surface.dataset.tbLite;
      }
    }
    if(view.mode==="global"){tinted=true;tintWorkspace(host,o)}
    else restoreShell();
    schedule();
  }
  function destroy(){
    if(stopped)return;
    stopped=true;stopEffects();controller?.abort();baseMonitor?.disconnect();
    restoreShell();
    if(surface.dataset)for(const [k,value] of saved){
      if(value===undefined)delete surface.dataset[k];else surface.dataset[k]=value;
    }
  }
  return {paint,destroy,schedule,surface};
}

// Linked rooms follow stationery. Independent rooms let a writer retain
// the exact ink, type and texture while changing only the window palette.
function appearanceControls(panel,p,ui){
  const {add,click,named,state,refresh}=ui;
  const o=p.options;
  const group=(name,values,select)=>{
    const group=add(panel,"div","tb-look-toggle");named(group,name);group.setAttribute("role","group");
    const choices=values.map(([id,label])=>{
      const b=click(group,"tb-ui-segment",label,()=>select(id));
      b.dataset.value=id;named(b,label);return {b,id};
    });
    const sync=setupSegments(group);
    return key=>{for(const {b,id} of choices)state(b,id===key);sync()};
  };
  const label=text=>add(panel,"div","tb-look-label",text);
  const change=(patch)=>{
    o.appearance=appearance({...o.appearance,...patch});
    setMaterial(panel.closest?.(".tb-pref"),o.appearance);
    setMaterial(panel.closest?.(".tb-dialog"),o.appearance);
    p.commit();refresh();
  };
  const update=group("界面范围",[["global","全局主题"],["host","跟随外观"],["paper","仅稿纸"]],mode=>change({mode}));
  const explanation=add(panel,"div","tb-look-note");
  const shelf=add(panel,"div","tb-look-rooms");
  const buttons=Object.entries(studioRooms).map(([id,room])=>{
    const preset=sets.find(e=>e[1]===room.paper);
    const b=click(shelf,"tb-look-room","",()=>{
      if(o.appearance.room==="auto"){
        applyTheme(o,preset);change({mode:"global"});
      }else change({mode:"global",room:id});
    });
    b.dataset.room=id;named(b,room.name);
    const hint=room.name+" · "+preset[0]+" · "+zh[preset[2]][0];
    const art=add(b,"span","tb-look-scene");
    for(const [key,value] of Object.entries({rail:room.rail,panel:room.panel,accent:room.accent,page:room.paperColor,ink:room.sample}))
      art.style.setProperty("--room-"+key,value);
    art.setAttribute("aria-hidden","true");
    add(art,"i","tb-look-page","文").style.fontFamily=miniature(preset[2]);
    add(b,"span","tb-look-name",room.name);
    add(b,"span","tb-look-check","✓").setAttribute("aria-hidden","true");
    return {b,id,hint};
  });
  function toggle(name,detail,key,action){
    const b=click(panel,"tb-option tb-appearance-switch","",()=>action?action():change({[key]:!o.appearance[key]}));
    b.setAttribute("role","switch");named(b,name);
    const left=add(b,"span","tb-choice");add(left,"span","",name);add(left,"small","",detail);
    add(b,"i","tb-switch");
    return b;
  }
  const separate=toggle("分开搭配","换主题时保留稿纸和字体，换纸时保留主题。","room",()=>{
    change({room:o.appearance.room==="auto"?roomFor(o):"auto"});
  });
  const pinned=toggle("常驻主题","退出写作后，保留整个窗口的配色。","pinned");
  label("液态玻璃");
  const glass=group("玻璃材质",[["off","关闭"],["light","轻薄"],["regular","标准"],["heavy","浓厚"]],glass=>change({glass}));
  const lite=add(panel,"div","tb-look-note","此设备在轻薄档使用简化效果。");
  const reduce=toggle("减少动效","保留材质，停用高光跟随和弹性过渡。","still");
  return ()=>{
    const a=o.appearance||appearanceDefaults;
    update(a.mode);glass(a.glass);lite.hidden=a.glass!=="light"||!simpleRenderer(panel);
    shelf.hidden=separate.hidden=pinned.hidden=a.mode!=="global";
    const selected=roomFor(o),independent=a.room!=="auto";
    separate.setAttribute("aria-checked",String(independent));
    for(const {b,id,hint} of buttons){
      state(b,id===selected);b.title=independent?studioRooms[id].name+" · 仅改窗口配色":hint;
    }
    explanation.textContent=a.mode==="global"?(independent?"只换窗口配色，保留「"+papers[o.paper][0]+"」。":"选择主题时一并搭配稿纸和字体。"):
      a.mode==="host"?"稿纸和工具跟随 Obsidian 的配色。手动换纸或调色后转为「仅稿纸」。":
      "只改变稿纸和铅字工具，保留 Obsidian 原有界面。";
    pinned.setAttribute("aria-checked",String(a.pinned));reduce.setAttribute("aria-checked",String(a.still));
  };
}

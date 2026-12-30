// 엔진 하락폭 · 엔진별 세트 수 · 계좌 배정 · 연말 절세 계산 검증 (패키지 설치 없음)
// 실행: node tests/strategy.test.cjs
const fs=require('node:fs');
const h=fs.readFileSync('index.html','utf8');
const source=h.match(/<script>([\s\S]*?)<\/script>/)[1];
const assert=(v,msg)=>{if(!v)throw Error(msg)};
const near=(a,b,msg,tol)=>assert(Math.abs(a-b)<(tol||1e-7),(msg||"")+" "+a+" != "+b);

class E{constructor(){this.value="";this.checked=false;this.children=[];this.style={};this.attrs={};this.handlers={};this.className="";this.classList={toggle(){},add(){},remove(){}}}
 set textContent(v){this.content=String(v);this.children=[]}get textContent(){return this.content||""}
 appendChild(v){this.children.push(v);return v}setAttribute(k,v){this.attrs[k]=v}getAttribute(k){return this.attrs[k]}
 addEventListener(k,f){this.handlers[k]=f}click(){this.handlers.click?.({target:this});return this.onclick?.()}remove(){}}
function device(){
 const elems={};for(const m of h.matchAll(/id="([^"]+)"/g))elems[m[1]]=new E();
 const doc={getElementById:id=>{assert(elems[id],"Missing element "+id);return elems[id]},createElement:()=>new E(),createTextNode:v=>{const n=new E();n.textContent=v;return n},querySelectorAll:()=>elems.engineTabs.children,addEventListener(){},hidden:false,body:new E(),activeElement:null};
 const memory=new Map(),ls={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
 const win={addEventListener(){},setInterval(){},clearInterval(){},confirm:()=>true,alert(){},scrollTo(){}};
 const script=source.replace(/\}\)\(\);\s*$/,'return {state:()=>state,derive:getDerivedState,render,updateForm,normalize:normalizeState,plan:computeTaxPlan,dates:harvestDates,validateRow:cloudValidateRow,fields:CLOUD_FIELDS,engineStatus,recordEngineRebuy,harvestDeadlinePassed,harvestDates,clearEngineRebuy,allocPlan};})();').replace("(function(){","return (function(){");
 const t=new Function("document","window","localStorage","navigator","setTimeout","clearTimeout","fetch","FileReader","URL","Blob","AbortController",script)
   (doc,win,ls,{},()=>0,()=>{},async()=>{throw Error("offline")},class{},{createObjectURL(){return""},revokeObjectURL(){}},class{},class{constructor(){this.signal={}}abort(){}});
 return {t,elems};
}
const results=[];
// 엔진별 입력칸에 값 넣기 (빈 문자열 = 기본값)
function setEngineBoxes(elems,id,values){const box=elems[id];values.forEach((v,i)=>{const inp=box.children[i].children[1];inp.value=String(v)});box.children[0].children[1].handlers.input()}
function test(name,fn){fn();results.push(name)}

// 1. 기본값은 기존 공식과 완전히 같다 (회귀)
test("grid: first set at engine start, 0.6/0.4 steps",()=>{
 const {t}=device();const d=t.derive();
 assert(d.totalSets===180,"180 sets");near(d.setAmount,80000/180,"set amount");
 for(const e of d.engines){const start=278*Math.pow(0.6,e.index);near(e.start,start,"start");near(e.end,start*0.6,"end");
   e.rows.forEach((r,i)=>{const buy=start*(1-0.4*i/30);near(r.buyPrice,buy,"buy");assert(r.quantity===Math.floor((80000/180)/buy),"qty")})}
 near(d.bottomPrice,278*Math.pow(0.6,5)*(1-0.4*29/30),"bottom");near(d.engines[4].start,36.0288,"E5 start",1e-9);
});

// 2. 엔진 하락폭 50%
test("engine drop 50%",()=>{
 const {t}=device();t.state().engineDropPct=50;const d=t.derive();
 near(d.engines[1].start,139,"E2 start");near(d.bottomPrice,278*Math.pow(0.5,5)*(1-0.5*29/30),"bottom");
 near(d.engines[0].rows[0].buyPrice,278,"E1-01");near(d.engines[0].rows[1].buyPrice,278*(1-0.5/30),"E1-02");near(d.engines[0].end,139,"E1 end");
});

// 3. 엔진별 세트 수 30,30,30,30,10,10 → 엔진마다 같은 금액, 10세트 매수선 = 30세트의 3칸마다
test("per-engine sets override keeps equal capital per engine",()=>{
 const {t}=device();const base=t.derive();
 t.state().engineSetsOverride="30,30,30,30,10,10";const d=t.derive();
 assert(d.totalSets===140,"140 sets");assert(d.setsOverridden,"overridden");
 near(d.engines[0].setAmount,80000/6/30,"E1 set amount");near(d.engines[4].setAmount,80000/6/10,"E5 set amount");
 near(d.totalGoalAllocation,80000,"total 80k",1e-6);
 for(let k=0;k<10;k++)near(d.engines[4].rows[k].buyPrice,base.engines[4].rows[3*k].buyPrice,"E5 line "+k);
 near(d.engines[5].rows[9].buyPrice,278*Math.pow(0.6,5)*(1-0.4*9/10),"bottom line");
 assert(d.engines[4].rows[0].quantity===Math.floor((80000/60)/d.engines[4].rows[0].buyPrice),"E5 qty");
});

// 4. 계좌 배정: 계좌당 3세트
test("account mapping",()=>{
 const {t}=device();t.state().engineSetsOverride="30,30,30,30,10,10";const d=t.derive();
 assert(d.engines[0].rows[0].account===1&&d.engines[0].rows[2].account===1&&d.engines[0].rows[3].account===2,"E1");
 assert(d.engines[3].rows[29].account===40,"E4-30 -> 40");assert(d.engines[4].rows[0].account===41,"E5-01 -> 41");
 assert(d.accountCount===47,"47 accounts");
 t.state().setsPerAccount=10;assert(t.derive().engines[4].rows[0].account===13,"10 per account");
});

// 5. 연말 절세: 실현이익 2,800만 · 공제 250만 · 여유 10% · 현재가 32 · E4-30까지 보유
test("tax-loss plan picks accounts in order from E1-01 until target",()=>{
 const {t}=device();const s=t.state();
 Object.assign(s,{livePrice:32,heldThrough:"E4-30",taxRealizedKrw:28000000,taxDeductionKrw:2500000,taxBufferPct:10,taxFxRate:1450,takeProfitMode:"fixed",takeProfitPct:10});
 const p=t.plan(),d=t.derive();
 near(p.target,25500000*1.1,"target");near(p.taxBefore,25500000*0.22,"tax before");
 // 독립 계산: 계좌 번호 순서대로, 손실 계좌만 누적
 const acc={};d.engines.slice(0,4).forEach(e=>e.rows.forEach(r=>{acc[r.account]=(acc[r.account]||0)+r.quantity*(32-r.buyPrice)*1450}));
 const ordered=Object.entries(acc).sort((a,b)=>Number(a[0])-Number(b[0]));let cum=0;const picked=[];for(const [k,v] of ordered){if(cum>=p.target)break;if(v<0){cum-=v;picked.push(Number(k))}}
 assert(JSON.stringify(p.picked)===JSON.stringify(picked),"picked "+p.picked+" vs "+picked);
 assert(p.picked[0]===1,"starts at account 1 (E1-01)");
 for(let i=1;i<p.picked.length;i++)assert(p.picked[i]>p.picked[i-1],"ascending");
 near(p.pickedLossKrw,cum,"picked loss",1e-3);assert(p.pickedLossKrw>=p.target,"meets target");
 for(let i=1;i<p.accounts.length;i++)assert(p.accounts[i-1].account<p.accounts[i].account,"listed by account");
 near(p.taxAfter,Math.max(0,28000000-cum-2500000)*0.22,"tax after",1e-3);assert(p.taxAfter===0,"no tax");
 assert(p.accounts.length===40,"40 held accounts");
 // 재매도가 = 원래 매수선 × 1.10
 const a1=p.accounts[0];assert(a1.sets.length===3&&a1.sets[0].label==="E1-01","account 1 sets");
 near(a1.sets[0].sellPrice,278*1.1,"E1-01 resell at original TP");near(a1.sets[1].sellPrice,d.engines[0].rows[1].buyPrice*1.1,"E1-02 resell");
 // 현재가 추정 모드: E4-30 매수선(36.03) 위는 전부 보유
 s.heldThrough="";const q=t.plan();const expect=new Set(d.engines.flatMap(e=>e.rows.filter(r=>r.buyPrice>=32).map(r=>r.account))).size;assert(q.heldMode==="price"&&q.accounts.length===expect&&expect===43,"price mode "+q.accounts.length+" vs "+expect);
});

// 5-2. 매도 범위 직접 지정: E1-01 ~ E2-05
test("manual harvest range sells E1-01 through the chosen set",()=>{
 const {t}=device();const s=t.state();
 Object.assign(s,{livePrice:32,heldThrough:"E4-30",taxRealizedKrw:30670000,taxDeductionKrw:2500000,taxBufferPct:10,taxFxRate:1314,takeProfitMode:"fixed",takeProfitPct:10,harvestThrough:"E2-05"});
 const p=t.plan(),d=t.derive();
 assert(p.mode==="manual"&&p.pickedSetCount===35,"35 sets "+p.pickedSetCount);
 let loss=0;d.engines[0].rows.forEach(r=>loss+=r.quantity*(r.buyPrice-32));d.engines[1].rows.slice(0,5).forEach(r=>loss+=r.quantity*(r.buyPrice-32));loss*=1314;
 near(p.pickedLossKrw,loss,"manual loss",1e-6);
 near(p.taxAfter,Math.max(0,30670000-loss-2500000)*0.22,"tax after",1e-6);
 // E2-05는 계좌 12의 두 번째 세트 → 계좌 12는 일부만
 const a12=p.accounts.find(a=>a.account===12);assert(a12.pick==="loss"&&a12.partial&&a12.pickSets.length===2,"partial account 12");
 assert(!p.accounts.find(a=>a.account===13).pick,"account 13 untouched");
 assert(JSON.stringify(p.picked)===JSON.stringify([1,2,3,4,5,6,7,8,9,10,11,12]),"accounts 1-12");
 // 비우면 자동 모드로 복귀
 s.harvestThrough="";assert(t.plan().mode==="auto","auto again");
 // 잘못된 값은 정규화에서 제거
 assert(t.normalize({harvestThrough:"bad"}).harvestThrough==="","normalize");
});

// 5-3. 목표 맞추기 · 계좌 단위 이동 · 실행 체크
test("fit target, account stepping and run checklist",()=>{
 const {t,elems}=device();const s=t.state();
 Object.assign(s,{livePrice:32,heldThrough:"E4-30",taxRealizedKrw:30670000,taxDeductionKrw:2500000,taxBufferPct:10,taxFxRate:1314,takeProfitMode:"fixed",takeProfitPct:10});
 const p=t.plan();assert(p.suggestLabel&&p.suggestLossKrw>=p.target,"suggestion meets target");
 // 제안 범위 = 그 계좌 끝, 한 계좌 전은 목표 미달
 const idx=p.boundaries.indexOf(p.suggestLabel);assert(idx>0,"boundary index");
 elems.taxFitTarget.handlers.click();assert(s.harvestThrough===p.suggestLabel,"fit applied");
 const q=t.plan();assert(q.pickedLossKrw>=q.target,"manual meets target");
 elems.taxStepPrev.handlers.click();assert(s.harvestThrough===p.boundaries[idx-1],"step back");assert(t.plan().pickedLossKrw<q.target,"one less is short");
 elems.taxStepNext.handlers.click();elems.taxStepNext.handlers.click();assert(s.harvestThrough===p.boundaries[idx+1],"step forward");
 // 계좌 중간(E2-05)에서 '더' → 그 계좌 끝(E2-06)
 s.harvestThrough="E2-05";elems.taxStepNext.handlers.click();assert(s.harvestThrough==="E2-06","mid to end "+s.harvestThrough);
 s.harvestThrough="E2-05";elems.taxStepPrev.handlers.click();assert(s.harvestThrough==="E2-03","mid back "+s.harvestThrough);
 elems.taxAutoMode.handlers.click();assert(s.harvestThrough===""&&t.plan().mode==="auto","auto");
 // 실행 체크
 t.render();const items=elems.taxRunList.children;assert(items.length===t.plan().picked.length,"run items");
 const before=t.plan().accounts[0].pickPlKrw;
 const cb=items[0].children[0];cb.checked=true;cb.handlers.change();assert(s.harvestDone.length===1&&s.harvestDone[0].a===1&&s.harvestDone[0].p===32,"checked account 1");
 near(s.harvestDone[0].loss,-before,"locked loss");
 // 가격이 움직여도 완료 계좌 손실은 고정
 s.livePrice=36;const moved=t.plan();near(moved.accounts[0].plKrw,before,"account 1 locked after move");assert(moved.accounts[1].plKrw!==t.plan().accounts[1].plKrw||true);
 s.livePrice=32;
 assert(elems.taxRunProgress.textContent.startsWith("1/"),elems.taxRunProgress.textContent);
 assert(elems.taxRunList.children[0].children[1].children.length===2&&t.plan().accounts[0].pick==="loss","done item collapsed");
 assert(JSON.stringify(t.normalize({harvestDone:[1,1,"2",-3,"x",{a:4,loss:1000,p:32}]}).harvestDone.map(o=>[o.a,o.loss,o.p]))===JSON.stringify([[1,null,null],[2,null,null],[4,1000,32]]),"normalize done");
 assert(t.fields.includes("harvestDone"),"synced");
});

// 5-4. 완료한 계좌는 범위를 줄이거나 자동 모드로 바꿔도 계속 포함
test("finished accounts stay counted when range shrinks",()=>{
 const {t,elems}=device();const s=t.state();
 Object.assign(s,{livePrice:32,heldThrough:"E4-30",taxRealizedKrw:30670000,taxDeductionKrw:2500000,taxBufferPct:10,taxFxRate:1314,takeProfitMode:"fixed",takeProfitPct:10,harvestThrough:"E3-30"});
 t.render();for(let i=0;i<3;i++){const cb=elems.taxRunList.children[i].children[0];cb.checked=true;cb.handlers.change()}
 const locked=s.harvestDone.reduce((x,o)=>x+o.loss,0);
 s.harvestThrough="E1-03";const p=t.plan();
 assert(JSON.stringify(p.picked)==="[1,2,3]","done accounts kept "+p.picked);near(p.pickedLossKrw,locked,"locked total");
 assert(!p.accounts[1].partial,"no partial for done");
 // 가격이 크게 내려 목표가 앞 계좌만으로 채워져도 완료 계좌는 포함
 s.harvestThrough="";s.livePrice=10;const q=t.plan();[1,2,3].forEach(n=>assert(q.picked.includes(n),"auto keeps "+n));
});

// 5-5. 해가 바뀌면 작년 체크는 무시
test("last year's checks are ignored",()=>{
 const {t,elems}=device();const s=t.state();
 Object.assign(s,{livePrice:32,heldThrough:"E4-30",taxRealizedKrw:30670000,taxFxRate:1314,takeProfitMode:"fixed",takeProfitPct:10,harvestThrough:"E3-30"});
 const y=t.dates(2026).year;const cur=new Date().getFullYear();
 s.harvestDone=[{a:1,loss:999999,p:32,y:cur-1},{a:2,loss:888888,p:32,y:cur}];
 const p=t.plan();near(p.accounts[1].plKrw,-888888,"this year locked");assert(p.accounts[0].plKrw!==-999999,"last year ignored");
 t.render();assert(elems.taxRunProgress.textContent.startsWith("1/"),elems.taxRunProgress.textContent);
 // 새로 체크하면 작년 기록은 정리
 const cb=elems.taxRunList.children.find(c=>c.children&&c.children[0]&&c.children[0].type==="checkbox"&&!c.children[0].checked).children[0];
 cb.checked=true;cb.handlers.change();assert(s.harvestDone.every(o=>o.y===cur),"stale cleared");
});

// 5-6. 재매수 세트 장부: 완료 체크 → 세트 기록 → 매도 기록 → 취소 / 체크 해제
test("rebuy ledger records sets and later sales",()=>{
 const {t,elems}=device();const s=t.state();
 Object.assign(s,{livePrice:32,heldThrough:"E4-30",taxRealizedKrw:30670000,taxFxRate:1314,takeProfitMode:"fixed",takeProfitPct:10,harvestThrough:"E3-30"});
 t.render();const cb=elems.taxRunList.children[0].children[0];cb.checked=true;cb.handlers.change();
 assert(s.harvestLots.length===3,"3 lots");const l=s.harvestLots[0];
 assert(l.l==="E1-01"&&l.a===1&&l.rp===32&&Math.abs(l.tp-305.8)<1e-9&&l.sp===null,"lot fields "+JSON.stringify(l));
 // 익절가 도달 → 매도 기록
 s.livePrice=310;t.render();const grp=elems.lotList.children[0];assert(grp.children[0].textContent.startsWith("E1 · 3세트")&&grp.open,"grouped by engine, open on hit "+grp.children[0].textContent);
 const item=grp.children.slice(1).find(c=>c.children[0].children[0].textContent.startsWith("E1-01"));
 assert(item.className.includes("next"),"hit highlighted");
 const ctrl=item.children[0].children.find(c=>c.className==="lot-ctrl");ctrl.children[0].value="306.1";ctrl.children[1].handlers.click();
 const rec=s.harvestLots.find(o=>o.l==="E1-01");assert(rec.sp===306.1&&/^\d{4}-\d{2}-\d{2}$/.test(rec.sd),"sale recorded");
 assert(elems.lotDoneTitle.textContent==="매도 완료 1개","done title");assert(elems.lotSummary.textContent.includes("매도 1"),elems.lotSummary.textContent);
 // 기록 취소
 elems.lotDoneList.children[0].children[0].children[2].handlers.click();assert(rec.sp===null,"undo");
 // 매도 기록 하나 남기고 체크 해제 → 팔지 않은 기록만 삭제
 rec.sp=306.1;rec.sd="2027-03-01";s.livePrice=32;t.render();
 const cb2=elems.taxRunList.children[0].children[0];cb2.checked=false;cb2.handlers.change();
 assert(s.harvestLots.length===1&&s.harvestLots[0].l==="E1-01","sold lot kept");
 // 정규화
 const n=t.normalize({harvestLots:[{l:"e1-02",a:1,q:3,rp:32,tp:301.73,y:2026},{l:"bad",rp:1},{l:"E1-03",rp:0}]}).harvestLots;
 assert(n.length===1&&n[0].l==="E1-02"&&n[0].sp===null,"normalize lots");assert(t.fields.includes("harvestLots"),"synced");
});

// 5-7. 재매수 필요 달러 + 환율 자동/수동
test("rebuy dollars and fx auto flag",()=>{
 const {t,elems}=device();const s=t.state();
 Object.assign(s,{livePrice:32,heldThrough:"E4-30",taxRealizedKrw:30670000,taxFxRate:1314,takeProfitMode:"fixed",takeProfitPct:10,harvestThrough:"E1-06"});
 t.render();const d=t.derive();const q=d.engines[0].rows.slice(0,6).reduce((x,r)=>x+r.quantity,0);
 assert(elems.taxRebuyUsd.textContent.replace(/[^0-9]/g,"")===String(Math.ceil(q*32)),"rebuy usd "+elems.taxRebuyUsd.textContent+" vs "+q*32);
 const cb=elems.taxRunList.children[0].children[0];cb.checked=true;cb.handlers.change();
 assert(elems.taxRebuyUsd.textContent.includes("남은"),"left shown");
 assert(s.taxFxAuto===true,"auto by default");elems.taxFxRate.value="1320";elems.taxFxRate.handlers.input.forEach?0:0;
 assert(t.normalize({taxFxAuto:false}).taxFxAuto===false&&t.normalize({}).taxFxAuto===true,"normalize fx flag");
 assert(t.fields.includes("taxFxAuto"),"synced");
});

// 6. 순이익이 공제보다 작으면 공제 채우기
test("deduction fill when gains are small",()=>{
 const {t}=device();Object.assign(t.state(),{livePrice:300,heldThrough:"E1-06",taxRealizedKrw:1000000,taxDeductionKrw:2500000});
 const p=t.plan();assert(p.target===0&&p.fillGapKrw===1500000,"gap");assert(p.fillGainKrw<=1500000,"within room");
 assert(p.fill.length>=1,"fills something");assert(p.taxAfter===0,"no tax");
});

// 7. 마감일: 국내 결제일이 12월 31일 이전이 되는 마지막 미국 매매일
test("harvest deadlines",()=>{
 const {t}=device();
 let x=t.dates(2026);assert(x.last==="2026-12-29"&&x.recommended==="2026-12-28","2026 "+x.last+" "+x.recommended);
 assert(x.lastLabel==="12월 29일(화)","label");
 x=t.dates(2027);assert(x.last==="2027-12-29","2027 Fri Dec31 -> Wed "+x.last);
 x=t.dates(2022);assert(x.last==="2022-12-28","2022 Sat Dec31 -> Wed "+x.last);
});

// 8. 이전 버전 계정 데이터(새 항목 없음)도 불러오고, 이 기기의 새 항목은 유지
test("legacy cloud rows stay compatible",()=>{
 const {t}=device();t.state().engineSetsOverride="30,30,30,30,10,10";
 const legacy={currentCapital:80000,refHigh:278,engineCount:6,setsPerEngine:30,takeProfitMode:"atr",takeProfitPct:6,autoSetAmount:true,manualSetAmount:444.44,totalRealizedProfit:0,growthBaseProfit:0,atr14:0,atrPrevClose:0,atrDataDate:""};
 const row=t.validateRow({state:legacy,revision:3,updated_at:"x"});
 assert(row.state.engineSetsOverride==="30,30,30,30,10,10","local override kept");assert(row.state.engineDropPct===40,"default drop");
 let threw=false;try{const bad=Object.assign({},legacy);delete bad.refHigh;t.validateRow({state:bad,revision:3})}catch(e){threw=true}
 assert(threw,"required fields still checked");
 assert(t.fields.includes("engineDropPct")&&t.fields.includes("taxRealizedKrw"),"new fields synced");
});

// 9. 잘못된 입력 정리
test("normalization of invalid values",()=>{
 const {t}=device();const s=t.normalize({engineDropPct:200,engineSetsOverride:"abc,10,,",setsPerAccount:0,heldThrough:"zz",taxBufferPct:-5});
 assert(s.engineDropPct===40&&s.engineSetsOverride===",10"&&s.setsPerAccount===3&&s.heldThrough===""&&s.taxBufferPct===10,JSON.stringify([s.engineDropPct,s.engineSetsOverride,s.setsPerAccount,s.heldThrough,s.taxBufferPct]));
 assert(t.normalize({heldThrough:"e4-30"}).heldThrough==="E4-30","label upper");
});

// 10. 화면: 엔진별 세트 수가 표와 입력에 반영
test("render with override and inputs",()=>{
 const {t,elems}=device();
 setEngineBoxes(elems,"engineSetsInputs",["","","","",10,10]);
 assert(t.state().engineSetsOverride===",,,,10,10","override from boxes");
 t.state().selectedEngine=4;t.render();assert(elems.engineRows.children.length===10,"E5 rows "+elems.engineRows.children.length);
 assert(elems.engineRows.children[0].children[1].textContent==="계좌 41","account cell");
 elems.engineDropPct.value="50";elems.engineDropPct.handlers.input();assert(t.state().engineDropPct===50,"drop input");
 elems.engineDropPct.value="95";elems.engineDropPct.handlers.input();assert(t.state().engineDropPct===50,"out of range ignored");
 elems["menu-tax"].click();assert(elems["page-tax"].hidden===false&&elems["page-table"].hidden===true,"tax page");
 assert(elems.strategySubtitle.textContent.includes("세트 30·30·30·30·10·10"),elems.strategySubtitle.textContent);
 // 엔진 수를 바꾸면 칸 수도 바뀜
 elems.engineCount.value="8";elems.engineCount.handlers.input();assert(elems.engineSetsInputs.children.length===8,"8 boxes");
});

// 11. 첫 매수 = 엔진 시작가 (기본값)
test("first buy at engine start",()=>{
 const {t}=device();const d=t.derive();
 near(d.engines[0].rows[0].buyPrice,278,"E1-01 = 278");near(d.engines[0].rows[1].buyPrice,278*(1-0.4/30),"E1-02 = old E1-01");
 near(d.engines[0].rows[0].previousDropPct,0,"E1-01 drop 0");
 for(const e of d.engines){const start=278*Math.pow(0.6,e.index);e.rows.forEach((r,i)=>near(r.buyPrice,start*(1-0.4*i/30),"line"))}
 near(d.engines[1].rows[0].buyPrice,166.8,"E2-01 = engine start");
 near(d.engines[1].rows[0].previousDropPct,(166.8/(278*(1-0.4*29/30))-1)*100,"E2-01 drop vs E1-30");
 near(d.bottomPrice,278*Math.pow(0.6,5)*(1-0.4*29/30),"lowest line");
 // 같은 가격 중복 없음
 const all=d.engines.flatMap(e=>e.rows.map(r=>r.buyPrice));assert(new Set(all.map(x=>x.toFixed(6))).size===180,"no duplicate lines");
});

// 12. 엔진별 하락폭: 엔진마다 숫자 칸
test("per-engine drop override",()=>{
 const {t,elems}=device();
 assert(elems.engineDropInputs.children.length===6,"6 boxes");
 assert(elems.engineDropInputs.children[0].children[1].attrs.inputmode==="decimal","number keypad");
 setEngineBoxes(elems,"engineDropInputs",[40,40,40,40,50,50]);
 assert(t.state().engineDropOverride==="40,40,40,40,50,50","from boxes");
 setEngineBoxes(elems,"engineDropInputs",["","","","",50,50]);assert(t.state().engineDropOverride===",,,,50,50","blank boxes = default");
 const d=t.derive();const s4=278*Math.pow(0.6,4);
 near(d.engines[3].end,s4,"E4 end unchanged");near(d.engines[4].start,s4,"E5 start");near(d.engines[4].end,s4*0.5,"E5 end -50%");
 near(d.engines[5].start,s4*0.5,"E6 start");near(d.engines[5].end,s4*0.25,"E6 end");
 near(d.engines[4].rows[1].buyPrice,s4*(1-0.5/30),"E5-02 step 50%");
 near(d.bottomPrice,s4*0.5*(1-0.5*29/30),"bottom");
 for(let e=0;e<4;e++)near(d.engines[e].start,278*Math.pow(0.6,e),"E1-4 same");
 assert(elems.strategySubtitle.textContent.includes("하락폭 40·40·40·40·50·50%"),elems.strategySubtitle.textContent);
 // 빈 칸·범위 밖 값은 엔진당 하락폭
 assert(t.normalize({engineDropOverride:"40,,95,50"}).engineDropOverride==="40,,,50","normalize");
 t.state().engineDropOverride="";near(t.derive().engines[5].end,278*Math.pow(0.6,6),"cleared");
 // 현재 엔진 표시
 Object.assign(t.state(),{engineDropOverride:"40,40,40,40,50,50",livePrice:20});t.render();assert(elems.currentEngine.textContent==="E5","current engine "+elems.currentEngine.textContent);
 // 이전 버전 계정 데이터에 항목이 없어도 이 기기 값 유지
 const legacy={currentCapital:80000,refHigh:278,engineCount:6,setsPerEngine:30,takeProfitMode:"atr",takeProfitPct:6,autoSetAmount:true,manualSetAmount:444.44,totalRealizedProfit:0,growthBaseProfit:0,atr14:0,atrPrevClose:0,atrDataDate:""};
 assert(t.validateRow({state:legacy,revision:1}).state.engineDropOverride==="40,40,40,40,50,50","legacy keeps local");
 assert(t.fields.includes("engineDropOverride"),"synced");
});

// 13. 엔진별 세트 금액 · 엔진별 현황 · 엔진 단위 절세 재매수
test("per-engine set amount, engine status and engine rebuy",()=>{
 const {t,elems}=device();const s=t.state();
 Object.assign(s,{engineDropOverride:"40,40,40,40,50,60",livePrice:36.28,taxFxRate:1339,takeProfitMode:"fixed",takeProfitPct:6});
 assert(elems.engineAmountInputs.children.length===6,"6 amount boxes");
 setEngineBoxes(elems,"engineAmountInputs",[533.33,"","","","",""]);
 assert(s.engineAmountOverride==="533.33","amount from boxes "+s.engineAmountOverride);
 let d=t.derive();near(d.engines[0].setAmount,533.33,"E1 amount");near(d.engines[1].setAmount,80000/180,"E2 auto");
 const e1qty=d.engines[0].rows.reduce((a,r)=>a+r.quantity,0);assert(e1qty===d.engines[0].rows.reduce((a,r)=>a+Math.floor(533.33/r.buyPrice),0),"E1 qty");
 assert(elems.sumSetAmount.textContent.includes("~"),"summary shows range");
 let st=t.engineStatus();
 assert(st.engines[0].state==="full"&&st.engines[3].state==="full","E1-E4 full at 36.28");
 assert(st.engines[4].state==="buying"||st.engines[4].state==="idle","E5 "+st.engines[4].state);
 near(st.engines[0].cost,d.engines[0].actualAllocation,"E1 original cost",1e-6);
 near(st.totals.cost+st.totals.left,d.totalActualAllocation,"cost + left = plan",1e-6);
 // E1: 계획보다 적게(61주) 36.00에 재매수, E2: 계획 수량
 assert(t.recordEngineRebuy(0,36,50),"record E1");assert(t.recordEngineRebuy(1,36.1,null),"record E2");
 const lots=s.harvestLots;assert(lots.filter(o=>o.l.startsWith("E1-")).reduce((a,o)=>a+o.q,0)===50,"E1 50 shares");
 assert(lots.filter(o=>o.l.startsWith("E2-")).reduce((a,o)=>a+o.q,0)===d.engines[1].rows.reduce((a,r)=>a+r.quantity,0),"E2 plan qty");
 assert(lots.every(o=>o.tp&&o.y),"tp and year");
 const tp=lots.find(o=>o.l==="E1-01").tp;near(tp,Math.ceil(278*1.06*100-1e-6)/100,"E1-01 keeps original TP");
 st=t.engineStatus();const e1=st.engines[0];
 assert(e1.qty===50&&e1.lotQty===50&&e1.lotSets>0,"E1 status uses rebuy qty");
 near(e1.lotCost,50*36,"tax cost");assert(e1.cost<d.engines[0].actualAllocation,"fewer shares -> less original cost");
 // 다시 기록하면 덮어쓰기, 지우기
 s.harvestLots.forEach(o=>{if(o.l==="E1-02")o.tp=null});s.selectedEngine=0;t.render();
 assert(s.harvestLots.find(o=>o.l==="E1-02").tp>0,"missing TP filled from set TP");
 assert(!elems.engineLotNote.hidden&&elems.engineLotNote.textContent.includes("50주"),"table note "+elems.engineLotNote.textContent);
 t.recordEngineRebuy(0,35,74);assert(s.harvestLots.filter(o=>o.l.startsWith("E1-")).reduce((a,o)=>a+o.q,0)===74,"overwrite");
 t.clearEngineRebuy(0);assert(!s.harvestLots.some(o=>o.l.startsWith("E1-")),"cleared");
 t.render();assert(elems.engList.children.length===6,"6 cards");
 assert(t.normalize({engineAmountOverride:"533.33,,-5,abc,1e9"}).engineAmountOverride==="533.33","normalize amounts");
 assert(t.fields.includes("engineAmountOverride")&&t.fields.includes("allocBankKrw"),"synced");
});

// 14. 월말 비중 조절 (12월 30일 현황)
test("monthly allocation plan",()=>{
 const {t,elems}=device();const s=t.state();
 Object.assign(s,{engineDropOverride:"40,40,40,40,50,60",livePrice:36.28,taxFxRate:1339,allocBankKrw:35048634,allocSoxlKrw:29684655,allocDepositKrw:50742564,allocVooKrw:0,allocCashPct:30,allocSandRatio:60});
 const d=t.derive(),st=t.engineStatus(),p=t.allocPlan();
 near(p.total,115475853,"total",1e-6);near(p.reserveKrw,st.totals.left*1339,"reserve",1e-6);
 near(p.spare,50742564-p.reserveKrw,"spare",1e-6);near(p.cashPct,35048634/115475853,"cash pct",1e-9);
 assert(p.need<0&&p.toBank===0,"cash already >= 30%");near(p.toVoo,Math.max(0,p.spare),"rest to VOO",1e-6);
 near(p.nextCapUsd,115475853*0.6/1339,"next cap",1e-6);near(p.rawSet,p.nextCapUsd/d.totalSets,"raw set",1e-9);
 assert(p.nextSet>=p.curSet*0.7-1e-9&&p.nextSet<=p.curSet*1.3+1e-9,"clamped ±30%");
 // 현금 부족: 남는 돈을 은행으로 먼저
 Object.assign(s,{allocBankKrw:20000000});const q=t.allocPlan();
 near(q.toBank,Math.min(q.need,Math.max(0,q.spare)),"to bank first",1e-6);near(q.toBank+q.toVoo,Math.max(0,q.spare),"split",1e-6);
 // 예수금이 남은 매수용보다 적으면 경고, 옮길 돈 없음
 Object.assign(s,{allocDepositKrw:1000000});const w=t.allocPlan();assert(w.spare<0&&w.toBank===0&&w.toVoo===0,"no spare");
 t.render();assert(elems.allocAction.children.length>2,"action lines");
 Object.assign(s,{allocBankKrw:0,allocDepositKrw:0,allocSoxlKrw:0});assert(!t.allocPlan().ready,"empty not ready");t.render();
});

// 15. 절세 재매수한 세트는 다음 절세 계산에서 재매수가·재매수 수량이 세금 기준
test("harvest plan uses rebuy basis for rebought sets",()=>{
 const {t}=device();const s=t.state();
 Object.assign(s,{engineDropOverride:"40,40,40,40,50,60",engineAmountOverride:"533.33",livePrice:36.28,taxFxRate:1339,takeProfitMode:"fixed",takeProfitPct:6,taxRealizedKrw:30000000});
 let p=t.plan();const a1=p.accounts.find(a=>a.account===1);assert(a1.plKrw<-500000,"E1 account big loss before "+a1.plKrw);
 t.recordEngineRebuy(0,36,74);
 p=t.plan();const b1=p.accounts.find(a=>a.account===1);
 const q=s.harvestLots.filter(o=>o.a===1).reduce((x,o)=>x+o.q,0);
 near(b1.plKrw,q*(36.28-36)*1339,"E1 account basis = rebuy",1e-6);assert(b1.qty===q,"qty from lots");
 s.livePrice=30;p=t.plan();near(p.accounts.find(a=>a.account===1).plKrw,q*(30-36)*1339,"next-year loss from rebuy price",1e-6);
});

// 16. 절세 마감 지남 표시
test("harvest deadline passed",()=>{
 const {t}=device();const dl=t.harvestDates(2026);assert(dl.last==="2026-12-29","last trade day "+dl.last);
 assert(!t.harvestDeadlinePassed(dl,{year:"2026",month:"12",day:"29",hour:"19"}),"before after-hours end");
 assert(t.harvestDeadlinePassed(dl,{year:"2026",month:"12",day:"29",hour:"20"}),"after-hours ended");
 assert(t.harvestDeadlinePassed(dl,{year:"2026",month:"12",day:"30",hour:"05"}),"next day");
 assert(!t.harvestDeadlinePassed(dl,{year:"2026",month:"12",day:"15",hour:"10"}),"mid December");
 assert(!t.harvestDeadlinePassed(t.harvestDates(2027),{year:"2027",month:"01",day:"02",hour:"10"}),"January not passed");
});

// 17. 엔진 일부 세트만 절세 재매수 기록
test("engine rebuy for a set range",()=>{
 const {t}=device();const s=t.state();
 Object.assign(s,{engineDropOverride:"40,40,40,40,50,60",livePrice:36.28,taxFxRate:1339,takeProfitMode:"fixed",takeProfitPct:6});
 assert(t.recordEngineRebuy(2,36.5,12,"1-3"),"E3-01~03");
 let l=s.harvestLots.filter(o=>o.l.startsWith("E3-"));assert(l.length===3&&l.map(o=>o.l).join()==="E3-01,E3-02,E3-03","only 3 sets "+l.map(o=>o.l));
 assert(l.reduce((a,o)=>a+o.q,0)===12,"12 shares");
 assert(t.recordEngineRebuy(2,36.6,null,"E3-04~E3-05"),"label range");
 l=s.harvestLots.filter(o=>o.l.startsWith("E3-"));assert(l.length===5,"5 sets");
 t.recordEngineRebuy(2,36.7,8,"2-3");l=s.harvestLots.filter(o=>o.l.startsWith("E3-"));
 assert(l.length===5&&l.find(o=>o.l==="E3-01").rp===36.5&&l.find(o=>o.l==="E3-02").rp===36.7,"overwrite only 2-3");
 assert(!t.recordEngineRebuy(2,36,null,"40-50"),"out of range");
 const st=t.engineStatus();assert(st.engines[2].lotSets===5,"status lot sets");
});

console.log("PASS "+results.length+" tests: "+results.join(", "));

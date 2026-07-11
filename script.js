const API='http://localhost:5000';
let selMonth=6,selPop=3,allDirs=[],allActors=[];
let history_data=JSON.parse(localStorage.getItem('msp_history')||'[]');
let lastResult=null;

// DOM
const apiStatus=document.getElementById('apiStatus');
const apiTxt=document.getElementById('apiTxt');
const predictBtn=document.getElementById('predictBtn');
const btnTxt=document.getElementById('btnTxt');
const btnSpin=document.getElementById('btnSpin');
const idleBox=document.getElementById('idleBox');
const resPanel=document.getElementById('resPanel');
const errBox=document.getElementById('errBox');

/* ── INR format ──────────────────────────────────────────── */
function fmtINR(n){
  if(n>=1e9) return'₹'+(n/1e7).toFixed(1)+' Crore';
  if(n>=1e7) return'₹'+(n/1e7).toFixed(2)+' Crore';
  if(n>=1e5) return'₹'+(n/1e5).toFixed(1)+' Lakh';
  return'₹'+Math.round(n).toLocaleString('en-IN');
}
function fmtHint(n){
  if(n>=1e9) return'₹'+(n/1e7).toFixed(0)+' Crore';
  if(n>=1e7) return'₹'+(n/1e7).toFixed(2)+' Crore';
  if(n>=1e5) return'₹'+(n/1e5).toFixed(1)+' Lakh';
  return'₹'+n.toLocaleString('en-IN');
}
function fmtDate(ts){
  const d=new Date(ts);
  return d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'})+
    ' '+d.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
}

/* ── Canvas animation ─────────────────────────────────────── */
function initCanvas(){
  const canvas=document.getElementById('bgCanvas');
  if(!canvas) return;
  const ctx=canvas.getContext('2d');
  let W=0,H=0,dots=[];
  function resize(){
    const sec=document.querySelector('.app-section');
    if(!sec) return;
    W=canvas.width=sec.offsetWidth;
    H=canvas.height=sec.offsetHeight;
  }
  function makeDot(){
    const cols=['232,25,44','100,80,220','20,100,200','200,80,20'];
    return{x:Math.random()*W,y:Math.random()*H,r:Math.random()*2+.5,
      vx:(Math.random()-.5)*.25,vy:(Math.random()-.5)*.25,
      a:Math.random()*.3+.06,color:cols[Math.floor(Math.random()*cols.length)]};
  }
  function draw(){
    ctx.clearRect(0,0,W,H);
    for(let i=0;i<dots.length;i++){
      for(let j=i+1;j<dots.length;j++){
        const dx=dots[i].x-dots[j].x,dy=dots[i].y-dots[j].y;
        const dist=Math.sqrt(dx*dx+dy*dy);
        if(dist<110){ctx.beginPath();ctx.moveTo(dots[i].x,dots[i].y);ctx.lineTo(dots[j].x,dots[j].y);
          ctx.strokeStyle=`rgba(100,80,220,${(1-dist/110)*.06})`;ctx.lineWidth=.5;ctx.stroke()}
      }
    }
    dots.forEach(d=>{
      d.x+=d.vx;d.y+=d.vy;
      if(d.x<0||d.x>W)d.vx*=-1;if(d.y<0||d.y>H)d.vy*=-1;
      ctx.beginPath();ctx.arc(d.x,d.y,d.r,0,Math.PI*2);
      ctx.fillStyle=`rgba(${d.color},${d.a})`;ctx.fill();
    });
    requestAnimationFrame(draw);
  }
  window.addEventListener('resize',resize);
  resize();dots=Array.from({length:70},makeDot);draw();
}

/* ── Stars ────────────────────────────────────────────────── */
function initStars(){
  const c=document.getElementById('stars');
  if(!c) return;
  for(let i=0;i<80;i++){
    const s=document.createElement('span');
    const sz=Math.random()*2+.5,dur=Math.random()*4+2,del=Math.random()*6;
    Object.assign(s.style,{position:'absolute',left:Math.random()*100+'%',
      top:Math.random()*70+'%',width:sz+'px',height:sz+'px',borderRadius:'50%',
      background:Math.random()<.1?'#ffcc88':Math.random()<.1?'#88aaff':'white',
      opacity:.1,animation:`startwinkle ${dur}s ${del}s ease-in-out infinite alternate`});
    c.appendChild(s);
  }
  if(!document.getElementById('starKF')){
    const st=document.createElement('style');st.id='starKF';
    st.textContent='@keyframes startwinkle{0%{opacity:.05}100%{opacity:.85}}';
    document.head.appendChild(st);
  }
}
function initAppStars(){
  const c=document.getElementById('appStars');if(!c)return;
  for(let i=0;i<40;i++){
    const s=document.createElement('span');
    const sz=Math.random()*1.5+.5;
    Object.assign(s.style,{position:'absolute',left:Math.random()*100+'%',
      top:Math.random()*100+'%',width:sz+'px',height:sz+'px',borderRadius:'50%',
      background:'white',opacity:0,
      animation:`appstar ${Math.random()*5+3}s ${Math.random()*8}s ease-in-out infinite alternate`});
    c.appendChild(s);
  }
  if(!document.getElementById('appStarKF')){
    const st=document.createElement('style');st.id='appStarKF';
    st.textContent='@keyframes appstar{0%{opacity:0}50%{opacity:.25}100%{opacity:0}}';
    document.head.appendChild(st);
  }
}

/* ── API init ─────────────────────────────────────────────── */
async function init(){
  try{
    const r=await fetch(API+'/meta',{signal:AbortSignal.timeout(5000)});
    if(!r.ok)throw 0;
    const d=await r.json();
    allDirs=d.directors||[];allActors=d.actors||[];
    apiStatus.className='nb-status online';apiTxt.textContent='Online';
  }catch{
    apiStatus.className='nb-status offline';apiTxt.textContent='Offline';
  }
  updateHistCount();
}

/* ── Autocomplete ─────────────────────────────────────────── */
function setupAC(inpId,dropId,tagId,knownId,knownTxtId,isDir){
  const inp=document.getElementById(inpId);
  const drop=document.getElementById(dropId);
  const tag=document.getElementById(tagId);
  const kln=document.getElementById(knownId);
  const ktxt=document.getElementById(knownTxtId);
  let hIdx=-1;
  inp.addEventListener('input',()=>{
    const q=inp.value.trim().toLowerCase();
    drop.innerHTML='';hIdx=-1;tag.hidden=true;kln.hidden=true;
    if(!q)return;
    (isDir?allDirs:allActors).filter(n=>n.toLowerCase().includes(q)).slice(0,9).forEach(name=>{
      const li=document.createElement('li');li.textContent=name;
      li.addEventListener('mousedown',e=>{e.preventDefault();inp.value=name;drop.innerHTML='';tag.textContent='In Dataset';tag.hidden=false;});
      drop.appendChild(li);
    });
  });
  inp.addEventListener('keydown',e=>{
    const items=drop.querySelectorAll('li');if(!items.length)return;
    if(e.key==='ArrowDown'){hIdx=Math.min(hIdx+1,items.length-1);items.forEach((l,i)=>l.classList.toggle('aca',i===hIdx));e.preventDefault();}
    if(e.key==='ArrowUp'){hIdx=Math.max(hIdx-1,0);items.forEach((l,i)=>l.classList.toggle('aca',i===hIdx));e.preventDefault();}
    if(e.key==='Enter'&&hIdx>=0){items[hIdx].dispatchEvent(new MouseEvent('mousedown'));e.preventDefault();}
    if(e.key==='Escape')drop.innerHTML='';
  });
  inp.addEventListener('blur',()=>setTimeout(()=>{drop.innerHTML=''},160));
}
setupAC('directorName','dirDrop','dirTag','dirKnown','dirKnownTxt',true);
setupAC('actorName','actorDrop','actorTag','actorKnown','actorKnownTxt',false);

/* ── Star power ───────────────────────────────────────────── */
document.querySelectorAll('.sp').forEach(btn=>{
  btn.addEventListener('click',()=>{
    document.querySelectorAll('.sp').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    selPop=parseInt(btn.dataset.v);
    document.getElementById('actorPop').value=selPop;
  });
});

/* ── Month picker ─────────────────────────────────────────── */
const sMap={1:'Winter',2:'Winter',3:'Spring',4:'Spring',5:'Spring',6:'Summer',7:'Summer',8:'Summer',9:'Fall',10:'Fall',11:'Fall',12:'Winter'};
const sLabel={Winter:'Winter Release Window (Dec–Feb)',Spring:'Spring Release Window (Mar–May)',Summer:'Summer Blockbuster Window (Jun–Aug)',Fall:'Awards Season Window (Sep–Nov)'};
const seasonSVG='<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="6.5" r="2.5" stroke="currentColor" stroke-width="1.2"/><path d="M6.5 1v1.5M6.5 10.5V12M1 6.5h1.5M10.5 6.5H12" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg> ';
document.querySelectorAll('.mo').forEach(btn=>{
  btn.addEventListener('click',()=>{
    document.querySelectorAll('.mo').forEach(b=>b.classList.remove('sel'));
    btn.classList.add('sel');
    selMonth=parseInt(btn.dataset.m);
    document.getElementById('releaseMonth').value=selMonth;
    document.getElementById('seasonTag').innerHTML=seasonSVG+sLabel[sMap[selMonth]];
  });
});

/* ── Live hints ───────────────────────────────────────────── */
document.getElementById('budget').addEventListener('input',function(){document.getElementById('budgetHint').textContent=fmtHint(parseFloat(this.value)||0)});
document.getElementById('votes').addEventListener('input',function(){document.getElementById('votesHint').textContent=(parseInt(this.value)||0).toLocaleString('en-IN')+' votes'});
document.getElementById('imdbRating').addEventListener('input',function(){document.getElementById('iBar').style.width=Math.min(parseFloat(this.value)||0,10)/10*100+'%'});
document.getElementById('metaScore').addEventListener('input',function(){document.getElementById('mBar').style.width=Math.min(parseFloat(this.value)||0,100)+'%'});
function setBudget(n){document.getElementById('budget').value=n;document.getElementById('budgetHint').textContent=fmtHint(n)}

/* ── Panels ───────────────────────────────────────────────── */
function showIdle(){idleBox.hidden=false;resPanel.hidden=true;errBox.hidden=true}
function showResult(){idleBox.hidden=true;resPanel.hidden=false;errBox.hidden=true}
function showError(m){idleBox.hidden=true;resPanel.hidden=true;errBox.hidden=false;document.getElementById('errMsg').textContent=m}
function setLoading(on){predictBtn.disabled=on;btnTxt.hidden=on;btnSpin.hidden=!on}

/* ── Animations ───────────────────────────────────────────── */
function animArc(pct){
  const arc=document.getElementById('confArc');
  setTimeout(()=>{arc.style.transition='stroke-dashoffset .9s cubic-bezier(.16,1,.3,1)';arc.style.strokeDashoffset=264-(pct/100)*264},80);
}
function animGauge(id,val){
  const el=document.getElementById(id);if(!el)return;
  setTimeout(()=>{el.style.transition='stroke-dashoffset .85s cubic-bezier(.16,1,.3,1)';el.style.strokeDashoffset=101-(val/100)*101},160);
}

/* ── Render result ────────────────────────────────────────── */
function render(data){
  const pred=data.prediction;
  const hcls=pred==='Hit'?'vh-hit':pred==='Flop'?'vh-flop':'vh-avg';
  const pcls=pred==='Hit'?'vp-hit':pred==='Flop'?'vp-flop':'vp-avg';
  const pLabel=pred==='Hit'?'HIT':pred==='Flop'?'FLOP':'AVERAGE';
  document.getElementById('verdHd').className='verd-hd '+hcls;
  document.getElementById('vhdTitle').textContent=data.movie_name_display||'Untitled';
  const crew=[];
  if(data.director_name)crew.push('Dir. '+data.director_name);
  if(data.actor_name)crew.push(data.actor_name);
  document.getElementById('vhdCrew').textContent=crew.join(' · ')||'—';
  const pill=document.getElementById('vhdPill');pill.className='vhd-pill '+pcls;pill.textContent=pLabel;
  document.getElementById('confPct').textContent=data.probability+'%';
  animArc(data.probability);
  document.getElementById('dirHR').textContent=data.director_known?data.director_hit_rate+'%':'New';
  document.getElementById('actorHR').textContent=data.actor_known?data.actor_hit_rate+'%':'New';
  if(data.director_known){document.getElementById('dirTag').textContent='In Dataset';document.getElementById('dirTag').hidden=false;document.getElementById('dirKnown').hidden=false;document.getElementById('dirKnownTxt').textContent=data.director_name+' — '+data.director_hit_rate+'% hit rate'}
  if(data.actor_known){document.getElementById('actorTag').textContent='In Dataset';document.getElementById('actorTag').hidden=false;document.getElementById('actorKnown').hidden=false;document.getElementById('actorKnownTxt').textContent=data.actor_name+' — '+data.actor_hit_rate+'% hit rate'}
  const cp=data.class_probabilities||{};
  const hp=cp['Hit']||0,ap=cp['Average']||0,fp=cp['Flop']||0;
  setTimeout(()=>{document.getElementById('bHit').style.width=hp+'%';document.getElementById('bAvg').style.width=ap+'%';document.getElementById('bFlop').style.width=fp+'%'},90);
  document.getElementById('pHit').textContent=hp+'%';document.getElementById('pAvg').textContent=ap+'%';document.getElementById('pFlop').textContent=fp+'%';
  document.getElementById('boxOfc').textContent=fmtINR(data.expected_box_office);
  document.getElementById('roiVal').textContent=(data.roi>0?'+':'')+data.roi+'%';
  document.getElementById('audScore').textContent=data.audience_score;
  document.getElementById('criScore').textContent=data.critic_score;
  animGauge('gAud',data.audience_score);animGauge('gCri',data.critic_score);
  document.getElementById('resFoot').textContent=(data.release_season||'—')+' release · Random Forest · 92% test accuracy';
  showResult();
}

/* ── HISTORY ──────────────────────────────────────────────── */
function saveToHistory(data,inputData){
  const record={
    id:Date.now(),ts:Date.now(),
    movie:data.movie_name_display,
    director:data.director_name||'—',
    actor:data.actor_name||'—',
    genre:inputData.genre,
    budget:inputData.budget,
    imdb:inputData.imdb_rating,
    result:data.prediction,
    confidence:data.probability,
    box_office:data.expected_box_office,
    roi:data.roi,
    audience:data.audience_score,
    critic:data.critic_score,
    season:data.release_season,
    probs:data.class_probabilities,
    runtime:inputData.runtime,
    meta:inputData.meta_score,
    votes:inputData.votes,
    month:inputData.release_month,
  };
  history_data.unshift(record);
  if(history_data.length>200)history_data=history_data.slice(0,200);
  localStorage.setItem('msp_history',JSON.stringify(history_data));
  updateHistCount();
  renderHistTable();
}

function updateHistCount(){
  document.getElementById('histCount').textContent=history_data.length;
  document.getElementById('histTotal').textContent=history_data.length;
}

function renderHistTable(){
  const empty=document.getElementById('histEmpty');
  const wrap=document.getElementById('histTableWrap');
  const tbody=document.getElementById('histBody');
  if(!history_data.length){empty.hidden=false;wrap.hidden=true;return}
  empty.hidden=true;wrap.hidden=false;
  tbody.innerHTML=history_data.map((r,i)=>`
    <tr>
      <td class="hist-sno">${history_data.length-i}</td>
      <td><strong>${r.movie||'—'}</strong></td>
      <td>${r.director||'—'}</td>
      <td>${r.actor||'—'}</td>
      <td>${r.genre||'—'}</td>
      <td class="hist-bo">${fmtINR(r.budget||0)}</td>
      <td><span class="hist-conf">${r.imdb||'—'}</span></td>
      <td><span class="hist-badge ${(r.result||'').toLowerCase()}">${r.result||'—'}</span></td>
      <td class="hist-conf">${r.confidence||'—'}%</td>
      <td class="hist-bo">${fmtINR(r.box_office||0)}</td>
      <td class="${r.roi>=0?'hist-roi-pos':'hist-roi-neg'}">${r.roi>=0?'+':''}${r.roi||0}%</td>
      <td class="hist-date">${fmtDate(r.ts)}</td>
      <td><button class="hist-dl-btn" onclick="downloadReportById(${r.id})">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 1v7M3.5 6l2.5 3 2.5-3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M1 10h10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>PDF
      </button></td>
    </tr>`).join('');
}

function toggleHistory(){
  const panel=document.getElementById('histPanel');
  panel.classList.toggle('open');
  if(panel.classList.contains('open'))renderHistTable();
}

/* ── CSV Export ───────────────────────────────────────────── */
function exportCSV(){
  if(!history_data.length){alert('No predictions to export');return}
  const headers=['#','Movie','Director','Actor','Genre','Budget (₹)','IMDb','Runtime','Meta Score','Votes','Prediction','Confidence %','Box Office (₹)','ROI %','Audience Score','Critic Score','Release Season','Date & Time'];
  const rows=history_data.map((r,i)=>[
    history_data.length-i,
    `"${r.movie||''}"`,`"${r.director||''}"`,`"${r.actor||''}"`,
    r.genre||'',r.budget||0,r.imdb||0,r.runtime||0,r.meta||0,r.votes||0,
    r.result||'',r.confidence||0,r.box_office||0,r.roi||0,
    r.audience||0,r.critic||0,r.season||'',
    `"${fmtDate(r.ts)}"`
  ]);
  const csv=[headers.join(','),...rows.map(r=>r.join(','))].join('\n');
  const blob=new Blob([csv],{type:'text/csv'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=`movie_predictions_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();URL.revokeObjectURL(url);
}

function clearHistory(){
  if(!confirm(`Delete all ${history_data.length} predictions from history?`))return;
  history_data=[];
  localStorage.removeItem('msp_history');
  updateHistCount();renderHistTable();
}

/* ── PDF Report ───────────────────────────────────────────── */
function buildReportHTML(r){
  const predColor=r.result==='Hit'?'#10B981':r.result==='Flop'?'#EF4444':'#F59E0B';
  const probs=r.probs||{};
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"/>
<title>Movie Prediction Report — ${r.movie}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:'Segoe UI',Arial,sans-serif;background:#f8f9fa;color:#1a1a2e;font-size:14px;padding:0}
  .page{max-width:780px;margin:0 auto;background:white;min-height:100vh}
  /* Header */
  .hdr{background:linear-gradient(135deg,#0d0d1a,#1a0a2e);color:white;padding:36px 40px 32px}
  .hdr-top{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:28px}
  .logo-row{display:flex;align-items:center;gap:10px}
  .logo-box{width:36px;height:36px;background:#E8192C;border-radius:8px;display:flex;align-items:center;justify-content:center}
  .logo-box svg{display:block}
  .logo-text{font-size:13px;font-weight:700;color:rgba(255,255,255,.85)}
  .report-id{font-size:11px;color:rgba(255,255,255,.35);font-family:monospace;margin-top:2px}
  .date-badge{font-size:11px;color:rgba(255,255,255,.4);text-align:right}
  .movie-title{font-size:28px;font-weight:800;letter-spacing:-.5px;margin-bottom:6px}
  .movie-credits{font-size:13px;color:rgba(255,255,255,.55)}
  /* Verdict band */
  .verdict{background:${predColor}18;border:2px solid ${predColor}55;border-radius:12px;padding:20px 28px;margin:28px 40px 0;display:flex;justify-content:space-between;align-items:center}
  .v-left .v-label{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:${predColor};opacity:.8;margin-bottom:4px}
  .v-result{font-size:38px;font-weight:900;color:${predColor};letter-spacing:-1px}
  .v-right{text-align:right}
  .v-conf-lbl{font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.8px;color:#666;margin-bottom:4px}
  .v-conf{font-size:32px;font-weight:800;color:#1a1a2e}
  /* Sections */
  .body{padding:28px 40px 40px}
  .section{margin-bottom:28px}
  .sec-title{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#999;border-bottom:1px solid #eee;padding-bottom:8px;margin-bottom:14px}
  /* Details grid */
  .detail-grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}
  .detail-item{background:#f8f9fa;border-radius:8px;padding:12px 16px}
  .detail-label{font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.6px;color:#999;margin-bottom:4px}
  .detail-value{font-size:15px;font-weight:700;color:#1a1a2e}
  /* Financial */
  .fin-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
  .fin-card{border-radius:10px;padding:16px 20px}
  .fin-bo{background:#EBF4FF;border:1px solid #BFDBFE}
  .fin-roi{background:#ECFDF5;border:1px solid #A7F3D0}
  .fin-label{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:#666;margin-bottom:6px}
  .fin-value{font-size:22px;font-weight:800;color:#1a1a2e}
  .fin-sub{font-size:11px;color:#999;margin-top:3px}
  /* Prob bars */
  .prob-item{margin-bottom:10px}
  .prob-head{display:flex;justify-content:space-between;margin-bottom:5px;font-size:13px;font-weight:600}
  .prob-bar-bg{background:#f0f0f0;border-radius:100px;height:8px;overflow:hidden}
  .prob-bar-fill{height:100%;border-radius:100px}
  .bar-hit{background:#10B981}.bar-avg{background:#F59E0B}.bar-flop{background:#EF4444}
  /* Scores */
  .score-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
  .score-card{background:#f8f9fa;border-radius:10px;padding:16px 20px;text-align:center}
  .score-val{font-size:32px;font-weight:800;color:#1a1a2e;margin-bottom:4px}
  .score-label{font-size:11px;color:#999;font-weight:600;text-transform:uppercase;letter-spacing:.5px}
  /* Talent */
  .talent-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
  .talent-card{background:#f8f9fa;border-radius:10px;padding:14px 18px}
  .talent-role{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:#999;margin-bottom:4px}
  .talent-name{font-size:14px;font-weight:700;color:#1a1a2e;margin-bottom:4px}
  .talent-hr{font-size:12px;color:#10B981;font-weight:600}
  /* Footer */
  .foot{border-top:1px solid #eee;padding:16px 40px;display:flex;justify-content:space-between;align-items:center;background:#fafafa}
  .foot-left{font-size:11px;color:#999}
  .foot-right{font-size:11px;color:#999;text-align:right}
  @media print{body{background:white}.page{box-shadow:none}}
</style>
</head><body>
<div class="page">
  <div class="hdr">
    <div class="hdr-top">
      <div>
        <div class="logo-row">
          <div class="logo-box"><svg width="20" height="20" viewBox="0 0 30 30" fill="none"><rect x="4" y="11" width="22" height="13" rx="2.5" fill="none" stroke="white" stroke-width="1.6"/><path d="M4 16h22" stroke="white" stroke-width="1.6"/><path d="M9 11L11.5 6M15 11l2.5-5M20 11l2.5-5" stroke="white" stroke-width="1.6" stroke-linecap="round"/></svg></div>
          <div>
            <div class="logo-text">Movie Success Prediction</div>
            <div class="report-id">Report ID: MSP-${r.id}</div>
          </div>
        </div>
      </div>
      <div class="date-badge">Generated on<br>${fmtDate(r.ts)}</div>
    </div>
    <div class="movie-title">${r.movie||'Untitled'}</div>
    <div class="movie-credits">${r.director?'Dir. '+r.director:''} ${r.actor?'· '+r.actor:''} · ${r.genre||''} · ${r.season||''} Release</div>
  </div>

  <div class="verdict">
    <div class="v-left">
      <div class="v-label">Prediction Result</div>
      <div class="v-result">${r.result||'—'}</div>
    </div>
    <div class="v-right">
      <div class="v-conf-lbl">Model Confidence</div>
      <div class="v-conf">${r.confidence||0}%</div>
    </div>
  </div>

  <div class="body">
    <div class="section">
      <div class="sec-title">Project Details</div>
      <div class="detail-grid">
        <div class="detail-item"><div class="detail-label">Genre</div><div class="detail-value">${r.genre||'—'}</div></div>
        <div class="detail-item"><div class="detail-label">Runtime</div><div class="detail-value">${r.runtime||'—'} min</div></div>
        <div class="detail-item"><div class="detail-label">Release Window</div><div class="detail-value">${r.season||'—'}</div></div>
        <div class="detail-item"><div class="detail-label">IMDb Projection</div><div class="detail-value">${r.imdb||'—'} / 10</div></div>
        <div class="detail-item"><div class="detail-label">Metacritic</div><div class="detail-value">${r.meta||'—'} / 100</div></div>
        <div class="detail-item"><div class="detail-label">Expected Votes</div><div class="detail-value">${(r.votes||0).toLocaleString('en-IN')}</div></div>
      </div>
    </div>

    <div class="section">
      <div class="sec-title">Talent Intelligence</div>
      <div class="talent-grid">
        <div class="talent-card">
          <div class="talent-role">Director</div>
          <div class="talent-name">${r.director||'Unknown'}</div>
          <div class="talent-hr">Historical Hit Rate: ${r.director!=='—'?'In Dataset':'New to Dataset'}</div>
        </div>
        <div class="talent-card">
          <div class="talent-role">Lead Actor / Actress</div>
          <div class="talent-name">${r.actor||'Unknown'}</div>
          <div class="talent-hr">Historical Hit Rate: ${r.actor!=='—'?'In Dataset':'New to Dataset'}</div>
        </div>
      </div>
    </div>

    <div class="section">
      <div class="sec-title">Outcome Probability Breakdown</div>
      <div class="prob-item"><div class="prob-head"><span style="color:#10B981">Hit</span><span>${probs['Hit']||0}%</span></div><div class="prob-bar-bg"><div class="prob-bar-fill bar-hit" style="width:${probs['Hit']||0}%"></div></div></div>
      <div class="prob-item"><div class="prob-head"><span style="color:#F59E0B">Average</span><span>${probs['Average']||0}%</span></div><div class="prob-bar-bg"><div class="prob-bar-fill bar-avg" style="width:${probs['Average']||0}%"></div></div></div>
      <div class="prob-item"><div class="prob-head"><span style="color:#EF4444">Flop</span><span>${probs['Flop']||0}%</span></div><div class="prob-bar-bg"><div class="prob-bar-fill bar-flop" style="width:${probs['Flop']||0}%"></div></div></div>
    </div>

    <div class="section">
      <div class="sec-title">Financial Forecast (Indian Rupees)</div>
      <div class="fin-grid">
        <div class="fin-card fin-bo"><div class="fin-label">Projected Box Office</div><div class="fin-value">${fmtINR(r.box_office||0)}</div><div class="fin-sub">Estimated revenue based on model output</div></div>
        <div class="fin-card fin-roi"><div class="fin-label">Return on Investment</div><div class="fin-value">${r.roi>=0?'+':''}${r.roi||0}%</div><div class="fin-sub">Budget: ${fmtINR(r.budget||0)}</div></div>
      </div>
    </div>

    <div class="section">
      <div class="sec-title">Score Projections</div>
      <div class="score-grid">
        <div class="score-card"><div class="score-val">${r.audience||'—'}</div><div class="score-label">Audience Score / 100</div></div>
        <div class="score-card"><div class="score-val">${r.critic||'—'}</div><div class="score-label">Critic Score / 100</div></div>
      </div>
    </div>
  </div>

  <div class="foot">
    <div class="foot-left">Movie Success Prediction &nbsp;·&nbsp; Random Forest ML Model &nbsp;·&nbsp; 92% Test Accuracy<br>All predictions are estimates based on historical data. Not financial advice.</div>
    <div class="foot-right">Designed &amp; Built by<br><strong>Ashutosh Parde</strong></div>
  </div>
</div>
<script>window.onload=()=>setTimeout(()=>window.print(),400)<\/script>
</body></html>`;
}

function downloadReport(){if(lastResult)openReport(lastResult)}
function downloadReportById(id){
  const r=history_data.find(x=>x.id===id);
  if(r)openReport(r);
}
function openReport(r){
  const html=buildReportHTML(r);
  const blob=new Blob([html],{type:'text/html'});
  const url=URL.createObjectURL(blob);
  window.open(url,'_blank');
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

/* ── Main prediction ──────────────────────────────────────── */
async function runPrediction(){
  setLoading(true);
  const inputData={
    movie_name:   document.getElementById('movieName').value.trim()||'Untitled',
    genre:        document.getElementById('genre').value,
    director_name:document.getElementById('directorName').value.trim(),
    actor_name:   document.getElementById('actorName').value.trim(),
    actor_popularity:selPop,
    budget:       parseFloat(document.getElementById('budget').value)||500_000_000,
    runtime:      parseInt(document.getElementById('runtime').value)||130,
    imdb_rating:  parseFloat(document.getElementById('imdbRating').value)||7.0,
    meta_score:   parseFloat(document.getElementById('metaScore').value)||60,
    votes:        parseInt(document.getElementById('votes').value)||100_000,
    release_month:selMonth,
  };
  try{
    const res=await fetch(API+'/predict',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(inputData),signal:AbortSignal.timeout(15000)});
    const data=await res.json();
    if(data.error){showError(data.error);return}
    apiStatus.className='nb-status online';apiTxt.textContent='Online';
    render(data);
    // Save to history
    const histRecord={
      id:Date.now(),ts:Date.now(),
      movie:data.movie_name_display,director:data.director_name||'—',
      actor:data.actor_name||'—',genre:inputData.genre,
      budget:inputData.budget,imdb:inputData.imdb_rating,
      result:data.prediction,confidence:data.probability,
      box_office:data.expected_box_office,roi:data.roi,
      audience:data.audience_score,critic:data.critic_score,
      season:data.release_season,probs:data.class_probabilities,
      runtime:inputData.runtime,meta:inputData.meta_score,
      votes:inputData.votes,month:inputData.release_month,
    };
    lastResult=histRecord;
    history_data.unshift(histRecord);
    if(history_data.length>200)history_data=history_data.slice(0,200);
    localStorage.setItem('msp_history',JSON.stringify(history_data));
    updateHistCount();
  }catch(e){
    showError(e.name==='TimeoutError'?'Request timed out — is Flask running on port 5000?':'Cannot reach backend: '+e.message);
  }finally{setLoading(false)}
}

/* ── Boot ─────────────────────────────────────────────────── */
init();initStars();initCanvas();initAppStars();

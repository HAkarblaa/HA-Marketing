// تحسينات الألعاب (2026-12-31): آخر نقلة وتنبيه كش بالشطرنج، الصف الفايز بإكس أو، زر ⚙️ للأزرار المزدحمة، البيانو واقف.
(function(){
  const page=(location.pathname.split('/').pop()||'').replace('.html','');
  if(page==='piano')document.body.classList.add('hg-piano');
  if(page==='bird-game')document.body.classList.add('hg-bird');
  // رسالة التصنيف تختفي بعد 3 ثواني
  new MutationObserver(()=>{const n=document.getElementById('haGameRankingNotice');const t=n&&!n.hidden?n.textContent.trim():'';if(t&&n.dataset.hgt!==t){n.dataset.hgt=t;n.classList.remove('hg-gone');clearTimeout(n._hg);n._hg=setTimeout(()=>n.classList.add('hg-gone'),3000)}}).observe(document.documentElement,{childList:true,subtree:true,characterData:true});
  // زر ⚙️ يطوي أزرار التحكم المزدحمة فوق اللعبة
  function tools(){const pol=document.querySelector('.ha-game-polish');if(!pol||document.getElementById('hgToolsBtn'))return;
    const b=document.createElement('button');b.id='hgToolsBtn';b.type='button';b.textContent='⚙️';b.setAttribute('aria-label','أزرار التحكم');
    b.onclick=()=>document.body.classList.toggle('hg-tools-open');document.body.appendChild(b);}
  // الشطرنج: نعلّم المربعين اللي تغيّروا بآخر نقلة، ونطلّع «كش!»
  function chess(){const board=document.getElementById('board');if(!board||!board.querySelector('.square'))return false;
    let prev=null;const snap=()=>Object.fromEntries([...board.querySelectorAll('.square')].map(s=>[s.dataset.square,(s.querySelector('.chess-piece')||{}).textContent||'']));
    const tag=document.createElement('div');tag.className='hg-check';tag.textContent='كش! ♚';document.body.appendChild(tag);
    let last=[];
    const paint=()=>{board.querySelectorAll('.hg-last').forEach(s=>s.classList.remove('hg-last'));last.forEach(id=>board.querySelector('[data-square="'+id+'"]')?.classList.add('hg-last'))};
    new MutationObserver(()=>{const now=snap();if(prev){const ch=Object.keys(now).filter(k=>now[k]!==prev[k]);if(ch.length>=2&&ch.length<=4)last=ch}prev=now;paint();
      const st=(document.getElementById('status')||{}).textContent||'';if(/كش/.test(st)&&!/مات/.test(st)){tag.classList.add('on');clearTimeout(tag.t);tag.t=setTimeout(()=>tag.classList.remove('on'),1300)}}).observe(board,{childList:true,subtree:true});
    prev=snap();return true}
  // إكس أو: نلوّن أطول صف متتالي للفايز
  function xo(){const board=document.getElementById('board');if(!board)return;
    const mark=()=>{board.querySelectorAll('.hg-win').forEach(c=>c.classList.remove('hg-win'));const st=(document.getElementById('status')||{}).textContent||'';if(!/فاز|فزت|ربح/.test(st))return;
      const cells=[...board.querySelectorAll('.cell')],n=Math.round(Math.sqrt(cells.length));if(n*n!==cells.length)return;
      const v=cells.map(c=>{const m=c.querySelector('.mark');return m?(m.classList.contains('x')?'x':'o'):''});let best=[];
      const dirs=[[0,1],[1,0],[1,1],[1,-1]];for(let r=0;r<n;r++)for(let c=0;c<n;c++){const s=v[r*n+c];if(!s)continue;for(const[dr,dc]of dirs){const run=[];let rr=r,cc=c;while(rr>=0&&rr<n&&cc>=0&&cc<n&&v[rr*n+cc]===s){run.push(rr*n+cc);rr+=dr;cc+=dc}if(run.length>best.length)best=run}}
      if(best.length>=3)best.forEach(i=>cells[i].classList.add('hg-win'))};
    new MutationObserver(mark).observe(document.body,{childList:true,subtree:true,characterData:true})}
  function boot(){tools();if(page==='chess')chess();if(page==='tic-tac-toe')xo()}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
  setTimeout(tools,1500);setTimeout(()=>{if(page==='chess'&&!document.querySelector('.hg-check'))chess()},1500);
})();

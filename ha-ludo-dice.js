// نرد اللودو يتدحرج بحركة حقيقية (2026-12-31): يقفز ويدور بثلاث أبعاد ووجوهه تتبدل بسرعة، وبعدين يوقف على الرقم.
(function(){
  const die=document.getElementById('die');if(!die)return;
  const css=document.createElement('style');
  css.textContent='html body #die{transform-style:preserve-3d;will-change:transform}'+
   'html body #die.rolling{animation:luTumble .8s cubic-bezier(.25,.8,.35,1)!important}'+
   '@keyframes luTumble{0%{transform:perspective(300px) translateY(0) rotateX(0) rotateZ(0) scale(1)}'+
   '18%{transform:perspective(300px) translateY(-34px) rotateX(200deg) rotateZ(90deg) scale(1.12)}'+
   '40%{transform:perspective(300px) translateY(-8px) rotateX(400deg) rotateZ(200deg) scale(1.05)}'+
   '58%{transform:perspective(300px) translateY(-18px) rotateX(560deg) rotateZ(290deg) scale(1.06)}'+
   '76%{transform:perspective(300px) translateY(0) rotateX(700deg) rotateZ(350deg) scale(.96)}'+
   '88%{transform:perspective(300px) translateY(-5px) rotateX(720deg) rotateZ(360deg) scale(1.02)}'+
   '100%{transform:perspective(300px) translateY(0) rotateX(720deg) rotateZ(360deg) scale(1)}}'+
   '.dice-row{position:relative}.lu-shadow{position:absolute;width:52px;height:10px;border-radius:50%;background:rgba(0,0,0,.35);filter:blur(3px);pointer-events:none;transition:transform .2s}'+
   'html body #die.rolling~.lu-shadow,.lu-shadow.go{animation:luShadow .8s ease-out}@keyframes luShadow{18%{transform:scale(.55);opacity:.5}40%{transform:scale(.9)}58%{transform:scale(.7)}76%,100%{transform:scale(1);opacity:1}}';
  document.head.appendChild(css);
  const FACES={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
  let busy=false;
  function face(n){const dg=die.querySelector('.dg');if(!dg)return;const cells=dg.querySelectorAll('i');cells.forEach((c,i)=>c.classList.toggle('on',FACES[n].includes(i)));}
  new MutationObserver(()=>{
    if(!die.classList.contains('rolling')||busy)return;busy=true;
    const final=die.innerHTML;let k=0;
    const t=setInterval(()=>{k++;face(1+Math.floor(Math.random()*6));if(k>=9){clearInterval(t);die.innerHTML=final;busy=false;}},72);
    try{navigator.vibrate&&navigator.vibrate([20,40,20])}catch(e){}
  }).observe(die,{attributes:true,attributeFilter:['class']});
})();

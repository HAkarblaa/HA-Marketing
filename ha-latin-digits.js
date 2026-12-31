/* خط التطبيق الموحّد (2026-12-31) */(function(){try{if(document.getElementById('haFontCss'))return;var s=document.currentScript&&document.currentScript.src||location.href;var l=document.createElement('link');l.id='haFontCss';l.rel='stylesheet';l.href=new URL('ha-font.css?v=20261231-1',s).href;(document.head||document.documentElement).appendChild(l);var p=document.createElement('link');p.rel='preload';p.as='font';p.type='font/woff2';p.crossOrigin='anonymous';p.href=new URL('fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2',s).href;(document.head||document.documentElement).appendChild(p)}catch(e){}})();
/* أرقام إنگليزية بكل التطبيق (2026-12-31): التواريخ والأسعار والأوقات تطلع 0-9 بدل ٠-٩. */
(function(){if(window.__haLatn)return;window.__haLatn=1;
var AR=/^(ar|fa|ckb|ku|ur|ps)\b/i;
function L(x){x=String(x);if(!AR.test(x)||/-nu-/.test(x))return x;return x+(/-u-/.test(x)?'-nu-latn':'-u-nu-latn');}
function fix(l){if(l==null||l==='')l=(document.documentElement.getAttribute('lang')||navigator.language||'ar');return Array.isArray(l)?l.map(L):L(l);}
function wrap(obj,k){var o=obj[k];if(typeof o!=='function')return;obj[k]=function(l,opt){if(opt&&opt.numberingSystem)return o.call(this,l,opt);try{return o.call(this,fix(l),opt)}catch(e){return o.call(this,l,opt)}};}
wrap(Number.prototype,'toLocaleString');wrap(BigInt&&BigInt.prototype||{},'toLocaleString');
['toLocaleString','toLocaleDateString','toLocaleTimeString'].forEach(function(k){wrap(Date.prototype,k)});
['NumberFormat','DateTimeFormat','RelativeTimeFormat','ListFormat'].forEach(function(k){var O=Intl[k];if(!O)return;
 var W=function(l,opt){var a=(opt&&opt.numberingSystem)?l:fix(l);try{return new O(a,opt)}catch(e){return new O(l,opt)}};
 W.prototype=O.prototype;W.supportedLocalesOf=O.supportedLocalesOf;try{Intl[k]=W}catch(e){}});
// أي رقم عربي مكتوب بالنص يتحول
var RX=/[\u0660-\u0669\u06F0-\u06F9]/g,MAP=function(c){var n=c.charCodeAt(0);return String.fromCharCode(48+(n>=0x6F0?n-0x6F0:n-0x660));};
if(/(^|\/)(quran|tajweed|duas|ziyarat|hussaini-poems)\.html$/i.test(location.pathname))return; // نصوص دينية تبقى مثل ما هي
var SKIP={SCRIPT:1,STYLE:1,TEXTAREA:1,INPUT:1,CODE:1,PRE:1};
function txt(n){if(n.nodeValue&&RX.test(n.nodeValue)){RX.lastIndex=0;n.nodeValue=n.nodeValue.replace(RX,MAP);}RX.lastIndex=0;}
function walk(r){if(!r)return;if(r.nodeType===3){var p=r.parentNode;if(p&&!SKIP[p.nodeName]&&!(p.isContentEditable))txt(r);return;}
 if(r.nodeType!==1||SKIP[r.nodeName]||r.isContentEditable)return;var w=document.createTreeWalker(r,4,null),n;while(n=w.nextNode()){var q=n.parentNode;if(q&&!SKIP[q.nodeName]&&!q.isContentEditable)txt(n);}}
function start(){walk(document.body);new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var m=ms[i];if(m.type==='characterData')walk(m.target);else for(var j=0;j<m.addedNodes.length;j++)walk(m.addedNodes[j]);}}).observe(document.body,{childList:true,subtree:true,characterData:true});
 document.addEventListener('input',function(e){var t=e.target;if(t&&(t.type==='tel'||t.type==='number'||t.inputMode==='numeric'||t.inputMode==='tel'||t.inputMode==='decimal')&&RX.test(t.value)){RX.lastIndex=0;var s=t.selectionStart;t.value=t.value.replace(RX,MAP);try{t.setSelectionRange(s,s)}catch(_){}}RX.lastIndex=0;},true);}
if(document.body)start();else document.addEventListener('DOMContentLoaded',start);
})();

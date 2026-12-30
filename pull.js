/* pull down to refresh, for the pages without a chart */
(function(){
 const NEED=90;
 const allowed=t=>(!document.getElementById('cv')||!!t.closest('#wl,.pane'))&&atTop(t);
 const keepTab=()=>{const m=document.body.className.match(/\bt-(wl|ck|tr|st)\b/);if(m)try{sessionStorage.setItem('dzfx.ptr',m[1])}catch(e){}};
 addEventListener('load',()=>setTimeout(()=>{try{const t=sessionStorage.getItem('dzfx.ptr');if(!t)return;sessionStorage.removeItem('dzfx.ptr');const b=document.querySelector('[data-t="'+t+'"]');if(b)b.click()}catch(e){}},150));
 const atTop=n=>{if(n.closest('input,textarea,select'))return false;for(;n;n=n.parentElement)if(n.scrollTop>0)return false;return true};
 const css=document.createElement('style');
 css.textContent='html,body,#wl,.pane{overscroll-behavior-y:contain}#ptr{position:fixed;left:50%;top:0;z-index:99;width:38px;height:38px;margin-left:-19px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#2962ff;color:#fff;font:700 22px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.35);transform:translateY(-60px);pointer-events:none}#ptr.go span{animation:ptr .7s linear infinite}#ptr span{display:block;line-height:1}@keyframes ptr{to{transform:rotate(360deg)}}';
 document.head.appendChild(css);
 const el=document.createElement('div');el.id='ptr';el.innerHTML='<span>\u21bb</span>';document.body.appendChild(el);
 let x=0,y=0,on=false,d=0,busy=false;
 const show=v=>{el.style.transform='translateY('+v+'px)'};
 const reset=()=>{on=false;d=0;show(-60)};
 addEventListener('touchstart',e=>{if(busy)return;reset();if(e.touches.length!==1||!allowed(e.target))return;on=true;x=e.touches[0].clientX;y=e.touches[0].clientY},{passive:true});
 addEventListener('touchmove',e=>{if(!on||busy)return;const t=e.touches[0],dy=t.clientY-y,dx=Math.abs(t.clientX-x);
  if(e.touches.length!==1||(dx>12&&dx>dy)){reset();return}
  d=Math.max(0,dy);show(d<10?-60:Math.min(d,NEED+20)-50);el.style.opacity=d>=NEED?1:.6;el.firstChild.style.transform='rotate('+d*3+'deg)'},{passive:true});
 addEventListener('touchend',()=>{if(!on||busy)return;if(d<NEED){reset();return}
  busy=true;on=false;el.firstChild.style.transform='';el.classList.add('go');show(56);setTimeout(()=>{keepTab();location.reload()},250)},{passive:true});
 addEventListener('touchcancel',()=>{if(!busy)reset()},{passive:true});
 addEventListener('pageshow',e=>{if(e.persisted){busy=false;el.classList.remove('go');reset()}});
})();

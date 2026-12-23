/* Thirdbots website: menu, motion, gold artwork, ZeroLeak chat, forms. Shared by every page. */
{
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches,$=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const MAIL=()=>window.THIRDBOTS_EMAIL||'support@thirdbots.com',okMail=m=>/^\S+@\S+\.\S+$/.test(m),first=n=>n.split(' ')[0];
const link=(subj,body)=>'mailto:'+MAIL()+'?subject='+encodeURIComponent(subj)+'&body='+encodeURIComponent(body);
const send=async l=>{try{return !!(window.thirdbots&&await window.thirdbots.sendLead(l))}catch(_){return false}};

/* navigation */
const nav=$('#nav'),mb=$('#mb'),menu=$('#menu');
const setMenu=o=>{mb.setAttribute('aria-expanded',o);mb.setAttribute('aria-label',o?'Close menu':'Open menu');menu.classList.toggle('on',o);document.documentElement.style.overflow=o?'hidden':'';$$('main,footer').forEach(e=>e.inert=o)};
mb.onclick=()=>setMenu(mb.getAttribute('aria-expanded')!=='true');
menu.onclick=e=>{if(e.target.closest('a'))setMenu(false)};
addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.classList.contains('on')){setMenu(false);mb.focus()}});
matchMedia('(min-width:761px)').addEventListener('change',()=>setMenu(false));
$('#yr').textContent=new Date().getFullYear();

/* artwork: a still picture first, then the moving version while it is on screen */
const small=matchMedia('(max-width:760px)').matches,save=navigator.connection&&navigator.connection.saveData;
if(!RM&&!save&&'IntersectionObserver' in window){
 const vo=new IntersectionObserver(es=>es.forEach(({target:v,isIntersecting:on})=>{if(on){if(!v.src)v.src=small&&v.dataset.small||v.dataset.src;v.play().catch(()=>{})}else v.pause()}),{rootMargin:'120px'});
 const start=()=>$$('video[data-src]').forEach(v=>vo.observe(v));
 document.readyState==='complete'?start():addEventListener('load',start);
}

/* reveals, gentle parallax and the approach line */
if(!RM&&'IntersectionObserver' in window){
 const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{rootMargin:'0px 0px -7% 0px',threshold:.08});
 $$('.rv').forEach(e=>io.observe(e));
 const art=$('.hero .art'),fold=$('.fold img'),steps=$('.steps');let mx=0,my=0,q=0;
 const paint=()=>{q=0;const h=innerHeight;
  if(art&&!small&&scrollY<h*1.3)art.style.transform='translate3d('+(mx*-16)+'px,'+(my*-12+scrollY*.13)+'px,0)';
  if(fold){const r=fold.parentElement.getBoundingClientRect();if(r.top<h&&r.bottom>0)fold.style.transform='translateY('+((r.top+r.height/2-h/2)/h*-6).toFixed(2)+'%)'}
  if(steps){const r=steps.getBoundingClientRect();steps.style.setProperty('--p',Math.min(1,Math.max(0,(h*.86-r.top)/(small?r.height+h*.2:h*.52))).toFixed(3))}};
 const ask=()=>{if(!q)q=requestAnimationFrame(paint)};
 addEventListener('scroll',ask,{passive:true});addEventListener('resize',ask);
 if(matchMedia('(pointer:fine)').matches)addEventListener('pointermove',e=>{mx=e.clientX/innerWidth-.5;my=e.clientY/innerHeight-.5;if(scrollY<innerHeight)ask()},{passive:true});
 paint();
}else $$('.rv').forEach(e=>e.classList.add('in'));
const onS=()=>nav.classList.toggle('sc',scrollY>24);addEventListener('scroll',onS,{passive:true});onS();

/* contact form: saved to Leads in the workspace; if that fails, the visitor sends it by email */
const form=$('#form');
if(form){
 const pick=v=>{const s=$('#fs');if([...s.options].some(o=>o.value===v))s.value=v};
 const want=new URLSearchParams(location.search).get('for');if(want)pick(want);
 document.addEventListener('click',e=>{const a=e.target.closest('[data-svc]');if(a){pick(a.dataset.svc);form.classList.remove('sent')}});
 form.addEventListener('submit',async e=>{e.preventDefault();
  const n=$('#fn').value.trim(),m=$('#fe').value.trim(),co=$('#fc').value.trim(),svc=$('#fs').value,t=$('#fm').value.trim(),err=$('#err');
  const bad=(s,id)=>{err.textContent=s;$(id).focus()};
  if(!n)return bad('Add your name so we know who to reply to.','#fn');
  if(!okMail(m))return bad('That email address looks incomplete.','#fe');
  if(!t)return bad('Add a line or two about the project.','#fm');
  err.textContent='';
  const subj=svc?'New project: '+svc:'New project enquiry',body='Name: '+n+'\nEmail: '+m+(co?'\nCompany: '+co:'')+(svc?'\nService: '+svc:'')+'\n\n'+t;
  $('#sum').textContent='To: '+MAIL()+'\nSubject: '+subj+'\n\n'+body;$('#mailto').href=link(subj,body);
  const b=form.querySelector('[type=submit]');b.disabled=true;
  const ok=await send({name:n,email:m,company:co,service:svc,timing:'',message:t,website:$('#fw').value});b.disabled=false;
  $('#dh').textContent=ok?'Thank you, '+first(n)+'.':'One more step.';
  $('#dp').textContent=ok?'Your message is with us. A person from Thirdbots will reply to '+m+'. Here is a copy for you.':'We could not send it from here. Send it with Gmail, or copy it.';
  $('#mailto').hidden=ok;form.classList.add('sent');$('#dh').focus({preventScroll:true})});
 $('#copy').onclick=async e=>{const b=e.currentTarget;try{await navigator.clipboard.writeText($('#sum').textContent);b.textContent='Copied'}catch(_){b.textContent='Select the text to copy it'}setTimeout(()=>b.textContent='Copy',2200)};
 $('#edit').onclick=()=>{form.classList.remove('sent');$('#fn').focus()};
}

/* waitlist */
const wl=$('#wl');
if(wl&&wl.showModal){
 const f=$('#wlf');let who='ZeroLeak';
 document.addEventListener('click',e=>{const a=e.target.closest('[data-wait]');if(!a)return;e.preventDefault();who=a.dataset.wait;wl.classList.remove('sent-ok');$('#wlerr').textContent='';wl.showModal();$('#wln').focus()},true);
 $('#wl .x').onclick=$('#wl-close').onclick=()=>wl.close();wl.addEventListener('click',e=>{if(e.target===wl)wl.close()});
 f.addEventListener('submit',async e=>{e.preventDefault();const n=$('#wln').value.trim(),m=$('#wle').value.trim(),err=$('#wlerr');
  if(!n){err.textContent='Add your name.';$('#wln').focus();return}
  if(!okMail(m)){err.textContent='That email address looks incomplete.';$('#wle').focus();return}
  err.textContent='';const b=f.querySelector('[type=submit]');b.disabled=true;
  const ok=await send({name:n,email:m,service:who+' waitlist',timing:'Waitlist',message:'Joined the '+who+' waitlist from the website.',website:$('#wlw').value});b.disabled=false;
  if(!ok){err.textContent='Something went wrong. ';const a=document.createElement('a');a.href=link(who+' waitlist','Please add me to the '+who+' waitlist.\n\nName: '+n+'\nEmail: '+m);a.textContent='Email us instead';err.append(a);return}
  $('#wl-dh').textContent="You're on the list, "+first(n)+'.';$('#wl-dp').textContent="Your place is saved. We'll email "+m+' as soon as '+who+' opens.';wl.classList.add('sent-ok');f.reset();$('#wl-dh').focus()});
}

/* data deletion request */
const df=$('#dform');
if(df){df.addEventListener('submit',e=>{e.preventDefault();const n=$('#dn').value.trim(),m=$('#de').value.trim(),x=$('#dm').value.trim(),err=$('#derr');
  if(!n){err.textContent='Add your name.';$('#dn').focus();return}
  if(!okMail(m)){err.textContent='That email address looks incomplete.';$('#de').focus();return}
  err.textContent='';const subj='Data deletion request',body='Please delete my personal data.\n\nName: '+n+'\nEmail: '+m+'\nScope: '+$('input[name=scope]:checked').value+(x?'\n\nDetails: '+x:'');
  $('#dsum').textContent='To: '+MAIL()+'\nSubject: '+subj+'\n\n'+body;$('#dmail').href=link(subj,body);df.classList.add('sent')});
 $('#dedit').onclick=()=>df.classList.remove('sent')}

/* ZeroLeak example chat: plays short conversations while it is on screen */
const feed=$('.feed');
if(feed&&!RM&&'IntersectionObserver' in window){
 const C=[
  [['u','I want to book a game slot for Saturday.'],['a','Sure! These slots are open on Saturday:',['4:00 PM','6:00 PM','8:00 PM'],1],['u','Book 6 PM for 4 players.'],['a','Done. Court 2 is booked for Saturday at 6 PM. Confirmation sent on WhatsApp.']],
  [['u','Did the Northwind invoice get paid?'],['a','Yes, it came in this morning. I\'ve marked it paid in the sheet.'],['u','Great, send them a thank-you.'],['a','Sent. I\'ve also scheduled their next invoice for 1 January.']],
  [['u','Can I get a haircut tomorrow?'],['a','Tomorrow these times are free:',['11:30 AM','3:00 PM','5:30 PM'],1],['u','3 PM works for me.'],['a','Booked. See you tomorrow at 3 PM. I\'ll send a reminder an hour before.']]];
 let on=false;new IntersectionObserver(([e])=>on=e.isIntersecting,{threshold:.2}).observe(feed);
 const wait=async ms=>{await new Promise(r=>setTimeout(r,ms));while(!on||document.hidden)await new Promise(r=>setTimeout(r,400))};
 const add=(w,t)=>{const m=document.createElement('div');m.className='m '+w+' in';m.textContent=t;feed.append(m);return m};
 (async()=>{for(let i=0;;i=(i+1)%C.length){await wait(300);feed.classList.add('clear');await wait(420);feed.textContent='';feed.classList.remove('clear');
  for(const[w,t,ch,p]of C[i]){await wait(700);
   if(w==='u')add('u',t);else{const m=add('a','');m.innerHTML='<span class="ty"><i></i><i></i><i></i></span>';await wait(1100);m.textContent=t;
    if(ch){const r=document.createElement('span');r.className='qr';ch.forEach(c=>{const s=document.createElement('span');s.textContent=c;r.append(s)});m.append(r);await wait(1100);r.children[p].className='sel'}}
   await wait(900)}
  await wait(2800)}})();
}
}

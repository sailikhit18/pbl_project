(() => {
  const root=document.documentElement;
  let choice;
  try{choice=localStorage.getItem('blueprint-theme');}catch{}
  const preferred=matchMedia('(prefers-color-scheme: dark)');
  root.dataset.theme=choice || 'dark';
  document.addEventListener('DOMContentLoaded',()=>{
    const tools=document.createElement('div');tools.className='studio-tools';
    const profile=document.createElement('a');profile.href='profile.html';profile.textContent='Profile';
    const button=document.createElement('button');button.type='button';
    function sync(){const dark=root.dataset.theme==='dark';button.textContent=dark?'☀':'☾';button.title=button.ariaLabel='Switch to '+(dark?'light':'dark')+' mode';}
    button.onclick=()=>{choice=root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';try{localStorage.setItem('blueprint-theme',choice);}catch{}sync();};
    preferred.addEventListener('change',e=>{if(!choice){root.dataset.theme='dark';sync();}});
    sync();tools.append(profile,button);const header=document.querySelector('header');
    if(header)header.append(tools);else{tools.classList.add('floating-tools');document.body.append(tools);}
    const stages=Array.from(document.querySelectorAll('[data-stage]'));
    if(stages.length){
      let current=0,timer;
      function select(i){current=i;stages.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));document.dispatchEvent(new CustomEvent('blueprint:select-stage',{detail:i}));}
      stages.forEach((b,i)=>b.onclick=()=>{clearInterval(timer);select(i);});
      const pause=document.querySelector('[data-motion]');
      function play(){timer=setInterval(()=>select((current+1)%stages.length),4800);pause.textContent='Pause animation';}
      pause.onclick=()=>{if(pause.textContent==='Pause animation'){clearInterval(timer);pause.textContent='Play animation';}else play();};
      stages.forEach(b=>b.addEventListener('click',()=>{pause.textContent='Play animation';}));
      document.addEventListener('blueprint:stage-visible',e=>{current=e.detail;});
      // The scroll position selects the initial plate, including on back navigation.
      const stopAway = () => {
        const scene = document.querySelector(".build-scene").getBoundingClientRect();
        if (scene.bottom <= innerHeight / 2 || document.hidden) { clearInterval(timer); pause.textContent="Play animation"; }
      };
      addEventListener("scroll", stopAway, {passive:true});
      document.addEventListener("visibilitychange",stopAway);
    }
  });
})();

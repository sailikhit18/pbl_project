(async () => {
  const B=window.BPBackend, app=window.BP, S=app.STORAGE;
  const el=id=>document.getElementById(id);
  const status=text=>{el('profile-status').textContent=text;};
  const user=app.read(S.user,null), session=app.read(S.session,null);
  if(!user || session?.email!==user.email){el('guest-profile').hidden=false;return;}
  await B.ready;
  const cloud=Boolean(session.cloud);
  const active=cloud ? await B.currentUser() : null;
  if(cloud && (!active || active.id!==user.id)){status('Reconnect and sign in to manage this account.');return;}
  const form=el('details'), field=name=>form.elements.namedItem(name);
  let profile={name:user.name || user.email,location:'',country:'',bio:'',photo:'',...user.profile};
  if(cloud){
    const {data,error}=await B.client.from('designer_profiles').select('*').eq('id',active.id).maybeSingle();
    if(error){status('Profile unavailable. Check your connection and run the profile migration in DEPLOY.md.');return;}
    if(data)profile=data;
  }
  for(const k of ['name','location','country','bio'])field(k).value=profile[k];
  let photo=profile.photo;
  function avatar(){
    const target=el('avatar');target.replaceChildren();
    if(photo.startsWith('data:image/jpeg;base64,')){const img=new Image();img.src=photo;img.alt='Profile photo';target.append(img);}
    else target.textContent=Array.from(field('name').value.trim())[0]?.toUpperCase() || '•';
  }
  avatar();el('account-settings').hidden=false;
  el('email-form').elements.email.value=user.email;
  el('local-password').hidden=cloud;
  el('photo').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    try{
      if(file.size>8*1024*1024)throw Error('Choose an image under 8 MB.');
      const bitmap=await createImageBitmap(file), canvas=document.createElement('canvas');canvas.width=canvas.height=160;
      const ctx=canvas.getContext('2d'), side=Math.min(bitmap.width,bitmap.height);
      ctx.fillStyle='#fff';ctx.fillRect(0,0,160,160);
      ctx.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,160,160);bitmap.close();
      photo=canvas.toDataURL('image/jpeg',.8);avatar();status('Photo ready. Select Save changes.');
    }catch(err){status(err.message);}
  };
  form.onsubmit=async e=>{
    e.preventDefault();const record=Object.fromEntries(new FormData(form));
    record.name=record.name.trim();record.photo=photo;
    if(!record.name){status('Enter your name.');return;}
    if(cloud){const {error}=await B.client.from('designer_profiles').upsert({...record,id:active.id});if(error){status(error.message);return;}}
    user.profile=record;user.name=record.name;app.write(S.user,user);status('Profile saved.');
  };
  el('email-form').onsubmit=async e=>{
    e.preventDefault();const email=e.target.elements.email.value.trim().toLowerCase();
    if(cloud){const {error}=await B.client.auth.updateUser({email},{emailRedirectTo:new URL('login.html?confirmed=1',location.href).href});
      status(error?.message || 'Check your current and new inboxes for confirmation, then sign in with your new address.');return;}
    const password=e.target.elements.password.value;
    if(await app.hashPassword(password,user.email)!==user.passwordHash){status('Check your current password.');return;}
    const plans=app.read(S.projects,[]);plans.forEach(p=>{if(p.owner===user.email)p.owner=email;});
    user.passwordHash=await app.hashPassword(password,email);user.email=email;session.email=email;
    app.write(S.projects,plans);app.write(S.user,user);app.write(S.session,session);status('Email changed.');
  };
  el('logout').onclick=async()=>{if(cloud)await B.signOut();app.remove(S.session);location.href='index.html';};
  el('delete').onclick=async e=>{
    if(el('confirm-delete').value!=='DELETE'){status('Type DELETE to confirm.');return;}
    e.target.disabled=true;
    try{
      if(cloud){const {error}=await B.client.rpc('delete_my_designer_account',{confirmation:'DELETE'});if(error)throw error;await B.client.auth.signOut({scope:'local'});}
      const plans=app.read(S.projects,[]), owned=new Set(plans.filter(p=>p.owner===user.email).map(p=>p.id));
      app.write(S.projects,plans.filter(p=>!owned.has(p.id)));
      if(owned.has(app.read(S.current,null)))app.remove(S.current);
      app.remove(S.session);app.remove(S.user);location.href='index.html';
    }catch(err){status(err.message);el('delete').disabled=false;}
  };
})();

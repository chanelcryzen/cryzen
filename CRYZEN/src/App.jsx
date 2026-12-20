import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Upload } from 'tus-js-client';
import { LiveKitRoom, VideoConference } from '@livekit/components-react';
import '@livekit/components-styles';
import { supabase } from './supabase';
import LandingPage from './LandingPage';

export default function App() {
  const [session,setSession]=useState(null),[profile,setProfile]=useState(null);
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[name,setName]=useState('');
  const [showAuth,setShowAuth]=useState(false),[register,setRegister]=useState(false);
  const [users,setUsers]=useState([]),[pendingUsers,setPendingUsers]=useState([]),[groups,setGroups]=useState([]),[onlineUsers,setOnlineUsers]=useState([]),[notificationPermission,setNotificationPermission]=useState(typeof Notification==='undefined'?'unsupported':Notification.permission),[groupCall,setGroupCall]=useState(null);
  const [selected,setSelected]=useState(null),[chatType,setChatType]=useState('private');
  const [messages,setMessages]=useState([]),[draft,setDraft]=useState(''),[search,setSearch]=useState('');
  const [groupName,setGroupName]=useState(''),[notice,setNotice]=useState('');
  const [incoming,setIncoming]=useState(null),[callState,setCallState]=useState('');
  const [pc,setPc]=useState(null),[localStream,setLocalStream]=useState(null),[remoteStream,setRemoteStream]=useState(null);
  const [muted,setMuted]=useState(false),[cameraOff,setCameraOff]=useState(false),[uploadProgress,setUploadProgress]=useState(null);
  const channelRef=useRef(null),peerRef=useRef(null),localRef=useRef(null),remoteRef=useRef(null),pendingIce=useRef([]),selectedRef=useRef(null),chatTypeRef=useRef('private'),activeCallRef=useRef(null);
  selectedRef.current=selected;chatTypeRef.current=chatType;

  useEffect(()=>{
    if(!supabase)return;
    supabase.auth.getSession().then(({data})=>setSession(data.session));
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s));
    return ()=>subscription.unsubscribe();
  },[]);
  useEffect(()=>{if(session)loadProfile();else{setProfile(null);setUsers([]);setGroups([])}},[session]);
  useEffect(()=>{
    if(!session||!profile||(profile.status!=='approved'&&profile.role!=='admin')){setOnlineUsers([]);return}
    const channel=supabase.channel('cryzen-presence',{config:{presence:{key:session.user.id}}});
    channel.on('presence',{event:'sync'},()=>setOnlineUsers(Object.keys(channel.presenceState())));
    channel.subscribe(status=>{if(status==='SUBSCRIBED')channel.track({user_id:session.user.id,display_name:profile.full_name||profile.email||'Anggota',online_at:new Date().toISOString()})});
    return ()=>{supabase.removeChannel(channel)};
  },[session,profile]);
  useEffect(()=>{
    if(!session||!profile||(profile.status!=='approved'&&profile.role!=='admin'))return;
    const channel=supabase.channel('cryzen-inbox-'+session.user.id)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'messages'},async p=>{
        if(p.new.sender_id===session.user.id)return;
        const {data:conversation}=await supabase.from('conversations').select('id,user1,user2').eq('id',p.new.conversation_id).maybeSingle();
        if(!conversation||![conversation.user1,conversation.user2].includes(session.user.id))return;
        if(chatTypeRef.current==='private'&&selectedRef.current?.conversation_id===p.new.conversation_id)return;
        const body=p.new.content||p.new.attachment_name||'Lampiran baru';
        if(typeof Notification!=='undefined'&&Notification.permission==='granted')new Notification('Pesan baru · CRYZEN',{body});
        setNotice('Pesan baru masuk: '+body.slice(0,70));
      })
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'group_messages'},async p=>{
        if(p.new.sender_id===session.user.id)return;
        const {data:membership}=await supabase.from('group_members').select('group_id').eq('group_id',p.new.group_id).eq('user_id',session.user.id).maybeSingle();
        if(!membership)return;
        if(chatTypeRef.current==='group'&&selectedRef.current?.id===p.new.group_id)return;
        const body=p.new.content||p.new.attachment_name||'Lampiran baru';
        if(typeof Notification!=='undefined'&&Notification.permission==='granted')new Notification('Pesan grup baru · CRYZEN',{body});
        setNotice('Pesan grup baru masuk: '+body.slice(0,70));
      }).subscribe();
    return ()=>{supabase.removeChannel(channel)};
  },[session,profile]);
  async function enableNotifications(){
    if(typeof Notification==='undefined'){setNotificationPermission('unsupported');setNotice('Browser ini tidak mendukung notifikasi desktop.');return}
    const permission=await Notification.requestPermission();setNotificationPermission(permission);
    setNotice(permission==='granted'?'Notifikasi CRYZEN diaktifkan.':'Izin notifikasi tidak diberikan.');
  }
  async function loadProfile(){
    const {data,error}=await supabase.from('profiles').select('*').eq('id',session.user.id).maybeSingle();
    if(error){setNotice(error.message);return} setProfile(data);
    if(data && (data.role==='admin'||data.status==='approved')){
      const {data:rows}=await supabase.from('profiles').select('*').neq('id',session.user.id).eq('status','approved').order('full_name');
      setUsers(rows||[]);
      if(data.role==='admin'){const {data:p}=await supabase.from('profiles').select('*').eq('status','pending').order('created_at');setPendingUsers(p||[])}
      const {data:membership}=await supabase.from('group_members').select('group_id, groups(id,name,description,created_at)').eq('user_id',session.user.id);
      setGroups((membership||[]).map(x=>x.groups).filter(Boolean));
    }
  }
  async function reviewMember(id,status){
    const {error}=await supabase.from('profiles').update({status}).eq('id',id);
    if(error)setNotice(error.message);else{await loadProfile();setNotice(status==='approved'?'Anggota diterima.':'Pendaftaran ditolak.')}
  }
  async function authSubmit(e){
    e.preventDefault();setNotice('');
    if(!supabase){setNotice('Login belum aktif. Supabase belum dikonfigurasi.');return}
    if(register){
      const {error}=await supabase.auth.signUp({email,password,options:{data:{full_name:name,name}}});
      setNotice(error?error.message:'Pendaftaran terkirim. Tunggu persetujuan admin.');
    }else{const {error}=await supabase.auth.signInWithPassword({email,password});if(error)setNotice(error.message)}
  }
  async function hydrateAttachmentMessages(rows){
    return Promise.all((rows||[]).map(async message=>{
      if(!message.attachment_path)return message;
      const {data,error}=await supabase.storage.from('cryzen-files').createSignedUrl(message.attachment_path,60*60);
      return {...message,attachment_url:error?null:data?.signedUrl||null,attachment_error:error?.message||null};
    }));
  }
  async function refreshOpenChatAttachments(){
    if(!selected)return;
    const table=chatType==='group'?'group_messages':'messages';
    const key=chatType==='group'?'group_id':'conversation_id';
    const id=chatType==='group'?selected.id:selected.conversation_id;
    const {data,error}=await supabase.from(table).select('*').eq(key,id).order('created_at');
    if(!error)setMessages(await hydrateAttachmentMessages(data||[]));
  }
  async function cleanupChat(){
    if(channelRef.current){await supabase.removeChannel(channelRef.current);channelRef.current=null}
    setSelected(null);setMessages([]);
  }
  async function openChat(user){
    if(channelRef.current){await supabase.removeChannel(channelRef.current);channelRef.current=null}
    setChatType('private');setSelected(user);setMessages([]);
    const uid=session.user.id;
    let {data:conv,error}=await supabase.from('conversations').select('*').or('and(user1.eq.'+uid+',user2.eq.'+user.id+'),and(user1.eq.'+user.id+',user2.eq.'+uid+')').limit(1).maybeSingle();
    if(error){setNotice(error.message);return}
    if(!conv){const {data:newConv,error:createError}=await supabase.from('conversations').insert({user1:uid,user2:user.id}).select().single();if(createError){setNotice(createError.message);return}conv=newConv}
    setSelected({...user,conversation_id:conv.id});
    const {data}=await supabase.from('messages').select('*').eq('conversation_id',conv.id).order('created_at');
    setMessages(await hydrateAttachmentMessages(data||[]));
    channelRef.current=supabase.channel('private-chat-'+conv.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:'conversation_id=eq.'+conv.id},async p=>{const [row]=await hydrateAttachmentMessages([p.new]);setMessages(m=>m.some(x=>x.id===row.id)?m:m.concat(row))}).subscribe();
  }
  async function openGroup(group){
    if(channelRef.current){await supabase.removeChannel(channelRef.current);channelRef.current=null}
    setChatType('group');setSelected(group);setMessages([]);
    const {data}=await supabase.from('group_messages').select('*').eq('group_id',group.id).order('created_at');
    setMessages(await hydrateAttachmentMessages(data||[]));
    channelRef.current=supabase.channel('group-chat-'+group.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'group_messages',filter:'group_id=eq.'+group.id},async p=>{const [row]=await hydrateAttachmentMessages([p.new]);setMessages(m=>m.some(x=>x.id===row.id)?m:m.concat(row))}).subscribe();
  }
  useEffect(()=>{
    if(!selected)return;
    const timer=setInterval(()=>refreshOpenChatAttachments(),50*60*1000);
    return ()=>clearInterval(timer);
  },[selected?.id,selected?.conversation_id,chatType]);
  async function createGroup(e){
    e.preventDefault();if(!groupName.trim())return;
    const {data,error}=await supabase.from('groups').insert({name:groupName.trim(),created_by:session.user.id}).select().single();
    if(error){setNotice(error.message);return}
    const {error:memberError}=await supabase.from('group_members').insert({group_id:data.id,user_id:session.user.id,member_role:'owner'});
    if(memberError){setNotice('Grup dibuat, tetapi gagal menambahkan pemilik: '+memberError.message);return}
    setGroupName('');await loadProfile();openGroup(data);setNotice('Grup berhasil dibuat.');
  }
  async function addAllApprovedMembers(){
    if(!selected||chatType!=='group')return;
    const existing=await supabase.from('group_members').select('user_id').eq('group_id',selected.id);
    const have=new Set((existing.data||[]).map(x=>x.user_id));
    const additions=users.filter(u=>!have.has(u.id)).map(u=>({group_id:selected.id,user_id:u.id,member_role:'member'}));
    if(!additions.length){setNotice('Semua anggota sudah ada di grup.');return}
    const {error}=await supabase.from('group_members').insert(additions);
    setNotice(error?error.message:additions.length+' anggota ditambahkan.');
  }
  async function sendMessage(e){
    e.preventDefault();if(!selected)return;
    const content=draft.trim();if(!content)return;
    const table=chatType==='group'?'group_messages':'messages';
    const payload=chatType==='group'?{group_id:selected.id,sender_id:session.user.id,content}:{conversation_id:selected.conversation_id,sender_id:session.user.id,content};
    const {error}=await supabase.from(table).insert(payload);
    if(error)setNotice(error.message);else setDraft('');
  }
  async function compressPhoto(file){
    if(!file.type.startsWith('image/')||file.type==='image/gif'||file.size<350*1024)return file;
    try{
      const bitmap=await createImageBitmap(file);
      const scale=Math.min(1,1920/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.78));
      return blob&&blob.size<file.size?new File([blob],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg',lastModified:Date.now()}):file;
    }catch{return file}
  }
  async function uploadOneAttachment(original,mode){
    const file=mode==='media'&&original.type.startsWith('image/')?await compressPhoto(original):original;
    const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
    const chatId=chatType==='group'?selected.id:selected.conversation_id;
    const resumeKey='cryzen-upload:'+session.user.id+':'+chatType+':'+chatId+':'+file.name+':'+file.size+':'+file.lastModified;
    let path=localStorage.getItem(resumeKey);
    if(!path){path=session.user.id+'/'+(chatType==='group'?'group':'private')+'/'+chatId+'/'+file.lastModified+'-'+file.size+'-'+Date.now()+'-'+safeName;localStorage.setItem(resumeKey,path);}
    const {data:{session:authSession}}=await supabase.auth.getSession();
    if(!authSession?.access_token)throw new Error('Sesi login berakhir. Silakan masuk kembali.');
    const configuredUrl=import.meta.env.VITE_SUPABASE_URL;
    if(!configuredUrl)throw new Error('URL Supabase belum dikonfigurasi.');
    const projectId=new URL(configuredUrl).hostname.split('.')[0];
    const endpoint=`https://${projectId}.storage.supabase.co/storage/v1/upload/resumable`;
    await new Promise((resolve,reject)=>{
      const upload=new Upload(file,{
        endpoint,
        retryDelays:[0,3000,5000,10000,20000],
        headers:{authorization:`Bearer ${authSession.access_token}`,apikey:import.meta.env.VITE_SUPABASE_ANON_KEY},
        uploadDataDuringCreation:true,
        removeFingerprintOnSuccess:true,
        chunkSize:6*1024*1024,
        fingerprint:()=>Promise.resolve('cryzen:'+path),
        metadata:{bucketName:'cryzen-files',objectName:path,contentType:file.type||'application/octet-stream',cacheControl:'3600'},
        onError:reject,
        onProgress:(bytesUploaded,bytesTotal)=>{
          const percent=Math.round(bytesUploaded/bytesTotal*100);
          setUploadProgress({name:original.name,percent});
          setNotice('Mengunggah '+original.name+' · '+percent+'%');
        },
        onSuccess:resolve
      });
      upload.findPreviousUploads().then(previous=>{
        if(previous.length)upload.resumeFromPreviousUpload(previous[0]);
        upload.start();
      }).catch(reject);
    });
    setUploadProgress(null);
    localStorage.removeItem(resumeKey);
    const payload=chatType==='group'?{group_id:selected.id,sender_id:session.user.id,content:'',attachment_path:path,attachment_name:original.name}:{conversation_id:selected.conversation_id,sender_id:session.user.id,content:'',attachment_path:path,attachment_name:original.name};
    const {error}=await supabase.from(chatType==='group'?'group_messages':'messages').insert(payload);
    if(error)throw error;
  }
  async function uploadAttachment(e,mode){
    const files=Array.from(e.target.files||[]);e.target.value='';if(!files.length||!selected)return;
    if(mode==='media'&&files.length>100){setNotice('Maksimal 100 foto/video dalam satu pengiriman.');return}
    const maxDocument=2*1024*1024*1024;
    const connection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
    const slow=!!connection&&(/2g|3g/.test(connection.effectiveType||'')||(connection.downlink&&connection.downlink<1.5));
    const maxVideo=(slow?64:100)*1024*1024;
    for(const file of files){
      if(mode==='document'&&file.size>maxDocument){setNotice('Dokumen maksimal 2 GB per file.');return}
      if(mode==='media'&&!file.type.startsWith('image/')&&!file.type.startsWith('video/')){setNotice('Menu Media hanya menerima foto dan video. Gunakan Dokumen untuk jenis file lain.');return}
      if(mode==='media'&&file.type.startsWith('video/')&&file.size>maxVideo){setNotice('Batas video media biasa untuk koneksi '+(slow?'lambat':'cepat')+' adalah '+(slow?'64':'100')+' MB. Kirim sebagai dokumen jika ingin mempertahankan file asli (maks. 2 GB).');return}
    }
    setNotice('Mengirim '+files.length+' item…');
    for(let i=0;i<files.length;i++){
      try{await uploadOneAttachment(files[i],mode);setNotice('Mengirim '+(i+1)+'/'+files.length+' item…')}
      catch(err){setUploadProgress(null);setNotice('Gagal mengirim '+files[i].name+': '+err.message);return}
    }
    setNotice(files.length+' item berhasil dikirim.');
  }
  async function getIceServers(){
    const fallback=[{urls:'stun:stun.l.google.com:19302'}];
    const {data,error}=await supabase.functions.invoke('turn-credentials');
    if(error||!data?.iceServers?.length){setNotice('TURN belum tersedia; panggilan memakai STUN dan mungkin gagal pada sebagian jaringan.');return fallback}
    return [...fallback,...data.iceServers];
  }
  async function startGroupCall(video){
    if(chatType!=='group'||!selected)return;
    const {data,error}=await supabase.functions.invoke('livekit-token',{body:{groupId:selected.id}});
    if(error||!data?.token||!data?.url){setNotice('Panggilan grup belum siap: '+(error?.message||data?.error||'Layanan media belum dikonfigurasi.'));return}
    setGroupCall({token:data.token,url:data.url,video});
  }
  async function startCall(video){
    if(chatType!=='private'||!selected?.conversation_id){setNotice('Panggilan grup akan diaktifkan setelah layanan panggilan grup terhubung.');return}
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video});
      const peer=new RTCPeerConnection({iceServers:await getIceServers()});
      peerRef.current=peer;activeCallRef.current={conversation_id:selected.conversation_id,peer_id:selected.id};localRef.current=stream;setPc(peer);setLocalStream(stream);
      stream.getTracks().forEach(t=>peer.addTrack(t,stream));
      peer.ontrack=e=>{remoteRef.current=e.streams[0];setRemoteStream(e.streams[0])};
      peer.onicecandidate=e=>{if(e.candidate)supabase.from('call_signals').insert({conversation_id:selected.conversation_id,sender_id:session.user.id,recipient_id:selected.id,signal:{type:'ice',candidate:e.candidate}})};
      const offer=await peer.createOffer();await peer.setLocalDescription(offer);
      const {error}=await supabase.from('call_signals').insert({conversation_id:selected.conversation_id,sender_id:session.user.id,recipient_id:selected.id,signal:{type:'offer',sdp:offer.sdp,media:video?'video':'audio'}});
      if(error)throw error;setCallState(video?'Memanggil video…':'Memanggil suara…');
    }catch(err){setNotice('Panggilan gagal: '+err.message);hangup()}
  }
  async function answerCall(){
    if(!incoming)return;
    try{
      const video=incoming.signal.media==='video';
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video});
      const peer=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
      peerRef.current=peer;activeCallRef.current={conversation_id:selected.conversation_id,peer_id:selected.id};localRef.current=stream;setPc(peer);setLocalStream(stream);
      stream.getTracks().forEach(t=>peer.addTrack(t,stream));
      peer.ontrack=e=>{remoteRef.current=e.streams[0];setRemoteStream(e.streams[0])};
      peer.onicecandidate=e=>{if(e.candidate)supabase.from('call_signals').insert({conversation_id:incoming.conversation_id,sender_id:session.user.id,recipient_id:incoming.sender_id,signal:{type:'ice',candidate:e.candidate}})};
      await peer.setRemoteDescription({type:'offer',sdp:incoming.signal.sdp});
      const answer=await peer.createAnswer();await peer.setLocalDescription(answer);
      const {error}=await supabase.from('call_signals').insert({conversation_id:incoming.conversation_id,sender_id:session.user.id,recipient_id:incoming.sender_id,signal:{type:'answer',sdp:answer.sdp}});
      if(error)throw error;setIncoming(null);setCallState('Panggilan tersambung');
      for(const candidate of pendingIce.current.splice(0)){try{await peer.addIceCandidate(candidate)}catch{}}
    }catch(err){setNotice('Tidak dapat menerima panggilan: '+err.message);hangup()}
  }
  useEffect(()=>{
    if(!session||!supabase)return;
    const ch=supabase.channel('cryzen-calls-'+session.user.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'call_signals',filter:'recipient_id=eq.'+session.user.id},async p=>{
      const sig=p.new.signal||{};
      if(sig.type==='offer')setIncoming(p.new);
      if(sig.type==='answer'&&peerRef.current){try{await peerRef.current.setRemoteDescription({type:'answer',sdp:sig.sdp});setCallState('Panggilan tersambung');for(const c of pendingIce.current.splice(0)){try{await peerRef.current.addIceCandidate(c)}catch{}}}catch(e){setNotice('Koneksi panggilan gagal: '+e.message)}}
      if(sig.type==='reject'){hangup(false);setNotice('Panggilan ditolak.')}
      if(sig.type==='hangup'){hangup(false);setNotice('Panggilan telah diakhiri oleh anggota lain.')}
      if(sig.type==='ice'){if(peerRef.current?.remoteDescription){try{await peerRef.current.addIceCandidate(sig.candidate)}catch{}}else pendingIce.current.push(sig.candidate)}
    }).subscribe();
    return ()=>{supabase.removeChannel(ch)};
  },[session]);
  function hangup(notifyPeer=true){
    const active=activeCallRef.current;
    if(notifyPeer&&active&&session?.user?.id){
      supabase.from('call_signals').insert({conversation_id:active.conversation_id,sender_id:session.user.id,recipient_id:active.peer_id,signal:{type:'hangup'}}).then(()=>{});
    }
    if(peerRef.current)peerRef.current.close();
    if(localRef.current)localRef.current.getTracks().forEach(t=>t.stop());
    peerRef.current=null;activeCallRef.current=null;localRef.current=null;remoteRef.current=null;pendingIce.current=[];
    setPc(null);setLocalStream(null);setRemoteStream(null);setCallState('');setIncoming(null);setMuted(false);setCameraOff(false);
  }
  function toggleMute(){const next=!muted;localStream?.getAudioTracks().forEach(t=>t.enabled=!next);setMuted(next)}
  function toggleCamera(){const next=!cameraOff;localStream?.getVideoTracks().forEach(t=>t.enabled=!next);setCameraOff(next)}
  const visibleMessages=useMemo(()=>messages.filter(m=>!search||((m.content||'')+' '+(m.attachment_name||'')).toLowerCase().includes(search.toLowerCase())),[messages,search]);
  if(!session&&!showAuth)return <LandingPage onLogin={()=>{setRegister(false);setShowAuth(true)}} onRegister={()=>{setRegister(true);setShowAuth(true)}}/>;
  if(!session)return <main className="center"><form className="panel" onSubmit={authSubmit}><a onClick={()=>setShowAuth(false)}>← Kembali ke beranda</a><div className="logo">C</div><h1>CRYZEN</h1><p>CONNECT • CREATE • COMMUNITY</p>{register&&<input placeholder="Nama lengkap" value={name} onChange={e=>setName(e.target.value)} required/>}<input type="email" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} required/><input type="password" placeholder="Kata sandi" value={password} onChange={e=>setPassword(e.target.value)} required/><button>{register?'Daftar':'Masuk'}</button><a onClick={()=>setRegister(!register)}>{register?'Sudah punya akun? Masuk':'Belum punya akun? Daftar'}</a>{notice&&<small>{notice}</small>}</form></main>;
  if(!profile)return <main className="center"><section className="panel"><h1>CRYZEN</h1><p>Memuat profil…</p></section></main>;
  if(profile.status!=='approved'&&profile.role!=='admin')return <main className="center"><section className="panel"><h1>{profile.status==='rejected'?'Pendaftaran ditolak':'Menunggu persetujuan'}</h1><p>{profile.status==='rejected'?'Silakan hubungi admin CRYZEN.':'Akun kamu sedang menunggu persetujuan admin.'}</p><button onClick={()=>supabase.auth.signOut()}>Keluar</button></section></main>;
  return <main className="app"><header><div className="brand">CRYZEN<span> / COMMUNITY</span></div><div className="header-actions"><button className="ghost" onClick={enableNotifications}>{notificationPermission==="granted"?"Notifikasi aktif":"Aktifkan notifikasi"}</button><button className="ghost" onClick={()=>supabase.auth.signOut()}>Keluar</button></div></header>
    <div className="layout"><aside className="panel sidebar"><h2>Chat</h2><h3>Anggota</h3>{profile.role==='admin'&&<section className="admin-queue"><h3>Persetujuan ({pendingUsers.length})</h3>{pendingUsers.map(u=><div className="pending-user" key={u.id}><span>{u.full_name||u.email||'Pendaftar'}</span><div><button onClick={()=>reviewMember(u.id,'approved')}>Terima</button><button className="ghost" onClick={()=>reviewMember(u.id,'rejected')}>Tolak</button></div></div>)}</section>}{users.map(u=><button className="user" key={u.id} onClick={()=>openChat(u)}>{u.full_name||u.name||u.email||'Anggota'}<small className={onlineUsers.includes(u.id)?'presence-online':'presence-offline'}>{onlineUsers.includes(u.id)?'● Online':'○ Offline'}</small></button>)}<h3>Grup</h3>{groups.map(g=><button className="user" key={g.id} onClick={()=>openGroup(g)}>👥 {g.name}</button>)}<form className="new-group" onSubmit={createGroup}><input value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder="Nama grup baru"/><button disabled={!groupName.trim()}>＋ Buat grup</button></form></aside>
    <section className="panel chat"><div className="chat-heading"><div><h2>{selected?(selected.full_name||selected.name||selected.name||'Chat'):'Pesan'}</h2><small>{selected?(chatType==='group'?'Grup CRYZEN':(onlineUsers.includes(selected.id)?'Online':'Offline')):'Pilih anggota atau grup'}</small></div>{selected&&chatType==='group'&&<button className="ghost" onClick={addAllApprovedMembers}>＋ Tambah anggota</button>}</div>
      {!selected?<p className="hint">Pilih anggota atau grup untuk mulai mengobrol.</p>:<><input className="search-messages" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cari pesan…"/><div className="messages">{visibleMessages.map(m=><div className={'bubble '+(m.sender_id===session.user.id?'mine':'')} key={m.id}>{m.content&&<div>{m.content}</div>}{m.attachment_url&&(/\.(png|jpe?g|gif|webp)$/i.test(m.attachment_name||'')?<a className="image-attachment" href={m.attachment_url} target="_blank" rel="noreferrer"><img src={m.attachment_url} alt={m.attachment_name||'Foto'} /><span>{m.attachment_name}</span></a>:<a href={m.attachment_url} target="_blank" rel="noreferrer">📎 {m.attachment_name||'Buka lampiran'}</a>)}<small>{new Date(m.created_at).toLocaleString('id-ID',{hour:'2-digit',minute:'2-digit'})}</small></div>)}</div><div className="callbar">{chatType==='private'?<><button onClick={()=>startCall(false)}>☎ Suara</button><button onClick={()=>startCall(true)}>▣ Video</button></>:<><button onClick={()=>startGroupCall(false)}>☎ Panggilan grup suara</button><button onClick={()=>startGroupCall(true)}>▣ Panggilan grup video</button></>}{callState&&<span>{callState}</span>}</div>{uploadProgress&&<div className="upload-progress"><span>{uploadProgress.name}</span><progress value={uploadProgress.percent} max="100"/><strong>{uploadProgress.percent}%</strong></div>}<form className="send" onSubmit={sendMessage}><label className="attach-button" title="Kirim hingga 100 foto/video">▧ Media<input type="file" accept="image/*,video/*" multiple onChange={e=>uploadAttachment(e,'media')} hidden/></label><label className="attach-button document-button" title="Kirim dokumen hingga 2 GB per file">＋ Dokumen<input type="file" multiple onChange={e=>uploadAttachment(e,'document')} hidden/></label><input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Tulis pesan…"/><button>Kirim</button></form></>}</section></div>
    {groupCall&&<div className="group-call-overlay"><div className="group-call-top"><strong>Panggilan grup CRYZEN</strong><button onClick={()=>setGroupCall(null)}>Akhiri panggilan</button></div><LiveKitRoom token={groupCall.token} serverUrl={groupCall.url} connect={true} video={groupCall.video} audio={true} onDisconnected={()=>setGroupCall(null)}><VideoConference /></LiveKitRoom></div>}
    {incoming&&<div className="modal"><section className="panel"><h3>Panggilan {incoming.signal.media==='video'?'video':'suara'} masuk</h3><p>Anggota sedang menghubungi kamu.</p><button onClick={answerCall}>Terima</button><button className="ghost" onClick={()=>{supabase.from('call_signals').insert({conversation_id:incoming.conversation_id,sender_id:session.user.id,recipient_id:incoming.sender_id,signal:{type:'reject'}});setIncoming(null)}}>Tolak</button></section></div>}
    {callState&&<div className="videos"><video autoPlay playsInline muted ref={el=>{if(el&&localStream)el.srcObject=localStream}}/><video autoPlay playsInline ref={el=>{if(el&&remoteStream)el.srcObject=remoteStream}}/><div className="call-controls"><button className="ghost" onClick={toggleMute}>{muted?'Aktifkan mic':'Mute mic'}</button>{localStream?.getVideoTracks().length>0&&<button className="ghost" onClick={toggleCamera}>{cameraOff?'Aktifkan kamera':'Matikan kamera'}</button>}<button onClick={hangup}>Akhiri panggilan</button></div></div>}
    {notice&&<button className="toast" onClick={()=>setNotice('')}>{notice} ×</button>}</main>;
}

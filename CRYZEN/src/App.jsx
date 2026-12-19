import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import LandingPage from './LandingPage';

export default function App() {
  const [session, setSession] = useState(null);
  const [email,setEmail]=useState(''); const [password,setPassword]=useState('');
  const [showAuth,setShowAuth]=useState(false);
  const [name,setName]=useState(''); const [register,setRegister]=useState(false);
  const [profile,setProfile]=useState(null); const [users,setUsers]=useState([]); const [pendingUsers,setPendingUsers]=useState([]);
  const [selected,setSelected]=useState(null); const [messages,setMessages]=useState([]);
  const [draft,setDraft]=useState(''); const [notice,setNotice]=useState('');
  const [incoming,setIncoming]=useState(null); const [callState,setCallState]=useState('');
  const [pc,setPc]=useState(null); const [localStream,setLocalStream]=useState(null);
  const [remoteStream,setRemoteStream]=useState(null);

  useEffect(()=> {
    if (!supabase) return;
    supabase.auth.getSession().then(({data})=>setSession(data.session));
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s));
    return ()=>subscription.unsubscribe();
  },[]);
  useEffect(()=>{ if(session) loadProfile(); else {setProfile(null);setUsers([])} },[session]);
  async function loadProfile(){
    const {data}=await supabase.from('profiles').select('*').eq('id',session.user.id).maybeSingle();
    setProfile(data);
    if(data?.role==='admin') {
      const {data:pending}=await supabase.from('profiles').select('*').eq('status','pending').order('created_at');
      const {data:rows}=await supabase.from('profiles').select('*').neq('id',session.user.id).eq('status','approved');
      setPendingUsers(pending||[]); setUsers(rows||[]);
    } else if(data?.status==='approved') {
      const {data:rows}=await supabase.from('profiles').select('*').neq('id',session.user.id).eq('status','approved');
      setUsers(rows||[]); setPendingUsers([]);
    }
  }
  async function reviewMember(id,status){
    const {error}=await supabase.from('profiles').update({status}).eq('id',id);
    if(error){setNotice(error.message);return;}
    await loadProfile(); setNotice(status==='approved'?'Anggota diterima.':'Pendaftaran ditolak.');
  }
  async function authSubmit(e){
    e.preventDefault(); setNotice('');
    if(!supabase){setNotice('Login belum aktif: konfigurasi Supabase belum dipasang.');return;}
    if(register){
      const {error}=await supabase.auth.signUp({email,password,options:{data:{full_name:name, name}}});
      setNotice(error?error.message:'Pendaftaran terkirim. Tunggu persetujuan admin.');
    } else {
      const {error}=await supabase.auth.signInWithPassword({email,password});
      if(error)setNotice(error.message);
    }
  }
  async function openChat(user){
    setSelected(user);
    const {data:mine}=await supabase.from('conversations').select('*').or(
      `and(user1.eq.${session.user.id},user2.eq.${user.id}),and(user1.eq.${user.id},user2.eq.${session.user.id})`
    ).maybeSingle();
    let conv=mine;
    if(!conv){
      const {data,error}=await supabase.from('conversations').insert({user1:session.user.id,user2:user.id}).select().single();
      if(error){setNotice(error.message);return;} conv=data;
    }
    const {data}=await supabase.from('messages').select('*').eq('conversation_id',conv.id).order('created_at');
    setMessages(data||[]);
    supabase.channel('chat-'+conv.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:`conversation_id=eq.${conv.id}`},payload=>setMessages(m=>[...m,payload.new])).subscribe();
    setSelected({...user,conversation_id:conv.id});
  }
  async function sendMessage(e){
    e.preventDefault(); if(!draft.trim()||!selected?.conversation_id)return;
    const {error}=await supabase.from('messages').insert({conversation_id:selected.conversation_id,sender_id:session.user.id,content:draft.trim()});
    if(error)setNotice(error.message); else setDraft('');
  }
  async function startCall(video=true){
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video});
      const peer=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
      stream.getTracks().forEach(t=>peer.addTrack(t,stream));
      peer.ontrack=e=>setRemoteStream(e.streams[0]);
      peer.onicecandidate=async e=>{
        if(e.candidate && selected?.conversation_id) await supabase.from('call_signals').insert({
          conversation_id:selected.conversation_id, sender_id:session.user.id,
          recipient_id:selected.id, signal:{type:'ice',candidate:e.candidate}
        });
      };
      setPc(peer);setLocalStream(stream);
      const offer=await peer.createOffer(); await peer.setLocalDescription(offer);
      await supabase.from('call_signals').insert({conversation_id:selected.conversation_id,sender_id:session.user.id,recipient_id:selected.id,signal:{type:'offer',sdp:offer}});
      setCallState(video?'Memanggil video…':'Memanggil suara…');
    } catch(err){setNotice('Panggilan gagal: '+err.message)}
  }
  async function answerCall(){
    if(!incoming)return;
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:true});
      const peer=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
      stream.getTracks().forEach(t=>peer.addTrack(t,stream)); peer.ontrack=e=>setRemoteStream(e.streams[0]);
      const {data}=await supabase.from('call_signals').select('*').eq('id',incoming.id).single();
      await peer.setRemoteDescription(data.signal);
      const answer=await peer.createAnswer(); await peer.setLocalDescription(answer);
      await supabase.from('call_signals').insert({conversation_id:incoming.conversation_id,sender_id:session.user.id,recipient_id:incoming.sender_id,signal:{type:'answer',sdp:answer}});
      setPc(peer);setLocalStream(stream);setIncoming(null);setCallState('Panggilan tersambung');
    }catch(err){setNotice('Tidak dapat menerima panggilan: '+err.message)}
  }
  useEffect(()=>{
    if(!session)return;
    const channel=supabase.channel('cryzen-calls-'+session.user.id)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'call_signals',filter:`recipient_id=eq.${session.user.id}`},async p=>{
        if(p.new.signal?.type==='offer')setIncoming(p.new);
        if(p.new.signal?.type==='answer' && pc) await pc.setRemoteDescription(p.new.signal);
        if(p.new.signal?.type==='ice' && pc) try{await pc.addIceCandidate(p.new.signal.candidate)}catch{}
      }).subscribe();
    return ()=>supabase.removeChannel(channel);
  },[session,pc]);
  function hangup(){pc?.close();localStream?.getTracks().forEach(t=>t.stop());setPc(null);setLocalStream(null);setRemoteStream(null);setCallState('');setIncoming(null)}
  if(!session && !showAuth) return <LandingPage onLogin={()=>{setRegister(false);setShowAuth(true)}} onRegister={()=>{setRegister(true);setShowAuth(true)}} />;
  if(!session)return <main className="center"><form className="panel" onSubmit={authSubmit}><a onClick={()=>setShowAuth(false)}>← Kembali ke beranda</a><div className="logo">C</div><h1>CRYZEN</h1><p>CONNECT • CREATE • COMMUNITY</p>{register&&<input placeholder="Nama" value={name} onChange={e=>setName(e.target.value)} required/>}<input type="email" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} required/><input type="password" placeholder="Kata sandi" value={password} onChange={e=>setPassword(e.target.value)} required/><button>{register?'Daftar':'Masuk'}</button><a onClick={()=>setRegister(!register)}>{register?'Sudah punya akun? Masuk':'Belum punya akun? Daftar'}</a>{notice&&<small>{notice}</small>}</form></main>;
  if(!profile)return <main className="center"><section className="panel"><h1>CRYZEN</h1><p>Memuat profil…</p></section></main>;
  if(!(profile.is_approved||profile.status==='approved') && profile.role!=='admin')return <main className="center"><section className="panel"><h1>Menunggu persetujuan</h1><p>Akun kamu sedang menunggu persetujuan admin.</p><button onClick={()=>supabase.auth.signOut()}>Keluar</button></section></main>;
  return <main className="app"><header><div className="brand">CRYZEN<span> / COMMUNITY</span></div><button className="ghost" onClick={()=>supabase.auth.signOut()}>Keluar</button></header>
    <div className="layout"><aside className="panel"><h2>Anggota</h2>{profile.role==='admin'&&<section className="admin-queue"><h3>Persetujuan anggota ({pendingUsers.length})</h3>{pendingUsers.length===0?<p className="hint">Tidak ada pendaftar baru.</p>:pendingUsers.map(u=><div className="pending-user" key={u.id}><span>{u.full_name||u.email||'Pendaftar'}</span><div><button onClick={()=>reviewMember(u.id,'approved')}>Terima</button><button className="ghost" onClick={()=>reviewMember(u.id,'rejected')}>Tolak</button></div></div>)}</section>}{users.map(u=><button className="user" key={u.id} onClick={()=>openChat(u)}>{u.full_name||u.name||u.email||'Anggota'}</button>)}</aside>
    <section className="panel chat"><h2>{selected?(selected.full_name||selected.name||'Chat anggota'):'Pesan pribadi'}</h2>{!selected?<p className="hint">Pilih anggota untuk mulai chat.</p>:<><div className="messages">{messages.map(m=><div className={'bubble '+(m.sender_id===session.user.id?'mine':'')} key={m.id}>{m.content}</div>)}</div><div className="callbar"><button onClick={()=>startCall(false)}>☎ Suara</button><button onClick={()=>startCall(true)}>▣ Video</button>{callState&&<span>{callState}</span>}</div><form className="send" onSubmit={sendMessage}><input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Tulis pesan…"/><button>Kirim</button></form></>}</section></div>
    {incoming&&<div className="modal"><section className="panel"><h3>Panggilan masuk</h3><p>Anggota menghubungi kamu.</p><button onClick={answerCall}>Terima</button><button className="ghost" onClick={()=>setIncoming(null)}>Tolak</button></section></div>}
    {callState&&<div className="videos"><video autoPlay playsInline muted ref={el=>{if(el&&localStream)el.srcObject=localStream}}/><video autoPlay playsInline ref={el=>{if(el&&remoteStream)el.srcObject=remoteStream}}/><button onClick={hangup}>Akhiri panggilan</button></div>}
    {notice&&<div className="toast">{notice}</div>}</main>;
}
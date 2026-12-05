import React,{useEffect,useState,useRef} from 'react';
const request=async(url,options)=>{const response=await fetch(url,{...options,headers:{'Content-Type':'application/json',...options?.headers}});const data=await response.json();if(!response.ok)throw Error(data.error||'Ошибка сервера');return data};
export default function StudyGroups({role,onChange,groupsFromParent}){
 const [groups,setGroups]=useState([]),[name,setName]=useState(''),[invite,setInvite]=useState(''),[error,setError]=useState(''),[info,setInfo]=useState(''),[busy,setBusy]=useState(false),[members,setMembers]=useState({});
 const [copied,setCopied]=useState(null),copyTimer=useRef(null);
 useEffect(()=>()=>clearTimeout(copyTimer.current),[]);
 const copyCode=async g=>{
  clearTimeout(copyTimer.current);setCopied(null);setError('');setInfo('');
  try{
   if(navigator.clipboard?.writeText&&window.isSecureContext){await navigator.clipboard.writeText(g.invite_code)}
   else {const input=document.createElement('textarea');input.value=g.invite_code;input.style.position='fixed';input.style.opacity='0';document.body.appendChild(input);try{input.select();if(!document.execCommand('copy'))throw Error('copy')}finally{input.remove()}}
   setCopied(g.id);setInfo('Код приглашения скопирован');copyTimer.current=setTimeout(()=>{setCopied(null);setInfo('')},2000);
  }catch{setError('Не удалось скопировать код. Выделите его и скопируйте вручную.')}
 };
 const refresh=async()=>{try{setGroups((await request('/api/groups')).groups);setError('')}catch(e){setError(e.message)}};
 useEffect(()=>{refresh()},[]);
 useEffect(()=>{if(groupsFromParent) setGroups(groupsFromParent)},[groupsFromParent]);
 const submit=async(e)=>{e.preventDefault();setBusy(true);setError('');setInfo('');try{const data=await request(role==='teacher'?'/api/groups':'/api/groups/join',{method:'POST',body:JSON.stringify(role==='teacher'?{name}:{code:invite})});setInfo(role==='teacher'?`Группа «${data.group.name}» создана`:`Вы записаны в группу «${data.group.name}»`);setName('');setInvite('');await refresh();onChange?.()}catch(e){setError(e.message)}finally{setBusy(false)}};
 const showMembers=async(id)=>{try{const data=await request(`/api/groups/${id}/members`);setMembers(m=>({...m,[id]:data.members}));setError('')}catch(e){setError(e.message)}};
 return <section className="orfira-groups"><h2>{role==='teacher'?'Учебные группы':'Мои учебные группы'}</h2><p>{role==='teacher'?'Создайте группу и передайте студентам код приглашения.':'Введите код, полученный от преподавателя, чтобы вступить в группу.'}</p><form onSubmit={submit} className="orfira-groups-form"><input aria-label={role==='teacher'?'Название группы':'Код приглашения'} required minLength={role==='teacher'?2:12} maxLength={role==='teacher'?100:12} value={role==='teacher'?name:invite} onChange={e=>role==='teacher'?setName(e.target.value):setInvite(e.target.value)} placeholder={role==='teacher'?'Например, ЮД-421':'12-значный код приглашения'}/><button disabled={busy} type="submit">{busy?'Подождите…':role==='teacher'?'Создать группу':'Вступить в группу'}</button></form>{error&&<p role="alert" className="orfira-groups-error">{error}</p>}{info&&<p role="status">{info}</p>}<div className="orfira-groups-list">{groups.length===0?<p>Пока нет групп.</p>:groups.map(g=><article key={g.id} className="orfira-groups-card"><strong>{g.name}</strong>{role==='teacher'?<><p className="orfira-invite-row"><span>Код приглашения: <code>{g.invite_code}</code></span><button type="button" onClick={()=>copyCode(g)} className={copied===g.id?"orfira-copy-done orfira-copy-button":"orfira-copy-button"}>{copied===g.id?<><img src="/design/icons/Check--Streamline-Sharp%201.svg" alt=""/> Скопировано</>:"Копировать"}</button></p><p>Студентов: {g.member_count}</p><button type="button" onClick={()=>showMembers(g.id)}>Посмотреть участников</button>{members[g.id]&&<ul>{members[g.id].length?members[g.id].map(m=><li key={m.id}>{m.email}</li>):<li>Пока никто не вступил</li>}</ul>}</>:<p>Преподаватель: {g.teacher_email}</p>}</article>)}</div></section>;
}

import React,{useState} from 'react';
import {Eye,EyeOff,ArrowLeft} from 'lucide-react';

export default function AuthPage({onBack,onEnter}){
 const[role,setRole]=useState('teacher');const[show,setShow]=useState(false);
 const[email,setEmail]=useState('');const[password,setPassword]=useState('');
 const[repeat,setRepeat]=useState('');
 const[message,setMessage]=useState('');const[register,setRegister]=useState(false);const[busy,setBusy]=useState(false);
 async function submit(e){e.preventDefault();setMessage('');if(register&&password!==repeat){setMessage('Пароли не совпадают');return}setBusy(true);try{const r=await fetch('/api/auth/'+(register?'register':'login'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,role,...(register?{repeatPassword:repeat}:{})})});const d=await r.json();if(!r.ok)throw Error(d.error||'Ошибка входа');onEnter(d.user)}catch(e){setMessage(e.message==='Failed to fetch'?'Сервер недоступен.':e.message)}finally{setBusy(false)}}
 return <main className="authScreen">
  <button className="authBack" onClick={onBack}><ArrowLeft size={17}/> На главную</button>
  <div className="authCenter">
   <div className="authLogo"><img src="/design/logo.png" alt="Orfira"/></div>
   <form className="authForm" onSubmit={submit}>
    <div className="roleSwitch" role="group" aria-label="Тип пользователя">
     <button type="button" className={role==='teacher'?'chosen':''} onClick={()=>{setRole('teacher');setRegister(false);setRepeat('');setMessage('')}}>Преподаватель</button>
     <button type="button" className={role==='student'?'chosen':''} onClick={()=>{setRole('student');setRegister(false);setRepeat('');setMessage('')}}>Ученик</button>
    </div>
    <label className="authInput"><span className="srOnly">Email</span><input type="email" name="username" autoComplete="username" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} required/></label>
    <label className="authInput passwordInput"><span className="srOnly">Пароль</span><input type={show?'text':'password'} name="password" placeholder="Пароль" minLength={8} maxLength={128} autoComplete={register?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} required/><button type="button" aria-label={show?'Скрыть пароль':'Показать пароль'} onClick={()=>setShow(!show)}>{show?<EyeOff size={23}/>:<Eye size={23}/>}</button></label>
    {register&&<label className="authInput passwordInput"><span className="srOnly">Повторите пароль</span><input name="repeatPassword" type={show?'text':'password'} placeholder="Повторите пароль" minLength={8} maxLength={128} autoComplete="new-password" value={repeat} onChange={e=>setRepeat(e.target.value)} required/></label>}
    <button className="authSubmit" type="submit" disabled={busy}>{busy?'Подождите…':register?'Зарегистрироваться':'Войти'}</button>
    <p className="authFoot">{role==='teacher'?'Аккаунт преподавателя создаётся командой проекта.':register?'Уже есть аккаунт?':'Нет аккаунта? '} {role==='student'&&<button type="button" onClick={()=>{setRegister(!register);setRepeat('');setMessage('')}}>{register?'Войти':'Зарегистрироваться'}</button>}</p>
    {message&&<p className="authMessage" role="status">{message}</p>}

   </form>
  </div>
 </main>
}

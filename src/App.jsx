import React,{useState,useEffect} from 'react';
import LandingPage from './pages/LandingPage';
import AuthPage from './pages/AuthPage';
import PasswordForm from './components/common/PasswordForm';
import TeacherDashboard from './pages/TeacherDashboard';
import StudentDashboard from './pages/StudentDashboard';

const readPage=()=>['login','teacher','student'].includes(window.location.hash.slice(1))?window.location.hash.slice(1):'landing';

export default function App(){
 const [page,setPage]=useState(readPage),[user,setUser]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[sessionError,setSessionError]=useState('');
 useEffect(()=>{const onHash=()=>setPage(readPage());window.addEventListener('hashchange',onHash);return ()=>window.removeEventListener('hashchange',onHash)},[]);
 const restoreSession=async()=>{setLoading(true);setSessionError('');try{const r=await fetch('/api/auth/me',{cache:'no-store'});if(r.ok)setUser((await r.json()).user);else if(r.status===401)setUser(null);else throw Error('session')}catch{setSessionError('Не удалось проверить сеанс. Проверьте подключение к серверу.')}finally{setLoading(false)}};
 useEffect(()=>{restoreSession()},[]);
 const navigate=next=>{setPage(next);window.location.hash=next==='landing'?'top':next;window.scrollTo({top:0,behavior:'instant'})};
 // Сессия закончилась (прошли сутки или сервер перезапущен с чистой БД) — возвращаем на страницу входа.
 useEffect(()=>{const expired=()=>{setUser(null);navigate('login')};window.addEventListener('orfira-unauthorized',expired);return ()=>window.removeEventListener('orfira-unauthorized',expired)},[]);
 const enter=u=>{setUser(u);setPage(u.role);window.history.replaceState(null,'','#'+u.role);window.scrollTo(0,0)};
 const logout=async()=>{try{const r=await fetch('/api/auth/logout',{method:'POST'});if(!r.ok)throw Error();setUser(null);setError('');navigate('landing')}catch{setError('Не удалось выйти. Повторите попытку.')}};
 useEffect(()=>{if(!loading&&!sessionError&&['teacher','student'].includes(page)&&page!==user?.role)navigate(user?.role||'login')},[page,user,loading,sessionError]);
 useEffect(()=>{if(!loading&&user&&page==='login'){setPage(user.role);window.history.replaceState(null,'','#'+user.role)}},[loading,user,page]);
 if(page!=='landing'&&sessionError)return <main className="authScreen"><div className="authCenter"><div className="authForm orfira-password-panel"><h2>Не удалось подключиться</h2><p role="alert">{sessionError}</p><button className="authSubmit" onClick={restoreSession}>Повторить</button><button type="button" className="orfira-profile-secondary" onClick={()=>navigate('landing')}>На главную</button></div></div></main>;
 if(page==='landing')return <LandingPage signedIn={!!user} onNavigate={next=>navigate(user&&next==='login'?user.role:next)}/>;
 if(loading)return null;
 if(user?.mustChangePassword)return <main className="authScreen"><div className="authCenter"><div className="authLogo"><img src="/design/logo.png" alt="Orfira"/></div><div className="authForm orfira-password-panel"><h2>Установите новый пароль</h2><PasswordForm required onSave={enter} onCancel={logout}/></div></div></main>;
 if(user&&page==='login')return null;
 if(page==='login'||page!==user?.role)return <AuthPage onBack={()=>navigate('landing')} onEnter={enter}/>;
 return <>{error&&<p role="alert">{error}</p>}{page==='student'?<StudentDashboard user={user} onProfileChange={setUser} onBack={()=>navigate('landing')} onLogout={logout}/>:<TeacherDashboard user={user} onProfileChange={setUser} onBack={()=>navigate('landing')} onLogout={logout}/>}</>;
}

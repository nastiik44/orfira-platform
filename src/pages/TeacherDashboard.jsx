import {filterStudents} from '../lib/student-filter.mjs';
import ChapterPlayer from '../components/common/ChapterPlayer';
import ProfileDialog,{profileName,ProfileAvatar} from '../components/common/ProfileDialog';
import StudyGroups from '../components/StudyGroups';
import '../styles/groups.css';
import Lesson3D from '../components/three/Lesson3D';
import '../styles/teacher.css';
import '../styles/app-extra.css';
import {api,uploadFile,readDuration,uid,nameOf,dateRu,fmtDate,todayISO} from '../lib/api';
import React,{useState,useEffect,useCallback,useRef} from 'react';
import {Plus,Search,ChevronRight,Upload,Trash2,Bell,LogOut,Check,Play,ArrowLeft,ClipboardList,Menu,X} from 'lucide-react';

const designIcon=name=>'/design/icons/'+encodeURIComponent(name);
const newStage=()=>({id:uid(),name:'',time:'00:00',endTime:'00:00'});
const newQuestion=()=>({type:'Тест',title:'',description:'',options:['','']});

function LessonVideoPreview({url,videoName,onTime,stages,videoRef}){
 return url
  ?<ChapterPlayer url={url} stages={stages} videoRef={videoRef} editor onTimeUpdate={e=>onTime?.(e.currentTarget.currentTime)}/>
  :<div className="orfira-editor-empty"><Play size={36}/><strong>{videoName?'Видео не найдено':'Видео пока не загружено'}</strong><span>Добавьте запись урока в формате MP4 или WebM</span></div>;
}
function Btn({children,onClick,secondary=false,disabled=false}){
 return <button disabled={disabled} className={'tBtn '+(secondary?'secondary':'')} onClick={onClick}>{children}</button>;
}
// Убирает пустые варианты ответа и пересчитывает номер правильного ответа.
function cleanQuestions(questions){
 return questions.map(q=>{
  if(q.type!=='Тест')return q;
  const kept=[];let correct=null;
  (q.options||[]).forEach((o,i)=>{if(String(o).trim()){if(i===q.correctIndex)correct=kept.length;kept.push(o)}});
  return {...q,options:kept,correctIndex:correct};
 });
}

export default function TeacherDashboard({user,onBack,onLogout,onProfileChange}){
 const [data,setData]=useState({disciplines:[],lessons:[],tasks:[],groups:[],students:[],submissions:[]});
 const [loaded,setLoaded]=useState(false);
 const [page,setPage]=useState('home'),[notice,setNotice]=useState('');
 const [sidebarCollapsed,setSidebarCollapsed]=useState(false),[mobileMenu,setMobileMenu]=useState(false),[profileOpen,setProfileOpen]=useState(false);
 const [selectedDiscipline,setSelectedDiscipline]=useState(''),[newDiscipline,setNewDiscipline]=useState('');
 const [editor,setEditor]=useState(null),[taskEditor,setTaskEditor]=useState(null);
 const videoRef=useRef(null);
 const [editorTab,setEditorTab]=useState('stages'),[activeStage,setActiveStage]=useState(0),[videoTime,setVideoTime]=useState(0);
 const [filter,setFilter]=useState('Все'),[query,setQuery]=useState(''),[studentGroup,setStudentGroup]=useState('Все группы');
 const [selectedStudent,setSelectedStudent]=useState(null),[uploaded,setUploaded]=useState([]);
 const [reviewFilter,setReviewFilter]=useState('Все'),[openWork,setOpenWork]=useState(null),[comment,setComment]=useState(''),[busy,setBusy]=useState(false);

 const notify=text=>{setNotice(text);setTimeout(()=>setNotice(''),3800)};
 const reload=useCallback(async()=>{
  try{
   const [d,l,t,g,s,w]=await Promise.all([api('/api/disciplines'),api('/api/lessons'),api('/api/tasks'),api('/api/groups'),api('/api/students'),api('/api/submissions')]);
   setData({disciplines:d.disciplines,lessons:l.lessons,tasks:t.tasks,groups:g.groups,students:s.students,submissions:w.submissions});
  }catch(e){notify(e.message)}finally{setLoaded(true)}
 },[]);
 useEffect(()=>{reload()},[reload]);
 useEffect(()=>{if(page!=='students')return;reload();const refresh=()=>{if(document.visibilityState==='visible')reload()};window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);const timer=setInterval(refresh,10000);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}},[page,reload]);

 const {lessons,tasks,groups,students,submissions}=data;
 const disciplines=data.disciplines.map(d=>d.title);
 const visibleStudents=filterStudents(students,studentGroup,query);
 const pending=submissions.filter(w=>w.status==='На проверке');
 const go=p=>{setMobileMenu(false);setPage(p);setEditor(null);setTaskEditor(null);setQuery('');setFilter('Все');setOpenWork(null);setSelectedStudent(null)};
 const timeOf=v=>String(v||'00:00').split(':').reduce((a,b)=>a*60+Number(b||0),0);
 const selectStage=i=>{setActiveStage(i);videoRef.current?.pause();const t=timeOf(editor?.stages[i]?.time);if(Number.isFinite(t)){setVideoTime(t);if(videoRef.current&&Number.isFinite(videoRef.current.duration))videoRef.current.currentTime=Math.min(t,videoRef.current.duration)}};
 const followVideo=t=>{setVideoTime(t);const matches=(editor?.stages||[]).map((s,i)=>({i,t:timeOf(s.time)})).filter(s=>Number.isFinite(s.t)&&s.t<=t).sort((a,b)=>b.t-a.t);if(matches.length)setActiveStage(matches[0].i)};
 const update=(k,v)=>setEditor(e=>({...e,[k]:v}));
 const updateTask=(k,v)=>setTaskEditor(e=>({...e,[k]:v}));
 const allGroupIds=groups.map(g=>g.id);

 /* ----- дисциплины ----- */
 const createDiscipline=async e=>{
  e.preventDefault();
  if(!newDiscipline.trim())return;
  try{await api('/api/disciplines',{method:'POST',body:{title:newDiscipline}});setNewDiscipline('');await reload();notify('Дисциплина создана')}
  catch(err){notify(err.message)}
 };

 /* ----- уроки ----- */
 const emptyLesson=discipline=>({id:null,title:'',discipline:discipline||disciplines[0]||'',duration:'—',status:'Черновик',stages:[{...newStage(),id:'intro',name:'Введение'}],spots:[],groups:allGroupIds,videoUrl:'',videoName:'',modelUrl:'',modelName:'',description:''});
 const edit=item=>{setEditor(structuredClone(item));setPage('lessonEditor');setEditorTab('stages');setActiveStage(0);setVideoTime(0)};
 const startLesson=discipline=>{
  if(!data.disciplines.length){notify('Сначала создайте дисциплину');go('lessons');return}
  edit(emptyLesson(discipline));
 };
 const saveLesson=async(publish=false)=>{
  if(!editor.title.trim())return notify('Введите название урока');
  const discipline=data.disciplines.find(d=>d.title===editor.discipline);
  if(!discipline)return notify('Выберите дисциплину');
  if(publish&&!editor.groups?.length)return notify('Выберите хотя бы одну группу в «Открыть для», иначе студенты не увидят урок');
  setBusy(true);
  try{
   const body={...editor,disciplineId:discipline.id,status:publish?'Опубликован':(editor.status||'Черновик'),stages:editor.stages.map((x,i)=>({...x,id:x.id||'stage-'+i}))};
   if(editor.id)await api('/api/lessons/'+editor.id,{method:'PUT',body});else await api('/api/lessons',{method:'POST',body});
   await reload();
   notify(publish?'Урок опубликован — студенты ваших групп его видят':'Изменения сохранены');
   go('lessons');
  }catch(e){notify(e.message)}finally{setBusy(false)}
 };
 const attachMedia=async(kind,file)=>{
  if(!file)return;
  notify('Загрузка файла…');
  try{
   const up=await uploadFile(file);
   const patch={[kind+'Url']:up.url,[kind+'Name']:file.name};
   if(kind==='video'){const d=await readDuration(file);if(d)patch.duration=d}
   setEditor(e=>({...e,...patch}));
   notify('Файл загружен');
  }catch(e){notify(e.message)}
 };
 const attachStageModel=async file=>{
  if(!file)return;
  notify('Загрузка модели…');
  try{
   const up=await uploadFile(file);
   setEditor(e=>({...e,stages:e.stages.map((x,i)=>i===activeStage?{...x,modelUrl:up.url,modelName:file.name}:x)}));
   notify('Модель этапа загружена');
  }catch(e){notify(e.message)}
 };

 /* ----- задания ----- */
 const emptyTask=extra=>({id:null,title:'',discipline:disciplines[0]||'',status:'Черновик',groups:allGroupIds,lesson:'',deadline:'',questions:[newQuestion()],...extra});
 const editTask=item=>{setTaskEditor({...structuredClone(item),savedDeadline:item.deadline||''});setPage('taskEditor')};
 const startTask=extra=>{
  if(!data.disciplines.length){notify('Сначала создайте дисциплину');go('lessons');return}
  editTask(emptyTask(extra));
 };
 const saveTask=async(publish=false)=>{
  if(!taskEditor.title.trim())return notify('Введите название задания');
  const discipline=data.disciplines.find(d=>d.title===taskEditor.discipline);
  if(!discipline)return notify('Выберите дисциплину');
  if(publish&&!taskEditor.groups?.length)return notify('Выберите хотя бы одну группу в «Открыть для»');
  if(publish&&!taskEditor.deadline)return notify('Укажите срок сдачи, чтобы выдать задание');
  if(taskEditor.deadline&&taskEditor.deadline<todayISO()&&taskEditor.deadline!==taskEditor.savedDeadline)return notify('Срок сдачи не может быть в прошлом');
  setBusy(true);
  try{
   const body={...taskEditor,disciplineId:discipline.id,status:publish?'Активно':(taskEditor.status||'Черновик'),questions:cleanQuestions(taskEditor.questions)};
   if(taskEditor.id)await api('/api/tasks/'+taskEditor.id,{method:'PUT',body});else await api('/api/tasks',{method:'POST',body});
   await reload();
   notify(publish?'Задание выдано выбранным группам':'Задание сохранено');
   go('tasks');
  }catch(e){notify(e.message)}finally{setBusy(false)}
 };

 // Удаление из списка: сервер архивирует запись и сохраняет историю.
 const removeContent=async(kind,item)=>{
  if(busy||!item?.id)return;
  const isLesson=kind==='lessons';
  const label=isLesson?'урок':'задание';
  const detail=isLesson?'Связанные задания также будут скрыты. ':'';
  if(!window.confirm(`Удалить ${label} «${item.title}»? ${detail}Ранее отправленные работы и прогресс сохранятся в базе данных.`))return;
  setBusy(true);
  try{
   await api(`/api/${kind}/${item.id}`,{method:'DELETE'});
   setData(prev=>({...prev,[kind]:prev[kind].filter(x=>String(x.id)!==String(item.id)),...(isLesson?{tasks:prev.tasks.filter(x=>String(x.lesson)!==String(item.id))}:{})}));
   if(page==='lessonEditor'||page==='taskEditor')go(isLesson?'lessons':'tasks');
   await reload();
   notify(isLesson?'Урок удалён из списка':'Задание удалено из списка');
  }catch(e){notify(e.message)}finally{setBusy(false)}
 };

 /* ----- проверка работ ----- */
 const work=submissions.find(w=>w.id===openWork)||null;
 const openReview=w=>{setOpenWork(w.id);setComment(w.comment||'')};
 const sendReview=async status=>{
  setBusy(true);
  try{
   await api(`/api/submissions/${work.id}/review`,{method:'PUT',body:{status,comment}});
   await reload();
   notify(status==='reviewed'?'Работа проверена, студент увидит результат в своём кабинете':'Работа возвращена на доработку');
   setOpenWork(null);
  }catch(e){notify(e.message)}finally{setBusy(false)}
 };
 const autoCheckWork=async()=>{
  if(!work||busy)return;
  setBusy(true);
  try{
   const r=await api(`/api/submissions/${work.id}/auto-check`,{method:'POST',body:{}});
   await reload();
   notify(`Проверено: ${r.quizResult.correct} из ${r.quizResult.total} правильных ответов`);
  }catch(e){notify(e.message)}finally{setBusy(false)}
 };
 const answerText=(q,value,showVerdict)=>{
  if(value===undefined||value===null||value==='')return <p>— нет ответа —</p>;
  if(q?.type==='Тест'&&Number.isInteger(value)){
   const chosen=q.options?.[value]??'(вариант не найден)';
   const verdict=showVerdict&&Number.isInteger(q.correctIndex)?(value===q.correctIndex?<span className="ok"> ✓ верно</span>:<span className="bad"> ✗ неверно (правильно: {q.options[q.correctIndex]})</span>):null;
   return <p>{chosen}{verdict}</p>;
  }
  return <p>{String(value)}</p>;
 };
 const statusClass=s=>s==='На проверке'?'waiting':s==='Проверено'?'done':'revision';

 const nav=[['home','Главная','Home.svg'],['lessons','Мои дисциплины','Dashboard-Circle--Streamline-Sharp 1.svg'],['tasks','Задания','Empty-Clipboard--Streamline-Sharp 1.svg'],['students','Ученики','User-Add-Plus--Streamline-Sharp 1.svg'],['files','Файлы','New-File--Streamline-Sharp 1.svg'],['reviews','Проверка работ','Check--Streamline-Sharp 1.svg'],['notifications','Уведомления','Bell-Notification--Streamline-Sharp 1.svg']];
 const titles={home:'Главная',lessons:'Мои дисциплины',discipline:'Дисциплина',tasks:'Задания',students:'Ученики',lessonEditor:'Создание урока',taskEditor:'Создание задания',files:'Файлы',reviews:'Проверка работ',notifications:'Уведомления'};
 const visibleTasks=tasks.filter(x=>(filter==='Все'||x.status===filter)&&x.title.toLowerCase().includes(query.toLowerCase()));
 const GroupChips=({value,onChange})=>groups.length
  ?<div className="orfira-group-chips">{groups.map(g=><button key={g.id} className={value?.includes(g.id)?'selected':''} onClick={()=>onChange(value?.includes(g.id)?value.filter(x=>x!==g.id):[...(value||[]),g.id])}>{g.name}</button>)}</div>
  :<p className="orfira-media-hint">Сначала создайте учебную группу на странице «Ученики».</p>;

 return <div className={'dashShell orfira-v101 '+(sidebarCollapsed?'orfira-sidebar-compact':'')}>
  <div className="orfira-mobile-bar"><button type="button" className="orfira-mobile-toggle" aria-label={mobileMenu?'Закрыть меню':'Открыть меню'} aria-expanded={mobileMenu} onClick={()=>setMobileMenu(v=>!v)}>{mobileMenu?<X/>:<Menu/>}</button><img src="/design/icons/Logo.svg" alt="Orfira"/></div>
  {mobileMenu&&<button className="orfira-mobile-backdrop" aria-label="Закрыть меню" onClick={()=>setMobileMenu(false)}/>}
  <aside className={'tSide '+(mobileMenu?'orfira-mobile-open':'')}>
   <div className="orfira-side-brand"><button type="button" className="tBrand orfira-logo-toggle" title={sidebarCollapsed?'Развернуть меню':'Свернуть меню'} aria-label={sidebarCollapsed?'Развернуть меню':'Свернуть меню'} aria-expanded={!sidebarCollapsed} onClick={()=>setSidebarCollapsed(x=>!x)}><img src={designIcon(sidebarCollapsed?'Logo_expend.svg':'Logo.svg')} alt="Orfira"/><span className="orfira-collapse-indicator" aria-hidden="true"/></button></div>
   <div className="tNav">{nav.slice(0,4).map(([id,label,ico])=><button key={id} title={label} aria-label={label} className={page===id?'active':''} onClick={()=>go(id)}><img className="orfira-nav-icon" src={designIcon(ico)} alt=""/><span>{label}</span></button>)}</div>
   <div className="orfira-side-action"><button title="Добавить урок" onClick={()=>{setMobileMenu(false);startLesson()}}><img src={designIcon('Plus.svg')} alt=""/><span>Добавить урок</span></button></div>
   <div className="tNav orfira-side-utility">{nav.slice(4).map(([id,label,ico])=><button key={id} title={label} aria-label={label} className={page===id?'active':''} onClick={()=>go(id)}><img className="orfira-nav-icon" src={designIcon(ico)} alt=""/><span>{label}</span></button>)}</div>
   <div className="tSideBottom">
    <button className="tProfile orfira-profile-trigger" onClick={()=>setProfileOpen(x=>!x)} title="Личный кабинет" aria-expanded={profileOpen}><ProfileAvatar user={user} className="orfira-avatar"/><div><strong>{profileName(user)}</strong><small>Преподаватель</small></div></button>
    {profileOpen&&<ProfileDialog user={user} groups={groups} onClose={()=>setProfileOpen(false)} onSave={onProfileChange} onLogout={onLogout} onHome={onBack}/>}
   </div>
  </aside>
  <main className="tMain">
   
   <div className="tContent">
   {!loaded&&<p className="orfira-loading">Загрузка данных…</p>}

   {loaded&&page==='home'&&<div className="orfira-home-ref">
    <div className="orfira-home-intro"><div><h1>Добрый день, {profileName(user)}</h1><p>{disciplines.length?'Ваши дисциплины готовы к работе':'Начните с создания первой дисциплины и учебной группы'}</p></div>
     <div className="orfira-home-badges"><span>{disciplines.length} дисциплин</span><span>{lessons.length} уроков</span><span>{tasks.length} заданий</span><span>{students.length} учеников</span><span>{groups.length} групп</span></div></div>
    <h2>Действия</h2>
    <div className="orfira-home-actions">
     <button onClick={()=>startLesson()}><span className="orfira-action-icon"><img src={designIcon('Home.svg')}/></span>Создать урок<ChevronRight/></button>
     <button onClick={()=>startTask()}><span className="orfira-action-icon"><img src={designIcon('Empty-Clipboard--Streamline-Sharp 1.svg')}/></span>Добавить задание<ChevronRight/></button>
     <button onClick={()=>go('students')}><span className="orfira-action-icon"><Upload/></span>Создать группу<ChevronRight/></button>
    </div>
    <h2>Требует внимания</h2>
    <div className="orfira-home-attention">
     <button onClick={()=>go('reviews')}><strong>{pending.length}</strong><span>Работ на проверку</span><ChevronRight/></button>
     <button onClick={()=>go('students')}><strong>{students.length}</strong><span>Учеников в группах</span><ChevronRight/></button>
     <button onClick={()=>go('students')}><strong>{groups.length}</strong><span>Учебных групп</span><ChevronRight/></button>
     <button onClick={()=>{const d=lessons.find(x=>x.status==='Черновик');d?edit(d):startLesson()}}><strong className="orfira-draft-label">Продолжить создание урока?</strong><span>{lessons.find(x=>x.status==='Черновик')?.title||'Новый урок'}</span><ChevronRight/></button>
    </div>
    <button className="orfira-home-section-link" onClick={()=>go('lessons')}>Ваши дисциплины <ChevronRight size={19}/></button>
    <div className="orfira-home-disciplines">{disciplines.length?disciplines.map(d=><button key={d} onClick={()=>{setSelectedDiscipline(d);go('discipline')}}><strong>{d}</strong><small>{lessons.filter(l=>l.discipline===d).length} уроков / {tasks.filter(t=>t.discipline===d).length} заданий</small></button>):<p className="orfira-empty-note">Дисциплин пока нет. Создайте первую на странице «Мои дисциплины».</p>}</div>
    <h2>Последние работы</h2>
    <div className="orfira-home-table"><table><thead><tr><th>Ученик</th><th>Группа</th><th>Задание</th><th>Дисциплина</th><th>Статус</th></tr></thead><tbody>
     {submissions.length?submissions.slice(0,5).map(w=><tr key={w.id} style={{cursor:'pointer'}} onClick={()=>{go('reviews');openReview(w)}}><td>{w.student}</td><td>{w.group||'—'}</td><td>{w.taskTitle}</td><td>{w.discipline}</td><td><span className={'orfira-work-status '+(w.status==='На проверке'?'waiting':w.status==='На доработку'?'revision':'')}>{w.status}</span></td></tr>)
      :<tr><td colSpan="5" className="orfira-empty-works">Пока нет отправленных работ. Они появятся здесь после отправки заданий учениками.</td></tr>}
    </tbody></table></div>
   </div>}

   {loaded&&page==='lessons'&&<>
    <div className="tHeading"><div><h1>Мои дисциплины</h1><p>Уроки и задания по направлениям обучения</p></div><Btn onClick={()=>startLesson()}><Plus size={17}/> Создать урок</Btn></div>
    <form className="orfira-discipline-form" onSubmit={createDiscipline}><input aria-label="Название новой дисциплины" placeholder="Название новой дисциплины" value={newDiscipline} onChange={e=>setNewDiscipline(e.target.value)} maxLength={150}/><button type="submit">Создать дисциплину</button></form>
    {disciplines.length===0&&<p className="orfira-empty-note">У вас пока нет дисциплин. Введите название выше и нажмите «Создать дисциплину».</p>}
    <div className="orfira-disciplines">{disciplines.map((d,i)=><button key={d} className="orfira-discipline-card" onClick={()=>{setSelectedDiscipline(d);go('discipline')}}><small>{String(i+1).padStart(2,'0')} / ДИСЦИПЛИНА</small><h2>{d}</h2><p>{lessons.filter(l=>l.discipline===d).length} уроков · {tasks.filter(t=>t.discipline===d).length} заданий</p><span>Открыть дисциплину <ChevronRight size={17}/></span></button>)}</div>
   </>}

   {loaded&&page==='discipline'&&<>
    <button className="orfira-back-link" onClick={()=>go('lessons')}><ArrowLeft size={16}/> К дисциплинам</button>
    <div className="tHeading"><div><small className="orfira-overline">УЧЕБНАЯ ДИСЦИПЛИНА</small><h1>{selectedDiscipline}</h1><p>Материалы и практические задания дисциплины</p></div><Btn onClick={()=>startLesson(selectedDiscipline)}><Plus size={17}/> Добавить урок</Btn></div>
    <div className="orfira-section-head"><h2>Уроки</h2><span>{lessons.filter(l=>l.discipline===selectedDiscipline).length}</span></div>
    <div className="orfira-lesson-list">{lessons.filter(l=>l.discipline===selectedDiscipline).slice().reverse().map((l,i)=><article className="orfira-lesson-row" key={l.id}><div className="orfira-number">{String(i+1).padStart(2,'0')}</div><div><h3>{l.title}</h3><p>{l.duration} · {l.stages?.length||0} этапов · {l.spots?.length||0} интерактивных точек</p></div><span className={'orfira-status '+(l.status==='Опубликован'?'published':'')}>{l.status}</span><button onClick={()=>edit(l)}>Редактировать <ChevronRight size={16}/></button><button type="button" className="orfira-delete-content" aria-label={`Удалить урок ${l.title}`} disabled={busy} onClick={()=>removeContent('lessons',l)}>Удалить</button></article>)}</div>
    <div className="orfira-section-head"><h2>Задания</h2><button className="tLink" onClick={()=>go('tasks')}>Все задания →</button></div>
    <div className="orfira-lesson-list">{tasks.filter(t=>t.discipline===selectedDiscipline).map(t=><article className="orfira-lesson-row" key={t.id}><div className="orfira-number"><ClipboardList size={20}/></div><div><h3>{t.title}</h3><p>{t.questions?.length||0} вопросов · {fmtDate(t.deadline)||'Без срока'}</p></div><span className="orfira-status">{t.status}</span><button onClick={()=>editTask(t)}>Открыть <ChevronRight size={16}/></button><button type="button" className="orfira-delete-content" aria-label={`Удалить задание ${t.title}`} disabled={busy} onClick={()=>removeContent('tasks',t)}>Удалить</button></article>)}</div>
   </>}

   {page==='lessonEditor'&&editor&&<div className="orfira-lesson-ref">
    <div className="orfira-lesson-toolbar">
     <input aria-label="Название урока" value={editor.title} onChange={e=>update('title',e.target.value)} placeholder="Название урока"/>
     <select aria-label="Дисциплина" value={editor.discipline} onChange={e=>update('discipline',e.target.value)}>{disciplines.map(d=><option key={d}>{d}</option>)}</select>
     <div className="orfira-lesson-save"><button disabled={busy} onClick={()=>saveLesson(false)}>Сохранить <Check size={16}/></button>{editor.status!=='Опубликован'&&<button disabled={busy} onClick={()=>saveLesson(true)}>Опубликовать урок <ChevronRight size={17}/></button>}</div>
    </div>
    <div className="orfira-lesson-settings">
     <div><h3>Открыть для:</h3><GroupChips value={editor.groups} onChange={v=>update('groups',v)}/></div>
     <div><h3>Задания по уроку:</h3><button className="orfira-assign-button" onClick={()=>{if(!editor.id)return notify('Сначала сохраните урок, затем добавьте к нему задание');startTask({lesson:String(editor.id),discipline:editor.discipline})}}>Добавить задание <Plus size={17}/></button></div>
    </div>
    <div className="orfira-lesson-tabs">{[['description','Описание'],['stages','Этапы'],['spots','Хотспоты']].map(([id,label])=><button key={id} className={editorTab===id?'active':''} onClick={()=>setEditorTab(id)}>{label}</button>)}</div>
    <div className="orfira-lesson-media">
     <div className="orfira-editor-video-box"><LessonVideoPreview url={editor.videoUrl} videoName={editor.videoName} stages={editor.stages} videoRef={videoRef} onTime={followVideo}/>
      <label className="orfira-media-upload orfira-upload-video"><Upload size={15}/>{editor.videoName?'Заменить видео':'Загрузить видео'}<input type="file" accept="video/mp4,video/webm,.mov" onChange={e=>attachMedia('video',e.target.files?.[0])}/></label></div>
     <div className="orfira-editor-model-box">
      <div className="orfira-stage-model-tools">{editorTab==='stages'&&<>
       <button type="button" onClick={()=>{const text=window.prompt('Комментарий к модели на этом этапе',editor.stages[activeStage]?.modelComment||'');if(text!==null)update('stages',editor.stages.map((x,i)=>i===activeStage?{...x,modelComment:text}:x))}}> <img className="orfira-tool-icon" src={designIcon('Chat-Bubble-Typing-Oval--Streamline-Sharp 1.svg')} alt=""/> Комментарий к модели</button>
       <button type="button" onClick={()=>{update('stages',editor.stages.map((x,i)=>i===activeStage?{...x,cameraSaved:true}:x));notify('Положение камеры для этапа отмечено. Сохранение точных координат камеры пока не реализовано.')}}><img className="orfira-tool-icon" src={designIcon('Floppy-Disk--Streamline-Sharp 1.svg')} alt=""/> Камера этапа</button>
       <label><img className="orfira-tool-icon" src={designIcon('Arrow-Up-Large-2--Streamline-Sharp 1.svg')} alt=""/> Модель этапа<input type="file" accept=".glb" onChange={e=>attachStageModel(e.target.files?.[0])}/></label></>}</div>
      <Lesson3D lesson={{...editor,modelUrl:editor.stages[activeStage]?.modelUrl||editor.modelUrl}} activeStage={editor.stages[activeStage]} currentTime={videoTime} editable={editorTab==='spots'} onSpotsChange={spots=>update('spots',spots)}/>
      <label className="orfira-media-upload"><img className="orfira-tool-icon" src={designIcon('Arrow-Up-Large-2--Streamline-Sharp 1.svg')} alt=""/>{editor.modelName?'Заменить модель':'Загрузить GLB'}<input type="file" accept=".glb" onChange={e=>attachMedia('model',e.target.files?.[0])}/></label>
     </div>
    </div>
    <p className="orfira-media-hint">Видео: MP4 / WebM · 3D-модель: GLB. Файлы загружаются на сервер и доступны студентам.{editor.duration&&editor.duration!=='—'?` Длительность видео: ${editor.duration}.`:''}</p>
    {editorTab==='description'?<div className="orfira-editor-rows"><textarea className="orfira-description-input" placeholder="Добавьте описание урока, цели и рекомендации ученикам" value={editor.description||''} onChange={e=>update('description',e.target.value)}/></div>
    :editorTab==='stages'?<div className="orfira-editor-rows">
     {editor.stages.map((st,i)=><div className={'orfira-stage-row '+(activeStage===i?'orfira-stage-selected':'')} key={st.id||i} onClick={()=>{if(i!==activeStage)selectStage(i)}}>
      <span>{i+1}.</span>
      <input aria-label="Название этапа" value={st.name} onChange={e=>update('stages',editor.stages.map((x,j)=>i===j?{...x,name:e.target.value}:x))} placeholder="Название этапа"/>
      <input aria-label="Таймкод" value={st.time} onChange={e=>update('stages',editor.stages.map((x,j)=>i===j?{...x,time:e.target.value}:x))} placeholder="00:00"/>
      <span className="orfira-time-dash">–</span>
      <input aria-label="Конец этапа" value={st.endTime||editor.stages[i+1]?.time||'00:00'} onChange={e=>update('stages',editor.stages.map((x,j)=>i===j?{...x,endTime:e.target.value}:x))} placeholder="00:00"/>
      <button className="orfira-remove-stage" title="Удалить этап" onClick={ev=>{ev.stopPropagation();update('stages',editor.stages.filter((_,j)=>i!==j));setActiveStage(0)}}><span>×</span></button></div>)}
     <button className="orfira-add-point" onClick={()=>{setActiveStage(editor.stages.length);update('stages',[...editor.stages,newStage()])}}> Добавить этап <Plus size={19}/></button>
     {editor.stages[activeStage]?.modelComment&&<p className="orfira-stage-comment">Комментарий к модели: {editor.stages[activeStage].modelComment}</p>}
     {editor.stages[activeStage]?.modelName&&<p className="orfira-stage-comment">Модель этапа: {editor.stages[activeStage].modelName}</p>}
    </div>
    :<div className="orfira-editor-rows"><label className="orfira-spot-stage">Этап <select value={activeStage} onChange={e=>selectStage(Number(e.target.value))}>{editor.stages.map((s,i)=><option key={s.id||i} value={i}>{s.time} — {s.name||`Этап ${i+1}`}</option>)}</select></label><p className="orfira-spot-note">Нажмите на 3D-модель, чтобы поставить хотспот, затем задайте название, время и пояснение. Новая точка получает время, на котором сейчас стоит видео, и привязывается к выбранному этапу.</p>
     {editor.spots.map((spot,i)=><div className="orfira-stage-row orfira-spot-row" key={spot.id||i}><span>{i+1}.</span>
      <input placeholder="Название точки" value={spot.title||''} onChange={e=>update('spots',editor.spots.map((x,j)=>i===j?{...x,title:e.target.value}:x))}/>
      <input aria-label="Таймкод" value={spot.time||''} onChange={e=>update('spots',editor.spots.map((x,j)=>i===j?{...x,time:e.target.value}:x))}/>
      <input placeholder="Описание" value={spot.description||''} onChange={e=>update('spots',editor.spots.map((x,j)=>i===j?{...x,description:e.target.value}:x))}/>
      <button className="orfira-remove-stage" onClick={()=>update('spots',editor.spots.filter((_,j)=>i!==j))}>×</button></div>)}
    </div>}
   </div>}

   {loaded&&page==='tasks'&&<>
    <div className="tHeading"><div><h1>Ваши задания</h1><p>Создание, выдача и просмотр результатов</p></div><Btn onClick={()=>startTask()}><Plus size={16}/> Добавить задание</Btn></div>
    <div className="tFilters"><label><Search size={17}/><input placeholder="Поиск задания" value={query} onChange={e=>setQuery(e.target.value)}/></label>{['Все','Активно','Черновик'].map(f=><button className={filter===f?'chosen':''} key={f} onClick={()=>setFilter(f)}>{f}</button>)}</div>
    {visibleTasks.length===0&&<p className="orfira-empty-note">Заданий пока нет.</p>}
    <div className="tGrid">{visibleTasks.map(t=><article className="tCard" key={t.id}><small>{t.status} · {t.discipline}</small><h3>{t.title}</h3><p>{t.questions.length} вопросов · Дедлайн: {fmtDate(t.deadline)||'Не указан'}{t.status==='Активно'&&t.deadline&&t.deadline<todayISO()?' (срок истёк)':''}</p><div className="tInline"><Btn secondary onClick={()=>go('reviews')}>Результаты ({submissions.filter(w=>w.taskId===t.id).length})</Btn><Btn secondary onClick={()=>editTask(t)}>Редактировать</Btn><button type="button" className="orfira-delete-content" aria-label={`Удалить задание ${t.title}`} disabled={busy} onClick={()=>removeContent('tasks',t)}>Удалить</button></div></article>)}</div>
   </>}

   {page==='taskEditor'&&taskEditor&&<div className="orfira-task-ref">
    <div className="orfira-task-toolbar">
     <input aria-label="Название задания" placeholder="Название задания" value={taskEditor.title} onChange={e=>updateTask('title',e.target.value)}/>
     <select aria-label="Дисциплина" value={taskEditor.discipline} onChange={e=>updateTask('discipline',e.target.value)}>{disciplines.map(d=><option key={d}>{d}</option>)}</select>
     <div className="orfira-task-actions"><button disabled={busy} onClick={()=>saveTask(false)}>Сохранить <Check size={16}/></button><button disabled={busy} onClick={()=>saveTask(true)}>Опубликовать задание <ChevronRight size={17}/></button></div>
    </div>
    <div className="orfira-task-settings">
     <div><h3>Открыть для:</h3><GroupChips value={taskEditor.groups} onChange={v=>updateTask('groups',v)}/></div>
     <div><h3>Привязать к уроку:</h3><select value={taskEditor.lesson} onChange={e=>updateTask('lesson',e.target.value)}><option value="">Без привязки</option>{lessons.map(l=><option key={l.id} value={String(l.id)}>{l.title}</option>)}</select></div>
     <div><h3>Срок сдачи:</h3><input type="date" aria-label="Срок сдачи" min={todayISO()} max="2100-12-31" value={taskEditor.deadline||''} onChange={e=>updateTask('deadline',e.target.value)}/></div>
    </div>
    <div className="orfira-task-section">
     <div className="orfira-task-section-title"><h2>Вопросы задания</h2><span>{taskEditor.questions.length}</span></div>
     {taskEditor.questions.map((q,i)=><div className="orfira-task-question" key={i}>
      <div className="orfira-task-question-header"><strong>{String(i+1).padStart(2,'0')} / Вопрос</strong>
       <select value={q.type} onChange={e=>updateTask('questions',taskEditor.questions.map((x,j)=>i===j?{...x,type:e.target.value,options:x.options?.length?x.options:['','']}:x))}><option>Тест</option><option>Развернутый ответ</option><option>3D-модель</option></select>
       <button title="Удалить вопрос" onClick={()=>updateTask('questions',taskEditor.questions.filter((_,j)=>i!==j))}><Trash2 size={18}/></button></div>
      <input className="orfira-task-question-text" placeholder="Введите формулировку вопроса" value={q.title} onChange={e=>updateTask('questions',taskEditor.questions.map((x,j)=>i===j?{...x,title:e.target.value}:x))}/>
      {q.type==='Тест'?<div className="orfira-task-options">
       {(q.options||['','']).map((opt,k)=><label key={k}><input type="radio" name={'correct-'+i} checked={q.correctIndex===k} onChange={()=>updateTask('questions',taskEditor.questions.map((x,j)=>i===j?{...x,correctIndex:k}:x))}/><input placeholder={'Вариант ответа '+(k+1)} value={opt} onChange={e=>updateTask('questions',taskEditor.questions.map((x,j)=>i===j?{...x,options:(x.options||[]).map((v,n)=>n===k?e.target.value:v)}:x))}/></label>)}
       <button className="orfira-task-add-option" onClick={()=>updateTask('questions',taskEditor.questions.map((x,j)=>i===j?{...x,options:[...(x.options||[]),'']}:x))}><Plus size={16}/> Добавить вариант ответа</button>
       <small>Отметьте правильный ответ слева от варианта.</small></div>
      :q.type==='3D-модель'?<div className="orfira-task-3d-note">Вопрос по 3D-модели. Студент увидит модель урока и опишет ответ текстом.</div>
      :<textarea placeholder="Инструкция к развёрнутому ответу" value={q.description||''} onChange={e=>updateTask('questions',taskEditor.questions.map((x,j)=>i===j?{...x,description:e.target.value}:x))}/>}
     </div>)}
     <button className="orfira-task-add-question" onClick={()=>updateTask('questions',[...taskEditor.questions,newQuestion()])}>Добавить вопрос <Plus size={19}/></button>
    </div>
    <p className="orfira-media-hint">Задание сохраняется в базе данных и появляется у студентов выбранных групп после публикации.</p>
   </div>}

   {loaded&&page==='students'&&<>
    <div className="tHeading"><div><h1>Ученики</h1><p>Учебные группы и список обучающихся</p></div></div>
    <StudyGroups role="teacher" onChange={reload} groupsFromParent={groups}/>
    <div className="orfira-student-summary"><div><strong>{students.length}</strong><span>Учеников в списке</span></div><div><strong>{groups.length}</strong><span>Учебные группы</span></div><div><strong>{submissions.length}</strong><span>Отправлено работ</span></div></div>
    <div className="tFilters"><label><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Поиск по почте"/></label>
     <select value={studentGroup} onChange={e=>setStudentGroup(e.target.value)}><option>Все группы</option>{groups.map(g=><option key={g.id} value={String(g.id)}>{g.name}</option>)}</select></div>
    {students.length===0&&<p className="orfira-empty-note">Пока никто не вступил в ваши группы. Передайте студентам код приглашения из карточки группы.</p>}
    {students.length>0&&<div className="orfira-table-wrap"><table className="tTable"><thead><tr><th>Ученик</th><th>Группа</th><th>Уроков пройдено</th><th>Работ сдано</th><th>Дата вступления</th></tr></thead><tbody>
     {visibleStudents.length===0&&<tr><td colSpan={5} className="orfira-empty-note">По выбранному фильтру учеников нет.</td></tr>}{visibleStudents.map(s=><tr key={s.id} className="orfira-click-row" tabIndex={0} aria-label={`Подробнее об ученике ${s.email}`} onClick={()=>setSelectedStudent(s)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelectedStudent(s)}}}><td><span className="orfira-student-avatar">{s.email[0].toUpperCase()}</span>{s.email}</td><td>{s.groups.join(', ')}</td><td>{s.lessonsDone}</td><td>{s.submitted}</td><td>{dateRu(s.joinedAt)}</td></tr>)}
    </tbody></table></div>}
    {selectedStudent&&<div className="tCard tStudentDetail"><button className="tClose" onClick={()=>setSelectedStudent(null)}>×</button><small className="orfira-overline">КАРТОЧКА УЧЕНИКА</small><h3>{selectedStudent.email}</h3>
     <p>Группа: {selectedStudent.groups.join(', ')} · Уроков пройдено: {selectedStudent.lessonsDone} · Работ сдано: {selectedStudent.submitted} · Проверено: {selectedStudent.reviewed} · Правильных ответов: {selectedStudent.quizTotal?`${selectedStudent.quizCorrect} из ${selectedStudent.quizTotal}`:'—'}</p>
     {submissions.filter(w=>w.studentId===selectedStudent.id).map(w=><p key={w.id}>• {w.taskTitle}: {w.status}{w.quizResult?`, правильных ответов: ${w.quizResult.correct} из ${w.quizResult.total}`:''}</p>)}</div>}
   </>}

   {loaded&&page==='reviews'&&<>
    <div className="tHeading"><div><h1>Проверка работ</h1><p>Работы студентов, результаты и комментарии</p></div></div>
    <div className="tFilters">{['Все','На проверке','Проверено','На доработку'].map(f=><button className={reviewFilter===f?'chosen':''} key={f} onClick={()=>setReviewFilter(f)}>{f}{f==='На проверке'&&pending.length?` (${pending.length})`:''}</button>)}</div>
    <div className="orfira-review-layout">
     {work&&<div className="orfira-review-card"><button className="tClose" onClick={()=>setOpenWork(null)}>×</button>
      <small className="orfira-overline">{work.discipline}</small><h3>{work.taskTitle}</h3>
      <p className="orfira-review-meta">{work.student}{work.group?` · группа ${work.group}`:''} · отправлено {dateRu(work.updatedAt)} · <span className={'orfira-pill '+statusClass(work.status)}>{work.status}</span></p>
      {work.quizResult&&<div className="orfira-quiz-summary"><strong>Правильных ответов: {work.quizResult.correct} из {work.quizResult.total}</strong><span>Ошибок: {work.quizResult.total-work.quizResult.correct}</span></div>}
      {(work.questions||[]).map((q,i)=><div className="orfira-review-answer" key={i}><strong>{i+1}. {q.title||'Вопрос без названия'}</strong>{answerText(q,work.answers?.[i],!work.autoCheck||!!work.quizResult)}</div>)}
      {work.attachmentUrl&&<div className="orfira-review-answer"><strong>Приложенный файл</strong><p><a href={work.attachmentUrl} target="_blank" rel="noreferrer">{work.attachmentName||'Открыть файл'}</a></p></div>}
      <div className="orfira-review-form">
       
       <label>Комментарий студенту<textarea value={comment} onChange={e=>setComment(e.target.value)} placeholder="Что получилось хорошо, что нужно исправить"/></label>
       <div className="orfira-review-buttons">{work.autoCheck?(!work.quizResult&&work.status!=='На доработку'&&<Btn disabled={busy} onClick={autoCheckWork}>{busy?'Проверка…':work.status==='Проверено'?'Запустить автопроверку':'Запустить автопроверку'}</Btn>):<Btn disabled={busy} onClick={()=>sendReview('reviewed')}>Завершить проверку</Btn>}<Btn secondary disabled={busy} onClick={()=>sendReview('revision')}>Вернуть на доработку</Btn></div>
      </div></div>}
     {submissions.length===0?<p className="orfira-empty-note">Пока нет отправленных работ. Они появятся здесь, когда студенты ответят на задания.</p>
      :<div className="orfira-table-wrap"><table className="tTable"><thead><tr><th>Ученик</th><th>Группа</th><th>Задание</th><th>Дата</th><th>Статус</th><th>Результат</th><th></th></tr></thead><tbody>
       {submissions.filter(w=>reviewFilter==='Все'||w.status===reviewFilter).map(w=><tr key={w.id}><td>{w.student}</td><td>{w.group||'—'}</td><td>{w.taskTitle}</td><td>{dateRu(w.updatedAt)}</td><td><span className={'orfira-pill '+statusClass(w.status)}>{w.status}</span></td><td>{w.quizResult?`Правильных ответов: ${w.quizResult.correct} из ${w.quizResult.total}`:'—'}</td><td><button className="tLink" onClick={()=>openReview(w)}>{w.status==='На проверке'?'Проверить →':'Открыть →'}</button></td></tr>)}
      </tbody></table></div>}
    </div>
   </>}

   {loaded&&page==='files'&&<>
    <div className="tHeading"><div><h1>Файлы</h1><p>Материалы для видеоуроков и интерактивных моделей</p></div></div>
    <label className="tFileDrop"><Upload size={28}/><strong>Добавить учебные материалы</strong><span>Видео MP4 и модели GLB</span><input type="file" multiple accept="video/*,.glb" onChange={async e=>{
     const files=Array.from(e.target.files||[]);notify('Загрузка…');
     try{const done=[];for(const f of files){const up=await uploadFile(f);done.push({name:f.name,size:Math.round(f.size/1024)+' КБ',url:up.url})}setUploaded(x=>[...done,...x]);notify('Файлы загружены на сервер')}catch(err){notify(err.message)}
    }}/></label>
    <div className="tGrid">{uploaded.map((f,i)=><article className="tCard" key={i}><small>ЗАГРУЖЕНО</small><h3>{f.name}</h3><p>{f.size}</p></article>)}
     <article className="tCard"><small>ДЕМО-МОДЕЛЬ</small><h3>Кольцо с камнем</h3><p>diamond-ring.glb</p></article><article className="tCard"><small>ДЕМО-МОДЕЛЬ</small><h3>Рельефное кольцо</h3><p>floral-ring.glb</p></article></div>
    <p className="tHint">Чтобы использовать файл в уроке, загрузите его прямо в редакторе урока (кнопки «Загрузить видео» и «Загрузить GLB»).</p>
   </>}

   {loaded&&page==='notifications'&&<><h1>Уведомления</h1>
    <div className="tGrid">{[`${pending.length} работ ожидают проверки`,`${students.length} учеников в ваших группах`,`${lessons.filter(l=>l.status==='Опубликован').length} опубликованных уроков`].map(s=><article className="tCard" key={s}><Bell size={20}/><h3>{s}</h3><p>Актуальные данные</p></article>)}</div></>}
   </div>
  </main>{notice&&<div className="tToast" role="status">{notice}</div>}</div>;
}

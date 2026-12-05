import ChapterPlayer from '../components/common/ChapterPlayer';
import ProfileDialog,{profileName,ProfileAvatar} from '../components/common/ProfileDialog';
import StudyGroups from '../components/StudyGroups';
import '../styles/groups.css';
import Lesson3D from '../components/three/Lesson3D';
import {api,uploadFile,nameOf,dateRu,fmtDate} from '../lib/api';
import React,{useRef,useState,useEffect,useCallback} from 'react';
import {Home,BookOpen,ClipboardList,ChartNoAxesColumnIncreasing,Plus,Search,Play,ArrowRight,ChevronLeft,CheckCircle2,GraduationCap,Upload,Send,Menu,X} from 'lucide-react';
import RingViewer from '../components/three/RingViewer';
import '../styles/student.css';
import '../styles/app-extra.css';

const ICONS='/design/icons/';
const iconFiles={home:'Home.svg',lessons:'Dashboard-Circle--Streamline-Sharp 1.svg',tasks:'Empty-Clipboard--Streamline-Sharp 1.svg',progress:'Signal-Full--Streamline-Sharp 1.svg',notifications:'Bell-Notification--Streamline-Sharp 1.svg',logout:'Arrow--right.svg',plus:'Plus.svg'};
function OrfIcon({name,size=22}){return <img className="sOriginalIcon" src={ICONS+encodeURIComponent(iconFiles[name])} width={size} height={size} alt=""/>}
const parseTime=v=>{const p=String(v||'0').split(':').map(Number);return p.length===2?(p[0]||0)*60+(p[1]||0):Number(v)||0};
const format=s=>`${String(Math.floor(s/60)).padStart(2,'0')}:${String(Math.floor(s%60)).padStart(2,'0')}`;
function Button({children,onClick,outline=false,...props}){return <button className={'sButton '+(outline?'outline':'')} onClick={onClick} {...props}>{children}</button>}

// Процент выполнения задания: нет работы — 0, на доработке — 50, отправлено/проверено — 100.
const resultLabel=s=>s?.quizResult?`Правильных ответов: ${s.quizResult.correct} из ${s.quizResult.total}`:'';
const taskProgress=t=>!t.submission?0:t.submission.status==='На доработку'?50:100;
const plural=(n,one,few,many)=>{const a=n%100,b=n%10;return a>10&&a<20?many:b===1?one:b>=2&&b<=4?few:many};
const lessonLabel=n=>plural(n,'задание','задания','заданий');

export default function StudentDashboard({user,onBack,onLogout,onProfileChange}){
 const [data,setData]=useState({groups:[],disciplines:[],lessons:[],tasks:[],stats:{lessonsTotal:0,lessonsDone:0,tasksTotal:0,tasksDone:0,quizCorrect:0,quizTotal:0}});
 const [loaded,setLoaded]=useState(false);
 const [page,setPage]=useState('home'),[joinOpen,setJoinOpen]=useState(false),[query,setQuery]=useState(''),[discFilter,setDiscFilter]=useState('all');
 const [lesson,setLesson]=useState(null),[task,setTask]=useState(null),[answers,setAnswers]=useState({}),[file,setFile]=useState(null),[sending,setSending]=useState(false);
 const [seconds,setSeconds]=useState(0);
 const [mobile,setMobile]=useState(false),[collapsed,setCollapsed]=useState(false),[notice,setNotice]=useState(''),[profileOpen,setProfileOpen]=useState(false);
 const videoRef=useRef(null),lastSent=useRef(0),doneSent=useRef(false);

 const notify=text=>setNotice(text);
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),4000);return()=>clearTimeout(t)},[notice]);
 const load=useCallback(async()=>{
  try{setData(await api('/api/student/overview'))}catch(e){notify(e.message)}finally{setLoaded(true)}
 },[]);
 useEffect(()=>{load();const refresh=()=>{if(document.visibilityState==='visible')load()};window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}},[load]);

 const {groups,disciplines,lessons,tasks,stats}=data;
 const discTitle=id=>disciplines.find(d=>d.id===id)?.title||'';
 const sameDisc=(item)=>discFilter==='all'||String(item.discipline)===String(discFilter);
 const filteredLessons=lessons.filter(l=>sameDisc(l)&&`${l.title} ${discTitle(l.discipline)}`.toLowerCase().includes(query.toLowerCase()));
 const filteredTasks=tasks.filter(sameDisc);
 const displayName=profileName(user);
 const groupLabel=groups[0]?.name||'без группы';

 const go=p=>{setProfileOpen(false);setPage(p);setLesson(null);setTask(null);setMobile(false);setQuery('');setDiscFilter('all');window.scrollTo(0,0);load()};
 const openLesson=l=>{setProfileOpen(false);setLesson(l);setTask(null);setPage('lesson');setSeconds(0);lastSent.current=l.progress||0;doneSent.current=!!l.completed;window.scrollTo(0,0)};
 const openTask=t=>{setTask(t);setLesson(null);setPage('task');setAnswers(t.submission?.answers||{});setFile(null);window.scrollTo(0,0)};

 /* ----- прогресс урока ----- */
 const sendProgress=async(percent,completed=false)=>{
  if(!lesson)return;
  try{await api(`/api/lessons/${lesson.id}/progress`,{method:'PUT',body:{percent,completed}})}catch{/* прогресс не критичен */}
 };
 const markDone=async()=>{
  doneSent.current=true;
  await sendProgress(100,true);
  setLesson(l=>({...l,completed:true,progress:100}));
  notify('Урок отмечен как пройденный');
  load();
 };
 const onVideoTime=e=>{
  const video=e.currentTarget;setSeconds(video.currentTime);
  if(!video.duration)return;
  const percent=Math.floor(100*video.currentTime/video.duration);
  if(percent>=90&&!doneSent.current){markDone();return}
  if(percent>=lastSent.current+10){lastSent.current=percent;sendProgress(percent)}
 };
 const seek=t=>{
  setSeconds(t); // без видео таймлайн всё равно переключает этап и показывает его хотспоты
  const video=videoRef.current;
  if(video&&Number.isFinite(video.duration))video.currentTime=Math.min(t,video.duration);
 };

 /* ----- этапы / таймлайн ----- */
 const orderedStages=(lesson?.stages||[]).map(s=>({id:s.id,name:s.name||'Этап',t:parseTime(s.time),modelUrl:s.modelUrl})).sort((a,b)=>a.t-b.t);
 const currentStage=[...orderedStages].reverse().find(s=>seconds>=s.t)||orderedStages[0]||null;
 const activeStageRaw=currentStage?(lesson.stages.find(s=>s.id===currentStage.id)||null):null;
 const lessonNow=lesson?(lessons.find(l=>l.id===lesson.id)||lesson):null;

 /* ----- отправка работы ----- */
 const late=!!task?.overdue&&!task?.submission; // срок прошёл, работа ещё не отправлена (отправить всё равно можно)
 const locked=!!task?.submission&&task.submission.status!=='На доработку';
 const submit=async()=>{
  if(task.autoCheck&&!task.questions.every((q,i)=>Number.isInteger(answers[i])&&answers[i]>=0&&answers[i]<q.options.length)){notify('Ответьте на все вопросы теста');return}
  const filled=Object.values(answers).some(v=>Number.isInteger(v)||String(v??'').trim());
  if(!filled){notify('Заполните хотя бы один ответ');return}
  setSending(true);
  try{
   let attachmentUrl=task.submission?.attachmentUrl||'',attachmentName=task.submission?.attachmentName||'';
   if(file){const up=await uploadFile(file);attachmentUrl=up.url;attachmentName=file.name}
   await api(`/api/tasks/${task.id}/submit`,{method:'POST',body:{answers,attachmentUrl,attachmentName}});
   notify('Работа отправлена преподавателю');
   const fresh=await api('/api/student/overview');setData(fresh);
   setTask(fresh.tasks.find(t=>t.id===task.id)||null);
  }catch(e){notify(e.message)}finally{setSending(false)}
 };

 const nav=[['home','Главная',Home],['lessons','Мои дисциплины',BookOpen],['tasks','Задания',ClipboardList],['progress','Прогресс',ChartNoAxesColumnIncreasing]];
 const LessonCard=({item})=><article className="sCard sLessonCard"><div className="sCardEyebrow">{discTitle(item.discipline)}</div><h3>{item.title}</h3><p>{item.duration} · {item.tasks} {lessonLabel(item.tasks)}</p>{item.progress>0&&<div className="sProgress"><span style={{width:item.progress+'%'}}/></div>}{item.completed&&<p className="sLessonDoneBadge"><CheckCircle2 size={16}/> Пройден</p>}<Button outline onClick={()=>openLesson(item)}>{item.completed?'Повторить урок':item.progress?'Продолжить урок':'Начать урок'} <ArrowRight size={16}/></Button></article>;
 const TaskCard=({item})=><article className="sCard"><div className="sCardEyebrow">{discTitle(item.discipline)}</div><div className="sCardTitle"><h3>{item.title}</h3><span className="sPercent">{taskProgress(item)}%</span></div><p>{item.questions.length} вопросов · до {fmtDate(item.deadline)||'без срока'}{item.overdue&&!item.submission?' · срок истёк':''}</p><p className="sTaskStatusLine">{item.submission?(item.submission.status==='Проверено'?['Проверено',resultLabel(item.submission)].filter(Boolean).join(' · '):item.submission.status):'Не отправлено'}</p><div className="sProgress"><span style={{width:taskProgress(item)+'%'}}/></div><Button outline onClick={()=>openTask(item)}>{item.submission?(item.submission.status==='На доработку'?'Доработать':'Посмотреть ответ'):'Открыть задание'} <ArrowRight size={16}/></Button></article>;
 const noContent=!disciplines.length;

 return <div className={'sApp '+(collapsed?'sCollapsed':'')}>
  <div className="orfira-mobile-bar"><button type="button" className="orfira-mobile-toggle" aria-label={mobile?'Закрыть меню':'Открыть меню'} aria-expanded={mobile} onClick={()=>setMobile(v=>!v)}>{mobile?<X/>:<Menu/>}</button><img src="/design/icons/Logo.svg" alt="Orfira"/></div>
  {mobile&&<button className="orfira-mobile-backdrop" aria-label="Закрыть меню" onClick={()=>setMobile(false)}/>}
  <aside className={'sSidebar '+(mobile?'sSidebarOpen':'')}>
   <div className="sSidebarBrand"><button type="button" className="orfira-logo-toggle" title={collapsed?'Развернуть меню':'Свернуть меню'} aria-label={collapsed?'Развернуть меню':'Свернуть меню'} aria-expanded={!collapsed} onClick={()=>setCollapsed(v=>!v)}><img src={collapsed?'/design/logo_m.jpg':'/design/Logo.jpg'} alt="Orfira"/><span className="orfira-collapse-indicator" aria-hidden="true"/></button></div>
   <nav>{nav.map(([id,label])=><button title={label} key={id} className={page===id||(page==='lesson'&&id==='lessons')||(page==='task'&&id==='tasks')?'selected':''} onClick={()=>go(id)}><OrfIcon name={id}/><span className="sNavText">{label}</span></button>)}</nav>
   <div className="sSidebarBottom">
    <button title="Уведомления" onClick={()=>notify(stats.tasksTotal-stats.tasksDone>0?`Заданий, ожидающих выполнения: ${stats.tasksTotal-stats.tasksDone}`:'Новых уведомлений нет')}><OrfIcon name="notifications"/><span className="sNavText">Уведомления</span></button>
    <div className="sProfileWrap">
     <button className="sIdentity" title="Личный кабинет" aria-expanded={profileOpen} onClick={()=>setProfileOpen(v=>!v)}><ProfileAvatar user={user} className="sAvatar"/><div className="sIdentityText"><strong>{displayName}</strong><small>ученик · {groupLabel}</small></div></button>
     {profileOpen&&<ProfileDialog user={user} groups={groups} onClose={()=>setProfileOpen(false)} onSave={onProfileChange} onLogout={onLogout} onHome={onBack}/>}
    </div>
   </div>
  </aside>
  <div className="sShell">
   
   <main className="sMain">
   {!loaded&&<p className="orfira-loading">Загрузка данных…</p>}

   {loaded&&page==='home'&&<>
    <div className="sPageHead"><div><div className="sKicker">ЛИЧНЫЙ КАБИНЕТ</div><h1>Добрый день, {displayName}</h1><p>{!noContent?'Продолжайте изучать ювелирное искусство':'Начните ваше обучение ювелирному делу здесь'}</p></div>
     <div className="sStats"><div><strong>{disciplines.length}</strong><span>дисциплин</span></div><div><strong>{lessons.length}</strong><span>уроков</span></div><div><strong>{tasks.length}</strong><span>заданий</span></div></div></div>
    {!noContent?<>
     <div className="sSectionTitle"><h2>Ваши уроки</h2><button onClick={()=>go('lessons')}>Все уроки <ArrowRight size={16}/></button></div>
     <div className="sGrid">{lessons.slice(0,2).map(l=><LessonCard key={l.id} item={l}/>)}</div>
     <div className="sSectionTitle"><h2>Ваши дисциплины</h2><button onClick={()=>setJoinOpen(true)}><Plus size={16}/> Вступить</button></div>
     <div className="sGrid">{disciplines.map(d=><article className="sCard" key={d.id}><div className="sCardEyebrow">ДИСЦИПЛИНА</div><h3>{d.title}</h3><p>{d.lessons} уроков · {d.assignments} заданий · {d.teacher}</p><div className="sProgress"><span style={{width:d.progress+'%'}}/></div><div className="sCardFooter"><span>Пройдено {d.progress}%</span><button onClick={()=>{setDiscFilter(d.id);setPage('lessons')}}>Перейти ↗</button></div></article>)}</div>
     {tasks.length>0&&<><div className="sSectionTitle"><h2>Задания</h2><button onClick={()=>go('tasks')}>Все задания <ArrowRight size={16}/></button></div>
     <div className="sGrid">{tasks.slice(0,2).map(t=><TaskCard key={t.id} item={t}/>)}</div></>}
    </>:<div className="sEmpty"><GraduationCap size={42}/>
     <h2>{groups.length?'Уроки пока недоступны':'Пока нет дисциплин'}</h2>
     <p>{groups.length?`Вы состоите в группе «${groups[0].name}». Когда преподаватель опубликует урок для группы, он появится здесь.`:'Добавьте дисциплину по приглашению преподавателя, чтобы получить доступ к обучению.'}</p>
     <Button onClick={()=>setJoinOpen(true)}><Plus size={16}/> Вступить в группу</Button></div>}
   </>}

   {loaded&&page==='lessons'&&<>
    <StudyGroups role="student" onChange={load}/>
    <div className="sPageHead"><div><div className="sKicker">ОБУЧЕНИЕ</div><h1>Ваши уроки</h1><p>Записанные занятия и интерактивные 3D-модели</p></div><Button onClick={()=>setJoinOpen(true)}><Plus size={16}/> Вступить в группу</Button></div>
    <div className="sFilters"><label><Search size={17}/><input placeholder="Поиск по урокам" value={query} onChange={e=>setQuery(e.target.value)}/></label><select value={discFilter} onChange={e=>setDiscFilter(e.target.value)}><option value="all">Все дисциплины</option>{disciplines.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select></div>
    {filteredLessons.some(l=>l.progress>0&&!l.completed)&&<><div className="sSectionTitle"><h2>Продолжить уроки</h2></div><div className="sGrid">{filteredLessons.filter(l=>l.progress>0&&!l.completed).map(l=><LessonCard key={l.id} item={l}/>)}</div></>}
    <div className="sSectionTitle"><h2>Все уроки</h2></div>
    {filteredLessons.length===0&&<p className="orfira-empty-note">Пока нет доступных уроков. Они появятся после публикации преподавателем для вашей группы.</p>}
    <div className="sGrid">{filteredLessons.map(l=><LessonCard key={l.id} item={l}/>)}</div>
   </>}

   {loaded&&page==='tasks'&&<>
    <div className="sPageHead"><div><div className="sKicker">ПРАКТИКА</div><h1>Ваши задания</h1><p>Проверяйте знания и отправляйте результаты</p></div><select value={discFilter} onChange={e=>setDiscFilter(e.target.value)}><option value="all">Все дисциплины</option>{disciplines.map(d=><option value={d.id} key={d.id}>{d.title}</option>)}</select></div>
    {filteredTasks.length===0&&<p className="orfira-empty-note">Заданий пока нет.</p>}
    <div className="sGrid">{filteredTasks.map(t=><TaskCard key={t.id} item={t}/>)}</div>
   </>}

   {loaded&&page==='progress'&&<>
    <div className="sPageHead"><div><div className="sKicker">ПРОГРЕСС</div><h1>Прогресс обучения</h1><p>Ваши результаты по дисциплинам и заданиям</p></div><select value={discFilter} onChange={e=>setDiscFilter(e.target.value)}><option value="all">Все дисциплины</option>{disciplines.map(d=><option value={d.id} key={d.id}>{d.title}</option>)}</select></div>
    <div className="sStats sStatsLarge"><div><strong>{stats.lessonsDone} из {stats.lessonsTotal}</strong><span>Уроков пройдено</span></div><div><strong>{stats.tasksDone} из {stats.tasksTotal}</strong><span>Заданий выполнено</span></div><div><strong>{stats.quizTotal?`${stats.quizCorrect} из ${stats.quizTotal}`:'—'}</strong><span>Правильных ответов</span></div></div>
    <div className="sSectionTitle"><h2>Результаты по дисциплинам</h2></div>
    {disciplines.length===0&&<p className="orfira-empty-note">Пока нет данных: вступите в группу и пройдите первый урок.</p>}
    <div className="sGrid">{disciplines.filter(d=>discFilter==='all'||String(d.id)===String(discFilter)).map(d=><article className="sCard" key={d.id}><h3>{d.title}</h3><p>Преподаватель: {d.teacher}</p><div className="sProgress"><span style={{width:d.progress+'%'}}/></div><p>{d.progress}% пройдено · уроков {d.lessonsDone}/{d.lessons} · заданий {d.tasksDone}/{d.assignments}</p></article>)}</div>
    <div className="sSectionTitle"><h2>Результаты и комментарии</h2></div>
    {!tasks.some(t=>t.submission)&&<p className="orfira-empty-note">Вы ещё не отправляли работы.</p>}
    <div className="sGrid">{tasks.filter(t=>t.submission&&sameDisc(t)).map(t=><article className="sCard" key={t.id}><h3>{t.title}</h3><p>{[t.submission.status,resultLabel(t.submission)].filter(Boolean).join(' · ')}</p><p>{t.submission.comment||(t.submission.status==='На проверке'?'Ожидает проверки преподавателем':'')}</p></article>)}</div>
    <div className="sSectionTitle"><h2>Уроки</h2></div>
    <div className="sGrid">{lessons.filter(sameDisc).map(l=><LessonCard key={l.id} item={l}/>)}</div>
   </>}

   {page==='lesson'&&lesson&&<section className="sApprovedLesson">
    <div className="sApprovedLessonTop"><button className="sBack" onClick={()=>go('lessons')}><ChevronLeft size={17}/> К урокам</button><span>{discTitle(lesson.discipline)}</span></div>
    <h1>{lesson.title}</h1>
    <div className="sApprovedMedia">
     <div className="sApprovedVideo">{lesson.videoUrl
      ?<ChapterPlayer key={lesson.videoUrl} videoRef={videoRef} url={lesson.videoUrl} stages={lesson.stages} onTimeUpdate={onVideoTime} onEnded={()=>{if(!doneSent.current)markDone()}} onLoadedMetadata={e=>{setSeconds(0);}}/>
      :<div className="sApprovedEmpty"><Play size={44}/><strong>Видео пока не загружено</strong><small>Преподаватель ещё не добавил запись урока</small></div>}</div>
     <div className="sApprovedModel"><Lesson3D lesson={{...lesson,modelUrl:activeStageRaw?.modelUrl||lesson.modelUrl}} currentTime={seconds} activeStage={activeStageRaw} onSeek={seek}/></div>
    </div>
    <div className="sApprovedInfo">
     <div className="sApprovedDescription"><h3>Преподаватель</h3><p>{lesson.teacher||'Информация о преподавателе пока не указана'}</p><p>{lesson.description||'Описание урока пока не добавлено преподавателем.'}</p>
      {orderedStages.length>0&&<div className="sApprovedTimes"><strong>Таймкоды:</strong>{orderedStages.map((st,i)=><button key={st.id||i} type="button" className={"orfira-chapter-link"+(currentStage?.id===st.id?" is-current":"")} aria-current={currentStage?.id===st.id?"step":undefined} onClick={()=>seek(st.t)}><span>{format(st.t)}</span><span>{st.name}</span></button>)}</div>}</div>
     <div className="sApprovedActions">
      {lessonNow?.completed?<span className="sLessonDoneBadge"><CheckCircle2 size={18}/> Урок пройден</span>:<button className="sAskButton" onClick={markDone}>Отметить пройденным</button>}
      <button className="sDoButton" onClick={()=>{const linked=tasks.find(t=>t.lesson===lesson.id);if(linked)openTask(linked);else notify('Для этого урока пока нет задания')}}>Выполнить задание <Plus size={18}/></button>
     </div>
    </div>
   </section>}

   {page==='task'&&task&&(()=>{
    const review=task.submission;const linkedLesson=lessons.find(l=>l.id===task.lesson);
    return <>
     <button className="sBack" onClick={()=>go('tasks')}><ChevronLeft size={17}/> К заданиям</button>
     <div className="sPageHead"><div><div className="sKicker">{discTitle(task.discipline)}</div><h1>{task.title}</h1><p>{task.questions.length} вопросов · срок сдачи {fmtDate(task.deadline)||'не указан'}</p></div><span className="sPill">{review?review.status.toUpperCase():'В РАБОТЕ'}</span></div>
     {late&&<div className="sReviewBanner"><strong>Срок сдачи истёк ({fmtDate(task.deadline)})</strong><p>Работу всё равно можно отправить, преподаватель увидит её.</p></div>}
     {review&&review.status!=='На проверке'&&<div className="sReviewBanner"><strong>Результат проверки: {review.status}</strong>{review.quizResult&&<div className="orfira-quiz-summary"><strong>Правильных ответов: {review.quizResult.correct} из {review.quizResult.total}</strong><span>Ошибок: {review.quizResult.total-review.quizResult.correct}</span></div>}{review.comment&&<p>{review.comment}</p>}</div>}
     {review?.status==='На проверке'&&<div className="sReviewBanner"><strong>Работа отправлена {dateRu(review.updatedAt)} и ожидает проверки преподавателем</strong></div>}
     <div className="sTaskForm"><h2>{task.autoCheck?'Тест с автопроверкой':'Практическая работа'}</h2>
      <p>{task.autoCheck?'Выберите по одному ответу на каждый вопрос. Результат появится после запуска автопроверки преподавателем.':'Изучите 3D-модель, ответьте на вопросы и при необходимости приложите фотографию вашей работы.'}</p>
      {!task.autoCheck&&<div className="sTaskModel">{linkedLesson?.modelUrl?<Lesson3D lesson={{modelUrl:linkedLesson.modelUrl,spots:[]}}/>:<RingViewer initial="diamond" locked/>}</div>}
      {task.questions.map((q,i)=><div className="sAnswer" key={i}><strong>{i+1}. {q.title||'Вопрос'}</strong>
       {q.description&&<p className="sTaskStatusLine">{q.description}</p>}
       {review?.quizResult?.items?.[i]&&<p className={review.quizResult.items[i].correct?'orfira-quiz-correct':'orfira-quiz-incorrect'}>{review.quizResult.items[i].correct?'✓ Верно':`✗ Неверно. Правильный ответ: ${q.options[review.quizResult.items[i].correctIndex]}`}</p>}
       {q.type==='Тест'
        ?<div className="sOptions">{(q.options||[]).map((opt,k)=><label key={k} className={'sOption '+(answers[i]===k?'picked':'')}><input type="radio" name={'q'+i} disabled={locked} checked={answers[i]===k} onChange={()=>setAnswers(a=>({...a,[i]:k}))}/>{opt}</label>)}</div>
        :<textarea disabled={locked} value={typeof answers[i]==='string'?answers[i]:''} onChange={e=>setAnswers(a=>({...a,[i]:e.target.value}))} placeholder="Введите развёрнутый ответ…"/>}
      </div>)}
      {!task.autoCheck&&<label className="sUpload"><Upload size={17}/> {file?.name||review?.attachmentName||'Приложить фото или видео работы'}<input type="file" accept="image/*,video/*" disabled={locked} onChange={e=>setFile(e.target.files?.[0]||null)}/></label>}
      <div className="sTaskFooter"><span>{task.autoCheck?'Результат сохранится в личном кабинете и будет доступен преподавателю. Повторная попытка — только после возврата на доработку.':'Ответы и файл передаются в кабинет преподавателя. Отправить работу можно один раз; повторно — только после возврата на доработку.'}</span>
       <Button disabled={locked||sending} onClick={submit}><Send size={16}/> {sending?'Отправка…':review?.status==='На доработку'?'Отправить повторно':review?'Отправлено':task.autoCheck?'Завершить тест':'Отправить работу'}</Button></div>
     </div></>;
   })()}
   </main>
  </div>
  {joinOpen&&<div className="sModalShade" onClick={()=>setJoinOpen(false)}><div className="sModal" onClick={e=>e.stopPropagation()}><button className="sModalClose" onClick={()=>setJoinOpen(false)}><X size={20}/></button><div className="sKicker">ПРИГЛАШЕНИЕ</div><StudyGroups role="student" onChange={()=>{load();setJoinOpen(false)}}/></div></div>}
  {notice&&<div className="sToast" onClick={()=>setNotice('')}>{notice}</div>}
 </div>;
}

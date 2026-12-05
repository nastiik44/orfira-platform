import React,{useRef,useState,useEffect,useMemo} from 'react';
import {Play,Pause,Volume2,VolumeX,Maximize,Minimize} from 'lucide-react';
import {makeChapters,activeChapter,formatTime} from '../../lib/chapters.mjs';
export default function ChapterPlayer({url,stages=[],videoRef,onTimeUpdate,onLoadedMetadata,onEnded,poster,editor=false}){
 const local=useRef(null),root=useRef(null),ref=videoRef||local;
 const [time,setTime]=useState(0),[duration,setDuration]=useState(0),[playing,setPlaying]=useState(false),[muted,setMuted]=useState(false),[volume,setVolume]=useState(1),[speed,setSpeed]=useState(1),[full,setFull]=useState(false),[hover,setHover]=useState(null),[error,setError]=useState('');
 const {total,chapters}=useMemo(()=>makeChapters(stages,duration),[stages,duration]);const active=activeChapter(chapters,time);
 useEffect(()=>{setTime(0);setDuration(0);setPlaying(false);setError('');setHover(null)},[url]);
 useEffect(()=>{const fn=()=>setFull(document.fullscreenElement===root.current);document.addEventListener('fullscreenchange',fn);return()=>document.removeEventListener('fullscreenchange',fn)},[]);
 const seek=t=>{const v=ref.current;if(v&&Number.isFinite(v.duration)){v.currentTime=Math.max(0,Math.min(v.duration,t));setTime(v.currentTime)}};
 const toggle=async()=>{const v=ref.current;if(!v)return;if(v.paused){try{await v.play()}catch{setError('Не удалось воспроизвести видео.')}}else v.pause()};
 const fullscreen=async()=>{try{if(document.fullscreenElement===root.current)await document.exitFullscreen();else if(root.current?.requestFullscreen)await root.current.requestFullscreen();else ref.current?.webkitEnterFullscreen?.()}catch{setError('Полноэкранный режим недоступен.')}};
 const pointer=e=>{const r=e.currentTarget.getBoundingClientRect();const n=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));setHover({t:n*total,p:n})};
 const hoverChapter=hover&&activeChapter(chapters,hover.t);
 return <div ref={root} className={'orfira-chapter-player'+(editor?' is-editor':'')}>
  <video key={url} ref={ref} src={url} poster={poster||(url==='/api/media/lesson/videos/bezel-ring.mp4'?'/api/media/lesson/videos/bezel-ring-poster.jpg':url==='/api/media/lesson/videos/prong-ring.mp4'?'/api/media/lesson/videos/prong-ring-poster.jpg':undefined)} playsInline preload="auto" onClick={toggle} onPlay={()=>{setPlaying(true);setError('')}} onPause={()=>setPlaying(false)} onVolumeChange={e=>{setVolume(e.currentTarget.volume);setMuted(e.currentTarget.muted)}} onRateChange={e=>setSpeed(e.currentTarget.playbackRate)} onTimeUpdate={e=>{setTime(e.currentTarget.currentTime);onTimeUpdate?.(e)}} onLoadedMetadata={e=>{setDuration(e.currentTarget.duration||0);onLoadedMetadata?.(e)}} onEnded={e=>{setPlaying(false);onEnded?.(e)}} onError={()=>setError('Видео не удалось загрузить. Проверьте файл.')}/>
  {!playing&&time===0&&!error&&<button className="orfira-player-big-play" onClick={toggle} aria-label="Воспроизвести"><Play size={28} fill="currentColor"/></button>}
  {error&&<p className="orfira-player-error" role="alert">{error}</p>}
  <div className="orfira-player-controls">
    <div className="orfira-chapter-track" onPointerMove={pointer} onPointerLeave={()=>setHover(null)}>
      <div className="orfira-chapter-segments" aria-hidden="true">{(chapters.length?chapters:[{start:0,end:total,id:'all'}]).map((s,i)=><div key={`${s.id}-${i}`} style={{flexGrow:s.end-s.start}}><span style={{width:Math.max(0,Math.min(100,(time-s.start)/(s.end-s.start)*100))+'%'}}/></div>)}</div>
      <input type="range" min="0" max={duration||total} step="0.1" value={Math.min(time,duration||total)} disabled={!duration} onChange={e=>seek(Number(e.target.value))} aria-label="Позиция видео" aria-valuetext={`${formatTime(time)} ${active?.name||''}`}/>
      {hover&&<div className="orfira-chapter-tooltip" style={{left:`${Math.max(18,Math.min(82,hover.p*100))}%`}}>{formatTime(hover.t)}{hoverChapter&&` · ${hoverChapter.name}`}</div>}
    </div>
    <div className="orfira-player-row"><button type="button" onClick={toggle} aria-label={playing?'Пауза':'Воспроизвести'}>{playing?<Pause size={18}/>:<Play size={18}/>}</button><button type="button" aria-label={muted?'Включить звук':'Выключить звук'} onClick={()=>{if(ref.current)ref.current.muted=!ref.current.muted}}>{muted||volume===0?<VolumeX size={18}/>:<Volume2 size={18}/>}</button><input className="orfira-player-volume" type="range" min="0" max="1" step="0.05" value={muted?0:volume} aria-label="Громкость" onChange={e=>{if(ref.current){ref.current.volume=Number(e.target.value);ref.current.muted=false}}}/><span className="orfira-player-time">{formatTime(time)} / {formatTime(duration||total)}</span><span className="orfira-player-chapter" title={active?.name}>{active?.name||''}</span><select value={speed} aria-label="Скорость видео" onChange={e=>{if(ref.current)ref.current.playbackRate=Number(e.target.value)}}>{[.5,.75,1,1.25,1.5,2].map(n=><option key={n} value={n}>{n}×</option>)}</select><button type="button" aria-label={full?'Выйти из полноэкранного режима':'На весь экран'} onClick={fullscreen}>{full?<Minimize size={18}/>:<Maximize size={18}/>}</button></div>
  </div>
 </div>
}

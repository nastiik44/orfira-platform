import React,{Suspense,useEffect,useMemo,useRef,useState} from 'react';
import {Canvas,useThree} from '@react-three/fiber';
import {OrbitControls,Html,useGLTF} from '@react-three/drei';
import * as THREE from 'three';
import {uid} from '../../lib/api';

const clock=s=>`${String(Math.floor(s/60)).padStart(2,'0')}:${String(Math.floor(s%60)).padStart(2,'0')}`;
const parseClock=v=>{const p=String(v||'00:00').split(':').map(Number);return p.length===2?p[0]*60+p[1]:Number(v)||0};

// Модель приводится к единому размеру и центрируется; клик по поверхности возвращает точку для хотспота.
function Shape({url,addPoint,onPoint}){
 const gltf=useGLTF(url);
 const scene=useMemo(()=>gltf.scene.clone(true),[gltf]);
 const norm=useMemo(()=>{
  const box=new THREE.Box3().setFromObject(scene),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  return {scale:2.8/Math.max(size.x,size.y,size.z,0.001),center};
 },[scene]);
 return <group scale={norm.scale}>
  <primitive object={scene} position={[-norm.center.x,-norm.center.y,-norm.center.z]} onClick={e=>{if(!addPoint)return;e.stopPropagation();onPoint(e.point.toArray())}}/>
 </group>;
}

function Model({url,addPoint,onPoint,spots,onSelect,selected}){
 const {camera}=useThree();
 const ctrl=useRef();
 useEffect(()=>{
  if(!selected||!ctrl.current)return;
  const p=new THREE.Vector3(...selected.position);
  ctrl.current.target.lerp(p,.6);
  camera.position.lerp(p.clone().add(new THREE.Vector3(1.3,1.1,2.5)),.7);
  ctrl.current.update();
 },[selected,camera]);
 return <>
  <ambientLight intensity={2}/><directionalLight position={[5,7,8]} intensity={3}/>
  <Suspense fallback={<Html center>Загрузка модели…</Html>}>
   <Shape url={url} addPoint={addPoint} onPoint={onPoint}/>
   {spots.filter(s=>Array.isArray(s.position)).map((s,i)=>
    <Html key={s.id||i} position={s.position} center><button className={"orfiraSpot"+(selected?.id===s.id?" is-selected":"")} aria-pressed={selected?.id===s.id} title={s.title} aria-label={s.title} onClick={e=>{e.stopPropagation();onSelect(s)}}/></Html>)}
  </Suspense>
  <OrbitControls ref={ctrl} makeDefault enableDamping autoRotate={!addPoint&&!selected} autoRotateSpeed={.55} minDistance={1.7} maxDistance={8}/>
 </>;
}

/* Хотспот виден студенту: пока идёт этап, к которому он привязан, либо рядом с его таймкодом (±12 с).
   В редакторе (editable/showAll) видны все хотспоты. */
function isVisible(spot,activeStage,currentTime){
 if(spot.stageId)return activeStage?.id===spot.stageId;
 const t=parseClock(spot.time);
 return t>0&&Math.abs(t-currentTime)<=12;
}

export default function Lesson3D({lesson,editable=false,onSpotsChange,currentTime=0,activeStage=null,showAll=false,onSeek}){
 const [add,setAdd]=useState(false),[selected,setSelected]=useState(null),[draft,setDraft]=useState(null),[name,setName]=useState(''),[comment,setComment]=useState('');
 const url=lesson.modelUrl||null;
 const allSpots=lesson.spots||[];
 const spots=allSpots.filter(h=>h.stageId ? h.stageId===activeStage?.id : editable||showAll||isVisible(h,activeStage,currentTime));
 useEffect(()=>{setSelected(null);setDraft(null);setAdd(false)},[url,activeStage?.id]);
 return <div className="orfira3d">
  {url
   ?<Canvas key={url} camera={{position:[3,2,5],fov:40}}><Model url={url} addPoint={add} onPoint={p=>{setDraft(p);setAdd(false)}} spots={spots} selected={selected} onSelect={setSelected}/></Canvas>
   :<p className="orfiraMissingModel">{editable?'Загрузите GLB-модель для урока':'Преподаватель ещё не загрузил 3D-модель'}</p>}
  {editable&&url&&<button className="orfiraAddSpot" onClick={()=>setAdd(!add)}>{add?'Отмена':'＋ Поставить hotspot на модели'}</button>}
  {add&&<div className="orfiraInfo">Нажмите на поверхность изделия</div>}
  {draft&&<div className="orfiraComment"><strong>Новый hotspot</strong>
   <input placeholder="Название" value={name} onChange={e=>setName(e.target.value)}/>
   <textarea placeholder="Комментарий" value={comment} onChange={e=>setComment(e.target.value)}/>
   <button onClick={()=>{
    if(!name.trim())return;
    onSpotsChange?.([...allSpots,{id:uid(),position:draft,title:name,description:comment,time:clock(currentTime),stageId:activeStage?.id||''}]);
    setDraft(null);setName('');setComment('');
   }}>Сохранить точку</button>
   <button onClick={()=>setDraft(null)}>Отмена</button></div>}
  {selected&&<div className="orfiraComment orfira-hotspot-card"><button type="button" className="orfiraClose" aria-label="Закрыть комментарий" onClick={()=>setSelected(null)}><img src="/design/icons/Check--Cross.svg" alt=""/></button><strong>{selected.title}</strong><p>{selected.description}</p>
   {onSeek&&<button type="button" className="orfira-hotspot-seek" onClick={()=>onSeek(parseClock(selected.time))}>Перейти к моменту {selected.time||'00:00'}</button>}</div>}
 </div>;
}

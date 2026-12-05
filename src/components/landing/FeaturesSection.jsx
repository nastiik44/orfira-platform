import React from 'react';
import {ArrowRight} from 'lucide-react';
import HeroJewelryRing from '../three/HeroJewelryRing';

export default function FeaturesSection(){
 return <section className="demoSection" id="features">
  <div className="wrap">
   <div className="demoHeader">
    <h2>Видео и 3D<br/><em>в одном уроке</em></h2>
    <p>В уроке видеозапись и интерактивная модель дополняют друг друга. Преподаватель добавляет пояснения и этапы, а студент исследует детали изделия.</p>
   </div>
   <div className="demoGrid" id="demo">
    <figure className="demoPanel">
     <figcaption>Фрагмент видеолекции</figcaption>
     <div className="demoMedia"><video src="/demo/bezel-ring-preview.mp4" poster="/demo/bezel-ring-preview.jpg" controls playsInline preload="metadata" aria-label="Фрагмент видеолекции"/></div>
     <p className="demoCredit">Автор видеолекции: Саньял Дези</p>
    </figure>
    <figure className="demoPanel">
     <figcaption>Интерактивная модель</figcaption>
     <div className="demoMedia demoModel"><HeroJewelryRing kind="eternity" className="demoRealRing" interactive/></div>
     <p className="demoCredit">Вращайте модель мышью или пальцем, приближайте колесом или жестом</p>
    </figure>
   </div>
   <div className="demoFoot"><a href="#contact">Обсудить подключение <ArrowRight size={17}/></a></div>
  </div>
 </section>;
}

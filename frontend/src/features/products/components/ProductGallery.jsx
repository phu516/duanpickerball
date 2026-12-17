import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import ProductPhoto from './ProductPhoto';
import './ProductGallery.css';

export default function ProductGallery({ images, name, href, detail = false }) {
  const track = useRef(null);
  const [index, setIndex] = useState(0);
  const active = useRef(0);
  const signature = images.join('|');
  useEffect(() => { active.current = 0; setIndex(0); track.current?.scrollTo({ left: 0, behavior: 'instant' }); }, [signature]);
  useEffect(() => {
    const element = track.current;
    const observer = new ResizeObserver(() => element.scrollTo({ left: active.current * element.clientWidth, behavior: 'instant' }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  function goTo(next) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.current?.scrollTo({ left: next * track.current.clientWidth, behavior: reduced ? 'instant' : 'smooth' });
  }
  const photos = images.length ? images : [''];
  return <div className={`shop-gallery${detail ? ' shop-gallery-detail' : ''}`}>
    <div className="shop-gallery-track" ref={track} onScroll={event => {
      const element = event.currentTarget;
      active.current = Math.min(photos.length - 1, Math.max(0, Math.round(element.scrollLeft / (element.clientWidth || 1))));
      setIndex(active.current);
    }} aria-label={`Ảnh ${name}`}>
      {photos.map((src, number) => <div className="shop-gallery-slide" key={src || number}>
        {href ? <a href={href} aria-label={`Xem ${name}, ảnh ${number + 1}`}><ProductPhoto src={src} alt={`${name}${photos.length > 1 ? ` · ảnh ${number + 1}` : ''}`}/><span className="shop-photo-open"><Maximize2 size={15}/> Xem sản phẩm</span></a>
          : <ProductPhoto src={src} alt={`${name} · ảnh ${number + 1}`}/>}
      </div>)}
    </div>
    {photos.length > 1 && <>
      <button type="button" className="shop-gallery-prev" aria-label={`Ảnh trước của ${name}`} onClick={() => goTo(index - 1)} disabled={index === 0}><ChevronLeft size={18}/></button>
      <button type="button" className="shop-gallery-next" aria-label={`Ảnh tiếp của ${name}`} onClick={() => goTo(index + 1)} disabled={index === photos.length - 1}><ChevronRight size={18}/></button>
      <div className="shop-gallery-dots" aria-label="Chọn ảnh">{photos.map((src, number) => <button key={src} type="button" aria-label={`Ảnh ${number + 1} của ${name}`} aria-current={index === number ? 'true' : undefined} onClick={() => goTo(number)}/>)}</div>
    </>}
  </div>;
}

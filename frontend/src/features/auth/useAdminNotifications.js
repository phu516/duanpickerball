import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../shared/api/apiClient';
import { noticeKey, noticeCounts } from './adminNotifications';

export default function useAdminNotifications(enabled) {
  const [items,setItems]=useState([]);
  const [error,setError]=useState('');
  const current=useRef([]), revision=useRef(0), running=useRef(false), live=useRef(false);
  const session=useRef(0);
  const load=useCallback(async()=>{
    if(!live.current || running.current || document.hidden) return;
    running.current=true;
    const version=revision.current;
    try {
      const result=await api('/admin/notifications');
      if(!live.current || version!==revision.current) return;
      if(!Array.isArray(result?.items)) throw new Error('API thông báo chưa trả đúng dữ liệu. Vui lòng kiểm tra backend đã được cập nhật.');
      current.current=result.items; setItems(result.items); setError('');
    } catch(err) {if(live.current) setError(err.message);}
    finally{running.current=false;}
  },[]);
  useEffect(()=>{
    live.current=enabled; session.current++; revision.current++; current.current=[]; setItems([]);setError('');
    if(!enabled) return;
    void load();
    const timer=setInterval(load,5000);
    window.addEventListener('focus',load);document.addEventListener('visibilitychange',load);
    return()=>{live.current=false;session.current++;revision.current++;clearInterval(timer);window.removeEventListener('focus',load);document.removeEventListener('visibilitychange',load);};
  },[enabled,load]);
  const markRead=async displayed=>{
    const owner=session.current;
    revision.current++;
    try {
      for(let index=0;index<displayed.length;index+=250) {
        if(owner!==session.current || !live.current)return;
        await api('/admin/notifications/read',{method:'POST',body:{items:displayed.slice(index,index+250).map(({kind,id,version})=>({kind,id,version}))}});
      }
      if(!live.current || owner!==session.current)return;
      revision.current++;
      const keys=new Set(displayed.map(noticeKey));
      current.current=current.current.filter(item=>!keys.has(noticeKey(item)));setItems(current.current);setError('');
    }catch(err){if(live.current && owner===session.current)setError(err.message);}
    finally{if(owner===session.current)void load();}
  };
  return {items,counts:noticeCounts(items),error,markRead,refresh:load};
}

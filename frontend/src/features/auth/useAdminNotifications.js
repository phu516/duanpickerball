import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../shared/api/apiClient';
import { newlyArrived, noticeKey, noticeCounts } from './adminNotifications';

export default function useAdminNotifications(enabled) {
  const [items,setItems]=useState([]);
  const [toast,setToast]=useState(null);
  const [error,setError]=useState('');
  const current=useRef([]), initialized=useRef(false), revision=useRef(0), running=useRef(false), live=useRef(false);
  const session=useRef(0);
  const load=useCallback(async()=>{
    if(!live.current || running.current || document.hidden) return;
    running.current=true;
    const version=revision.current;
    try {
      const result=await api('/admin/notifications');
      if(!live.current || version!==revision.current) return;
      if(!Array.isArray(result?.items)) return;
      const fresh=newlyArrived(current.current,result.items);
      if(initialized.current && fresh.length) setToast({items:fresh,id:Date.now()});
      initialized.current=true; current.current=result.items; setItems(result.items); setError('');
    } catch(err) {if(live.current) setError(err.message);}
    finally{running.current=false;}
  },[]);
  useEffect(()=>{
    live.current=enabled; session.current++; revision.current++; initialized.current=false; current.current=[]; setItems([]);setToast(null);setError('');
    if(!enabled) return;
    void load();
    const timer=setInterval(load,5000);
    window.addEventListener('focus',load);document.addEventListener('visibilitychange',load);
    return()=>{live.current=false;session.current++;revision.current++;clearInterval(timer);window.removeEventListener('focus',load);document.removeEventListener('visibilitychange',load);};
  },[enabled,load]);
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(null),8000);return()=>clearTimeout(timer);},[toast]);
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
      current.current=current.current.filter(item=>!keys.has(noticeKey(item)));setItems(current.current);setToast(null);setError('');
    }catch(err){if(live.current && owner===session.current)setError(err.message);}
    finally{if(owner===session.current)void load();}
  };
  return {items,counts:noticeCounts(items),toast,error,markRead,refresh:load,dismissToast:()=>setToast(null)};
}

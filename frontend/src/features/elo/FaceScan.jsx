import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ScanFace, TriangleAlert } from 'lucide-react';

import { createFaceClient } from './faceApi.js';

const post = createFaceClient(import.meta.env.VITE_FACE_API_URL || '/face-api');
const prompts = {
  front: 'Nhìn thẳng vào camera',
  left: 'Quay nhẹ sang trái của bạn',
  right: 'Quay nhẹ sang phải của bạn',
};
const poseLabels = { front: 'Nhìn thẳng', left: 'Xoay trái', right: 'Xoay phải' };

export function ScanGuidance({ pose, prompt, error, completed, poses }) {
  const Icon = error ? TriangleAlert : pose === 'left' ? ArrowLeft : pose === 'right' ? ArrowRight : ScanFace;
  return <>
    <div className="elo-scan-steps" role="progressbar" aria-label="Tiến độ quét khuôn mặt" aria-valuemin="0" aria-valuemax="3" aria-valuenow={completed} aria-valuetext={`${completed}/3 bước hoàn tất`}>
      {poses.map((item, index) => <div key={index} className={`${index < completed ? 'is-complete' : ''}${index === completed ? ' is-current' : ''}`}><span>{index < completed ? <Check size={12}/> : index + 1}</span><div><b>{poseLabels[item] || `Bước ${index + 1}`}</b><small>{index < completed ? 'Đã hoàn tất' : index === completed ? 'Đang thực hiện' : 'Chưa thực hiện'}</small></div></div>)}
    </div>
    <div className={`elo-scan-prompt${error ? ' elo-scan-prompt-error' : ''}`} role="status" aria-live="polite" aria-atomic="true">
      <Icon size={25} aria-hidden="true"/><div><strong>{error ? completed === 3 ? 'Đã quét xong · Chưa xác minh được hồ sơ' : 'Chưa thể hoàn tất quét' : completed === 3 ? 'ĐÃ QUÉT XONG · ĐANG ĐỐI CHIẾU HỒ SƠ' : pose === 'left' ? 'XOAY NHẸ SANG TRÁI' : pose === 'right' ? 'XOAY NHẸ SANG PHẢI' : pose === 'front' ? 'NHÌN THẲNG VÀO CAMERA' : prompt}</strong>
      <span>{error || (completed===3 ? 'Đang kiểm tra hồ sơ, bạn không cần xoay đầu thêm.' : pose === 'left' || pose === 'right' ? `${prompt !== prompts[pose] ? prompt : 'Chỉ xoay nhẹ một lần rồi giữ ngắn; không cần nghiêng đầu hoặc di chuyển cả người.'}` : pose === 'front' ? (prompt !== prompts.front ? prompt : 'Giữ khuôn mặt trong khung hình, nhìn thẳng phía trước.') : 'Vui lòng chờ trong giây lát.')}</span></div>
    </div>
  </>;
}

export default function FaceScan({ purpose, onStart, onVerified, disabled, beforeScan }) {
  const dialog = useRef(null);
  const video = useRef(null);
  const stream = useRef(null);
  const active = useRef(null);
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState(0);
  const [targetPose, setTargetPose] = useState(null);
  const [scanPoses, setScanPoses] = useState(['front', null, null]);

  function stop() {
    active.current?.abort();
    active.current = null;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }

  useEffect(() => stop, []);

  async function scan() {
    if (beforeScan && !(await beforeScan())) return;
    stop();
    const session = new AbortController();
    const { signal } = session;
    active.current = session;
    onStart();
    setError('');
    setCompleted(0);
    setTargetPose(null);
    setScanPoses(['front', null, null]);
    setPrompt('Đang mở camera…');
    if (!dialog.current.open) dialog.current.showModal();
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      if (signal.aborted) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      const preview = video.current;
      preview.srcObject = media;
      await preview.play();
      if (!preview.videoWidth || !preview.videoHeight) {
        await new Promise((resolve, reject) => {
          const cleanup = () => {
            preview.removeEventListener('loadedmetadata', onReady);
            signal.removeEventListener('abort', onAbort);
          };
          const onReady = () => { cleanup(); resolve(); };
          const onAbort = () => { cleanup(); reject(new DOMException('Đã hủy quét.', 'AbortError')); };
          preview.addEventListener('loadedmetadata', onReady, { once: true });
          signal.addEventListener('abort', onAbort, { once: true });
          if (preview.videoWidth && preview.videoHeight) onReady();
        });
      }
      const { challenge, pose } = await post('/challenge/' + purpose, signal);
      setTargetPose(pose);
      setScanPoses(current => current.map((item, index) => index === 0 ? pose : item));
      setPrompt(prompts[pose]);
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(480, preview.videoWidth);
      canvas.height = Math.round(preview.videoHeight * canvas.width / preview.videoWidth);
      while (!signal.aborted) {
        await new Promise(resolve => setTimeout(resolve, 80));
        if (signal.aborted) return;
        canvas.getContext('2d').drawImage(preview, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .72));
        if (!blob) throw new Error('Không đọc được hình từ camera.');
        const body = new FormData();
        body.append('image', blob, 'frame.jpg');
        const step = await post('/frame/' + challenge, signal, body);
        setCompleted(step.completed);
        if (step.proof) {
          media.getTracks().forEach(track => track.stop());
          setPrompt('Đang xác minh…');
          setTargetPose(null);
          await onVerified(step.proof, signal);
          if (!signal.aborted) dialog.current?.close();
          return;
        }
        setTargetPose(step.pose);
        setScanPoses(current => current.map((item, index) => index === step.completed ? step.pose : item));
        setPrompt(step.hint || prompts[step.pose]);
      }
    } catch (err) {
      if (!signal.aborted) {
        setError(err.name === 'NotAllowedError' ? 'Hãy cho phép trình duyệt dùng camera.' : err.message);
        stop();
      }
    }
  }

  return <>
    <button type="button" className="btn outline elo-scan-button" disabled={disabled} onClick={scan}>Quét khuôn mặt</button>
    <dialog ref={dialog} className="elo-scan" onClose={stop}>
      <div className="elo-camera-dialog">
        <div className="elo-camera-heading"><h2>Quét khuôn mặt</h2><button type="button" className="elo-camera-close" aria-label="Đóng camera" onClick={() => dialog.current.close()}>×</button></div>
        <video ref={video} playsInline muted autoPlay style={completed===3?{display:'none'}:undefined}/>
        {completed===3 && <div className="elo-scan-finished"><ScanFace size={42}/><strong>Đã nhận đủ động tác quét</strong><span>{error ? 'Vui lòng xem kết quả đối chiếu hồ sơ bên dưới.' : 'Đang đối chiếu hồ sơ Elo…'}</span></div>}
        <ScanGuidance pose={targetPose} prompt={prompt} error={error} completed={completed} poses={scanPoses}/>
        {error && <button type="button" className="btn primary" onClick={scan}>Quét lại</button>}
      </div>
    </dialog>
  </>;
}

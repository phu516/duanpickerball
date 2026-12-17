import secrets
import logging
from time import monotonic
from contextlib import asynccontextmanager
from functools import lru_cache
import os

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        models()
    except HTTPException:
        logger.warning("Chưa thể nạp sẵn mô hình ONNX khi khởi động")
    yield


app = FastAPI(lifespan=lifespan)
logger = logging.getLogger("face-service")
app.add_middleware(CORSMiddleware, allow_origins=[origin.strip().rstrip("/") for origin in os.getenv("FRONTEND_ORIGIN", "http://localhost:5173").split(",") if origin.strip()], allow_methods=["GET", "POST"], allow_headers=["*"], allow_credentials=True)

MODEL_DIR = os.path.join(os.path.dirname(__file__), "models")
DETECTOR = os.path.join(MODEL_DIR, "face_detection_yunet_2023mar.onnx")
RECOGNIZER = os.path.join(MODEL_DIR, "face_recognition_sface_2021dec.onnx")




# One worker owns the short-lived challenges and one-use proofs.
sessions = {}
proofs = {}


@app.get("/health")
async def health():
    models()
    return {"status": "ok"}


def prune():
    now = monotonic()
    for store in (sessions, proofs):
        for key in [key for key, value in store.items() if value["expires"] <= now]:
            del store[key]


@app.post("/challenge/{purpose}")
async def start(purpose: str):
    prune()
    if purpose not in ("enroll", "identify"):
        raise HTTPException(400, "Mục đích quét không hợp lệ.")
    models()
    if len(sessions) >= 256:
        raise HTTPException(429, "Có nhiều lượt quét. Vui lòng thử lại.")
    first, second = secrets.choice([("left", "right"), ("right", "left")])
    key = secrets.token_urlsafe(32)
    sessions[key] = dict(steps=["front", first, second], index=0,
                         hits=0, misses=0, gaps=0, hold_started=None, last_hit=None, baseline=None, reference=None, expires=monotonic()+60, purpose=purpose)
    return {"challenge": key, "pose": "front", "completed": 0}


@lru_cache(maxsize=1)
def models():
    if not all(os.path.isfile(path) for path in (DETECTOR, RECOGNIZER)):
        raise HTTPException(503, "Chưa cài mô hình nhận diện khuôn mặt.")
    try:
        return cv2.FaceDetectorYN.create(DETECTOR, "", (640, 480)), cv2.FaceRecognizerSF.create(RECOGNIZER, "")
    except (cv2.error, AttributeError, OSError) as error:
        logger.exception("Không thể khởi tạo mô hình ONNX")
        raise HTTPException(503, "Không thể tải mô hình ONNX. Hãy kiểm tra phiên bản OpenCV và hai tệp trong face-service/models.") from error


def classify_pose(displacement, baseline=0.0):
    displacement -= baseline
    return "front" if abs(displacement) <= .12 else "left" if displacement >= .14 else "right" if displacement <= -.14 else None


def observe(frame, target=None, baseline=0.0, details=False):
    def result(pose=None, vector=None, displacement=None, hint=None):
        return (pose, vector, {"displacement": displacement, "hint": hint}) if details else ((pose, vector) if pose is not None else None)
    detector, recognizer = models()
    try:
        detector.setInputSize((frame.shape[1], frame.shape[0]))
        _, faces = detector.detect(frame)
    except cv2.error as error:
        logger.exception("OpenCV không xử lý được khung hình %s", frame.shape)
        raise HTTPException(422, "Không xử lý được khung hình camera. Hãy thử lại với camera đủ sáng.") from error
    if faces is None or len(faces) != 1:
        return result(hint="Đưa một khuôn mặt vào giữa khung." if faces is None or len(faces) == 0 else "Chỉ để một người trong khung hình.")
    face = faces[0]
    eyes = face[4:8].reshape(2, 2)
    axis = eyes[1] - eyes[0]
    span = np.linalg.norm(axis)
    if span < 25:
        return result(hint="Bạn hãy đến gần camera hơn, giữ khuôn mặt trong khung.")
    x, y, width, height = face[:4].astype(int)
    crop = frame[max(0,y):max(0,y)+max(0,height), max(0,x):max(0,x)+max(0,width)]
    if crop.size and float(crop.mean()) < 22:
        return result(hint="Khuôn mặt hơi tối. Hãy quay về phía có ánh sáng.")
    # Project onto the eye line so tilting the image cannot substitute for yaw.
    displacement = np.dot(face[8:10] - eyes.mean(axis=0), axis) / span**2
    pose = classify_pose(displacement, baseline)
    # Identity is checked on every accepted frame; skip costly embedding work
    # on frames that cannot advance the requested pose.
    if target is not None and pose != target:
        return result(pose, displacement=displacement)
    try:
        vector = recognizer.feature(recognizer.alignCrop(frame, face))[0]
    except cv2.error as error:
        logger.exception("OpenCV không căn chỉnh được khuôn mặt")
        raise HTTPException(422, "Không căn chỉnh được khuôn mặt. Hãy nhìn thẳng và thử lại.") from error
    return result(pose, vector / np.linalg.norm(vector), displacement)


@app.post("/frame/{key}")
async def advance(key: str, image: UploadFile = File(...)):
    data = await image.read(500001)
    prune()
    state = sessions.get(key)
    if not state:
        raise HTTPException(410, "Lượt quét đã hết hạn. Vui lòng quét lại.")
    if not data or len(data) > 500000:
        raise HTTPException(400, "Khung hình không hợp lệ.")
    frame = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if frame is None:
        raise HTTPException(400, "Không đọc được khung hình.")
    target = state["steps"][state["index"]]
    observation = observe(frame, target=target, baseline=state["baseline"] or 0.0, details=True)
    now = monotonic()

    def reset_hold():
        state["hits"] = 0
        state["hold_started"] = None
        state["last_hit"] = None
        state["gaps"] = 0

    def tolerate_gap():
        state["gaps"] += 1
        if state["gaps"] > 2 or state["last_hit"] is None or now-state["last_hit"] > .35:
            reset_hold()

    metadata = observation[2] if observation is not None and len(observation) > 2 else {}
    if observation is None or metadata.get("hint"):
        tolerate_gap()
        state["misses"] += 1
        if state["reference"] is not None and state["misses"] >= 8:
            del sessions[key]
            raise HTTPException(422, "Không thấy rõ khuôn mặt trong nhiều ảnh liên tiếp. Hãy đến gần, tìm nơi đủ sáng rồi quét lại.")
        return {"pose": target, "completed": state["index"], "hint": metadata.get("hint") or "Chưa thấy rõ khuôn mặt. Giữ mặt trong khung và đủ sáng."}
    state["misses"] = 0
    pose, vector = observation[:2]
    reference = state["reference"]
    if pose in ("left", "right") and pose != target:
        reset_hold()
        direction = "trái" if target == "left" else "phải" if target == "right" else "phía trước"
        return {"pose": target, "completed": state["index"], "hint": f"Bạn đang quay sai hướng. Hãy quay sang {direction} của bạn."}
    if pose != target:
        tolerate_gap()
        return {"pose": target, "completed": state["index"], "hint": "Chỉ xoay nhẹ một lần theo hướng nhắc, không cần nghiêng đầu hoặc di chuyển cả người."}
    minimum_similarity = .45 if pose == "front" else .20
    if reference is not None and np.dot(vector, reference) < minimum_similarity:
        del sessions[key]
        raise HTTPException(422, "Khuôn mặt đã thay đổi. Vui lòng quét lại.")
    if reference is None:
        state["reference"] = vector
        state["baseline"] = metadata.get("displacement")
    if state["last_hit"] is None or now-state["last_hit"] > 2.5:
        reset_hold()
    if state["hold_started"] is None:
        state["hold_started"] = now
    state["hits"] += 1
    state["last_hit"] = now
    state["gaps"] = 0
    if state["hits"] >= 2 and now-state["hold_started"] >= .3:
        state["index"] += 1
        reset_hold()
        if state["index"] < len(state["steps"]):
            return {"pose": state["steps"][state["index"]], "completed": state["index"], "hint": "Đã nhận ✓. Tiếp tục xoay nhẹ theo hướng nhắc."}
    if state["index"] < len(state["steps"]):
        return {"pose": target, "completed": state["index"], "hint": "Đúng hướng rồi, giữ nhẹ trong chốc lát…"}
    del sessions[key]
    proof = secrets.token_urlsafe(32)
    proofs[proof] = dict(vector=reference.tolist(), purpose=state["purpose"], expires=monotonic()+180)
    return {"proof": proof, "completed": len(state["steps"])}


@app.post("/consume/{purpose}")
async def consume(purpose: str, request: dict):
    prune()
    key = request.get("proof")
    record = proofs.get(key) if isinstance(key, str) else None
    if not record or record["purpose"] != purpose:
        raise HTTPException(403, "Lượt quét không hợp lệ hoặc đã hết hạn.")
    del proofs[key]
    return record["vector"]

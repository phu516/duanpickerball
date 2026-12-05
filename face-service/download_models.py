"""Download official OpenCV Zoo models and verify their content before deployment."""
import hashlib
from pathlib import Path
from urllib.request import urlopen

MODELS = {
    "face_detection_yunet_2023mar.onnx": ("face_detection_yunet", "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"),
    "face_recognition_sface_2021dec.onnx": ("face_recognition_sface", "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79"),
}


def download():
    directory = Path(__file__).parent / "models"
    directory.mkdir(exist_ok=True)
    for name, (folder, checksum) in MODELS.items():
        target = directory / name
        if target.exists() and hashlib.sha256(target.read_bytes()).hexdigest() == checksum:
            continue
        url = f"https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/{folder}/{name}"
        with urlopen(url, timeout=120) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != checksum:
            raise RuntimeError(f"Model checksum mismatch: {name}")
        target.write_bytes(data)


if __name__ == "__main__":
    download()

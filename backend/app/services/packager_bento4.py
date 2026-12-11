import os
import shutil
import subprocess


def optimize_with_bento4(input_mp4: str, output_mp4: str) -> bool:
    """
    Bento4 mp4fragment로 스트리밍·빠른 시크에 적합한 fragmented MP4 생성.
    mp4fragment가 없으면 False를 반환하고 호출자가 원본을 사용하도록 한다.
    """
    if not shutil.which("mp4fragment"):
        return False

    cmd = [
        "mp4fragment",
        "--fragment-duration",
        "2000",
        input_mp4,
        output_mp4,
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        return False
    if not os.path.isfile(output_mp4) or os.path.getsize(output_mp4) == 0:
        return False
    return True
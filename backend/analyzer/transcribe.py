import json
import os
import sys
import sysconfig
from pathlib import Path

from .services import analyze_audio_file


if __name__ == "__main__":
    if sys.platform == "win32":
        nvidia = Path(sysconfig.get_path("platlib")) / "nvidia"
        cuda_bins = [str(path) for path in nvidia.glob("*/bin") if path.is_dir()]
        os.environ["PATH"] = os.pathsep.join([*cuda_bins, os.environ.get("PATH", "")])
    result = analyze_audio_file(sys.argv[1])
    sys.stdout.buffer.write(json.dumps(result, ensure_ascii=False).encode("utf-8"))

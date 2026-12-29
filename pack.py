from pathlib import Path
import base64
Path('Wurzburg.html').write_text(Path('index.html').read_text().replace('%%DATA%%',base64.b64encode(Path('map.bin').read_bytes()).decode()))

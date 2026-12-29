from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
def get(pair):
 x,y=pair
 p=Path(f'{x}_{y}.tif')
 if not p.exists():
  if subprocess.call(['curl','-fsL','--max-time','60','--retry','1',f'https://download1.bayernwolke.de/a/dgm/dgm1/{p}','-o',str(p)+'.part']): return 0
  Path(str(p)+'.part').rename(p)
 return 1
tiles=sorted(((i,j) for i in range(549,586) for j in range(5496,5534)),key=lambda t:(t[0]-566)**2+(t[1]-5515)**2)
with ThreadPoolExecutor(8) as pool:
 n=0
 for k,ok in enumerate(pool.map(get,tiles)):
  n+=ok
  if k%20==0:print(k+1,n,flush=True)

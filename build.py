import numpy as np,pickle,json,gzip,base64,rasterio,sys
from pathlib import Path
roads,places,water=pickle.load(open('network.pkl','rb'))
origin=np.array([549000,5496000])
def indices(count):
 end=count.cumsum()
 return np.repeat(np.arange(len(count)),count),np.arange(end[-1])-np.repeat(end-count,count)
def calculate(edges):
 a,b=np.array(edges,dtype='i4').transpose(1,0,2)
 delta=b-a
 # Split lines at every pixel edge, including simultaneous x/y events at corners.
 counts=[np.ones(len(a),dtype=int)]
 events=[np.arange(len(a),dtype=float)]
 for k in range(2):
  lo=np.minimum(a[:,k],b[:,k])//100+1
  count=(np.maximum(a[:,k],b[:,k])-1)//100-lo+1
  count=np.maximum(count,0)
  counts.append(count)
  i,j=indices(count)
  events.append(i+((lo[i]+j)*100-a[i,k])/delta[i,k])
 t=np.sort(np.concatenate(events))
 i=t.astype(int)
 mid=(t+np.r_[t[1:],len(a)])*.5-i
 x,y=((a[i]+delta[i]*mid[:,None])//100).astype(int).T
 dx,dy=delta[i].T
 z=grid[y,x]
 slope=((grid[y,x+1]-z)*dx+(grid[y+1,x]-z)*dy)/np.hypot(dx,dy)
 return sum(counts),np.where(np.isfinite(slope),np.rint(slope*1000),-32768).astype('<i2')
grid=np.full((38000,37000),np.nan,dtype='f4')
for p in list(Path(sys.argv[1]).glob("*.tif")):
 if "test" in sys.argv and not (563<=int(p.stem[:3])<=570 and 5512<=int(p.stem[4:])<=5519): continue
 with rasterio.open(p) as f:
  x,y=int(f.bounds.left)-549000,int(f.bounds.bottom)-5496000
  assert f.res==(1,1) and f.crs.to_epsg()==25832
  grid[y:y+f.height,x:x+f.width]=f.read(1,masked=True).filled(np.nan)[::-1]
print('loaded',flush=True)
lines=[];data=[];offset=0
for start in range(0,len(roads),1500):
 edges=[];rows=[]
 for name,h,pts in roads[start:start+1500]:
  coords=np.rint((np.array(pts)-origin)*100).astype(int)
  coords=coords[np.r_[True,np.any(np.diff(coords,axis=0)!=0,axis=1)]]
  if len(coords)<2:continue
  rows.append([name,h,len(edges),coords.flatten().tolist()])
  edges.extend(zip(coords[:-1],coords[1:]))
 counts,g=calculate(edges)
 offsets=np.r_[0,counts.cumsum()]+offset
 for row in rows:
  row[2]=int(offsets[row[2]])
  lines.append(row)
 data.append(g);offset+=len(g)
grades=np.concatenate(data)
print(len(lines),len(grades),'missing',sum(grades==-32768),flush=True)
meta=json.dumps([lines,places,water],separators=(',',':'),ensure_ascii=False).encode()
Path('map.bin').write_bytes(gzip.compress(meta+b'\n'+grades.tobytes(),compresslevel=5))

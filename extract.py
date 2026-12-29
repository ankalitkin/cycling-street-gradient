import osmium as o, pyproj, pickle,sys
from shapely import LineString,box
convert=pyproj.Transformer.from_crs(4326,25832,always_xy=True).transform
roads=[]; places=[]; water=[];boundary=[]
area=box(549001,5496001,585999,5533999)
for r in o.FileProcessor(sys.argv[1],o.osm.RELATION):
 if r.tags.get('name')=='Würzburg' and r.tags.get('admin_level')=='6':
  boundary.extend(m.ref for m in r.members if m.type=='w')
for n in o.FileProcessor(sys.argv[1],o.osm.NODE).with_filter(o.filter.KeyFilter('place')):
 if n.tags.get('place') in ('town','village','suburb','city','quarter','neighbourhood','hamlet') and 'name' in n.tags:
  x,y=convert(n.location.lon,n.location.lat)
  if 549000<x<586000 and 5496000<y<5534000:places.append([n.tags['name'],n.tags['place'],round(x),round(y)])
bounds=[]
for w in o.FileProcessor(sys.argv[1],o.osm.NODE|o.osm.WAY).with_locations().with_filter(o.filter.EntityFilter(o.osm.WAY)):
 h=w.tags.get('highway')
 river=w.tags.get('waterway')=='river'
 if w.id not in boundary and not river and (not h or h in ('construction','proposed','motorway','motorway_link','raceway','platform','abandoned') or w.tags.get('area')=='yes'):continue
 if len(w.nodes)<2 or not w.nodes[0].location.valid():continue
 a=w.nodes[0].location
 if not (9.5<a.lon<10.4 and 49.49<a.lat<50.1):continue
 p=[(n.lon,n.lat) for n in w.nodes if n.location.valid()]
 if len(p)<2:continue
 pts=list(zip(*convert(*zip(*p))))
 if w.id in boundary:bounds.extend(pts)
 line=LineString(pts).intersection(area)
 for g in getattr(line,'geoms',[line]):
  if g.is_empty or g.geom_type!='LineString':continue
  if river:water.append([(round(x),round(y)) for x,y in g.coords])
  elif h:roads.append([w.tags.get('name',''),h,list(g.coords)])
print(len(roads),len(places),len(water),LineString(bounds).bounds if bounds else None)
pickle.dump((roads,places,water),open('network.pkl','wb'))

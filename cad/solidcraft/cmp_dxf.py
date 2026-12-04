import math, sys
def read(path):
    t=[l.strip() for l in open(path).read().split('\n')]
    pairs=[(t[i],t[i+1]) for i in range(0,len(t)-1,2)]
    ents=[]; cur=None
    for c,v in pairs:
        if c=='0':
            if cur: ents.append(cur)
            cur={'type':v,'v':[]}
        elif cur is not None:
            cur['v'].append((c,v))
    if cur: ents.append(cur)
    return ents
def loops_and_circles(path):
    es=read(path); loops=[]; circles=[]; cur=None
    for e in es:
        ty=e['type']
        if ty=='POLYLINE': cur=[]
        elif ty=='VERTEX' and cur is not None:
            d=dict(e['v']); cur.append((float(d['10']),float(d['20']),float(d.get('42',0))))
        elif ty=='SEQEND' and cur is not None: loops.append(cur); cur=None
        elif ty=='LWPOLYLINE':
            pts=[]; x=None; bulge=0
            for c,v in e['v']:
                if c=='10':
                    if x is not None: pts.append((x,y,bulge)); bulge=0
                    x=float(v)
                elif c=='20': y=float(v)
                elif c=='42': bulge=float(v)
            if x is not None: pts.append((x,y,bulge))
            loops.append(pts)
        elif ty=='CIRCLE':
            d=dict(e['v']); circles.append((round(float(d['10']),2),round(float(d['20']),2),round(2*float(d['40']),2)))
    return loops, sorted(circles)
def area(loop):
    a=0; n=len(loop)
    for i in range(n):
        x1,y1,b=loop[i]; x2,y2,_=loop[(i+1)%n]
        a+=x1*y2-x2*y1
        if b:   # cung bulge: thêm phần viên phân
            ch=math.hypot(x2-x1,y2-y1); th=4*math.atan(b); r=ch/(2*math.sin(abs(th)/2)) if th else 0
            seg=0.5*r*r*(abs(th)-math.sin(abs(th)))
            a+=2*seg*(1 if b>0 else -1)*(1 if True else 1)
    return abs(a)/2
def bbox(loop):
    xs=[p[0] for p in loop]; ys=[p[1] for p in loop]
    return (round(min(xs),2),round(max(xs),2),round(min(ys),2),round(max(ys),2))

def holes_from_new(loops):
    out=[]; outer=[]
    for l in loops:
        if len(l)==2 and all(abs(abs(p[2])-1)<1e-6 for p in l):
            d=math.hypot(l[0][0]-l[1][0],l[0][1]-l[1][1]); out.append((round((l[0][0]+l[1][0])/2,2),round((l[0][1]+l[1][1])/2,2),round(d,2)))
        else: outer.append(l)
    return sorted(out), outer

def compare(old, new):
    """So DXF phát hành (old) với DXF vừa dựng (new). Trả về dict.
    old có thể là định dạng three.js cũ (POLYLINE + CIRCLE) hoặc định dạng SolidCraft
    (LWPOLYLINE, lỗ = 2 nửa cung); tự nhận dạng theo việc có CIRCLE hay không."""
    lo,co=loops_and_circles(old); ln,_=loops_and_circles(new)
    hn,outer=holes_from_new(ln)
    if co: ho, outer_old = co, lo
    else:  ho, outer_old = holes_from_new(lo)
    return {"holes_old":len(ho),"holes_new":len(hn),"holes_identical":ho==hn,
            "area_old":round(area(outer_old[0]),1),"area_new":round(area(outer[0]),1)}

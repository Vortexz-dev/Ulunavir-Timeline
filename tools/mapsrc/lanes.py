import numpy as np, json
from PIL import Image
from scipy import ndimage as nd
from skimage.measure import find_contours, approximate_polygon
land=np.asarray(Image.open('/workspace/Ulunavir-Timeline/assets/map/landmask.png'))>127
h,w=land.shape; W,H=5112,4920; k=W/w
d=nd.distance_transform_edt(~land)*k
ds=nd.gaussian_filter(d,1.5)
lanes=[]
for lvl in (110,170,250):
    for c in find_contours(ds,lvl):
        pts=[(x*k,y*k) for y,x in c]
        # split where outside safe map bounds
        seg=[]
        for x,y in pts:
            if 120<x<W-120 and 120<y<H-120: seg.append((x,y))
            else:
                if len(seg)>20: lanes.append(seg)
                seg=[]
        if len(seg)>20: lanes.append(seg)
out=[]
for L in lanes:
    a=approximate_polygon(np.array(L),tolerance=6)
    ln=np.sum(np.hypot(*np.diff(a,axis=0).T))
    if ln<500: continue
    # verify: every sampled point is sea and >=60px from land
    ok=True
    for (x0,y0),(x1,y1) in zip(a,a[1:]):
        for f in np.linspace(0,1,8):
            x=x0+(x1-x0)*f; y=y0+(y1-y0)*f
            if d[min(h-1,int(y/k)),min(w-1,int(x/k))]<60: ok=False
    if ok: out.append({'len':int(ln),'points':[[int(x),int(y)] for x,y in a]})
print(len(out), sorted(o['len'] for o in out))
json.dump(out,open('/workspace/Ulunavir-Timeline/assets/map/sealanes.json','w'),separators=(',',':'))
im=Image.open('/workspace/Ulunavir-Timeline/assets/map/base.webp').convert('RGB').resize((w,h))
from PIL import ImageDraw; dr=ImageDraw.Draw(im)
for o in out: dr.line([(x/k,y/k) for x,y in o['points']],fill=(255,60,60),width=1)
im.save('/tmp/lanes.png')

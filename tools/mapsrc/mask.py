from PIL import Image; import numpy as np
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS=None
W,H=1278,1230
im=Image.open('Ulunavir-Timeline_2DMap/Horaghfus.jpg').resize((W,H),Image.BOX)
a=np.asarray(im).astype(int); r,g,b=a[...,0],a[...,1],a[...,2]
sea=(r<80)&(b>r+30)&(g>r+25)&(b>=g-25)
# majority smoothing
f=nd.uniform_filter(sea.astype(float),7)
sea=f>0.5
land=~sea
land=nd.binary_opening(land,iterations=2)
land=nd.binary_closing(land,iterations=4)
land=nd.binary_fill_holes(land)
lab,n=nd.label(land); sz=nd.sum(land,lab,range(1,n+1))
keep=np.isin(lab, np.where(sz>=40)[0]+1)
land=keep
print('components',n,'kept',(sz>=40).sum(),'land frac',land.mean())
Image.fromarray((land*255).astype(np.uint8)).save('landmask.png')
d=nd.distance_transform_edt(~land)  # px at 1/4 scale
print('max dist',d.max())
# overlay preview
ov=a.copy(); ov[~land]=(ov[~land]*0.35).astype(int)
Image.fromarray(ov.astype(np.uint8)).save('mask_prev.png')
np.save('dist.npy',d)

# --- objects in the sea that must stay clear (whirlpool east of the elven isle)
yy,xx=np.mgrid[0:H,0:W]
for cx,cy,rr in [(1127,347,26)]:
    land |= (xx-cx)**2+(yy-cy)**2 <= rr*rr
Image.fromarray((land*255).astype(np.uint8)).save('landmask.png')
d=nd.distance_transform_edt(~land)
# distance field: 0 on land, 255 at >=128 quarter-px (=512 full-res px) from coast
enc=np.clip(d/128.0,0,1)
# smoothstep-ish gamma keeps precision near the coast
img=(np.sqrt(enc)*255+0.5).astype(np.uint8)
import os; os.makedirs('/workspace/Ulunavir-Timeline/assets/map',exist_ok=True)
Image.fromarray(img).save('/workspace/Ulunavir-Timeline/assets/map/fogfield.png',optimize=True)
Image.fromarray((land*255).astype(np.uint8)).resize((639,615),Image.BOX).save('/workspace/Ulunavir-Timeline/assets/map/landmask.png',optimize=True)

from PIL import Image; import numpy as np
from scipy import ndimage as nd
from skimage.morphology import skeletonize
Image.MAX_IMAGE_PIXELS=None
S=2  # work at 1/2 res
src=Image.open('Ulunavir-Timeline_2DMap/Horaghfus.jpg'); W,H=src.size
im=src.resize((W//S,H//S),Image.BOX); a=np.asarray(im).astype(int); r,g,b=a[...,0],a[...,1],a[...,2]
land=np.asarray(Image.open('landmask.png').resize((W//S,H//S)))>127
land=nd.binary_erosion(land,iterations=12)
beige=(r>195)&(g>180)&(b>130)&(r-b>12)&(r-b<100)&(r>=g-3)
green=(b<g-45)&(g>70)
gf=nd.uniform_filter(green.astype(float),15)
cand=beige&land&(gf>0.25)
# thin structures: remove blobs (opening by large width)
wide=nd.binary_opening(cand,iterations=3)
thin=cand&~nd.binary_dilation(wide,iterations=2)
thin=nd.binary_closing(thin,iterations=2)
lab,n=nd.label(thin,structure=np.ones((3,3)))
sz=nd.sum(thin,lab,range(1,n+1))
keep=np.isin(lab,np.where(sz>=120)[0]+1)
sk=skeletonize(keep)
lab2,n2=nd.label(sk,structure=np.ones((3,3))); sz2=nd.sum(sk,lab2,range(1,n2+1))
sk=np.isin(lab2,np.where(sz2>=60)[0]+1)
print('cand',cand.sum(),'thin comps',n,'kept',(sz>=120).sum(),'skel comps',(sz2>=60).sum(),'skel px',sk.sum())
np.save('roadskel.npy',sk)
ov=(a*0.6).astype(np.uint8); ov[nd.binary_dilation(sk,iterations=2)]=[255,0,0]
Image.fromarray(ov).resize((W//4,H//4)).save('/tmp/roads_ov.png')
Image.fromarray(ov[350:750,450:950]).save('/tmp/roads_ovA.png')

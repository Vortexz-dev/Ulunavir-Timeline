from PIL import Image; import os, json
Image.MAX_IMAGE_PIXELS=None
src=Image.open('Ulunavir-Timeline_2DMap/Horaghfus.jpg').convert('RGB')
W,H=src.size; T=512; OUT='/workspace/Ulunavir-Timeline/assets/map/tiles'
levels=[]
z=0; lv=[]
# level index 0 = smallest; build from full res down
imgs=[]; cur=src; s=1
while True:
    imgs.append((s,cur))
    if max(cur.size)<=640: break
    s*=2; cur=src.resize(((W+s-1)//s,(H+s-1)//s),Image.LANCZOS)
imgs.reverse()
for z,(s,im) in enumerate(imgs):
    d=f'{OUT}/{z}'; os.makedirs(d,exist_ok=True)
    w,h=im.size; nx=(w+T-1)//T; ny=(h+T-1)//T
    for ty in range(ny):
        for tx in range(nx):
            im.crop((tx*T,ty*T,min(w,(tx+1)*T),min(h,(ty+1)*T))).save(f'{d}/{tx}_{ty}.webp','WEBP',quality=82,method=6)
    levels.append({'z':z,'scale':s,'w':w,'h':h,'nx':nx,'ny':ny})
    print(z,s,w,h,nx,ny)
imgs[0][1].save('/workspace/Ulunavir-Timeline/assets/map/base.webp','WEBP',quality=80,method=6)
json.dump({'width':W,'height':H,'tile':T,'levels':levels},open('/workspace/Ulunavir-Timeline/assets/map/tiles.json','w'),indent=1)

from PIL import Image, ImageDraw; import sys
Image.MAX_IMAGE_PIXELS=None
src=Image.open('Ulunavir-Timeline_2DMap/Horaghfus.jpg')
def crop(name,x0,y0,x1,y1,out_w=1100):
    im=src.crop((x0,y0,x1,y1)); k=out_w/(x1-x0); im=im.resize((out_w,int((y1-y0)*k)))
    d=ImageDraw.Draw(im)
    for x in range((x0//50+1)*50,x1,50):
        X=(x-x0)*k; d.line([(X,0),(X,im.height)],fill=(255,0,255) if x%500==0 else (255,255,255),width=1)
        if x%100==0: d.text((X+2,2),str(x),fill=(255,255,0))
    for y in range((y0//50+1)*50,y1,50):
        Y=(y-y0)*k; d.line([(0,Y),(im.width,Y)],fill=(255,0,255) if y%500==0 else (255,255,255),width=1)
        if y%100==0: d.text((2,Y+2),str(y),fill=(255,255,0))
    im.save(f'/tmp/g_{name}.png')
for a in sys.argv[1:]:
    n,*c=a.split(','); crop(n,*map(int,c))

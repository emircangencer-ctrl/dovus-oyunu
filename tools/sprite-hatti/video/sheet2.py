import json, sys
from PIL import Image, ImageDraw
name=sys.argv[1]; idx=[int(x) for x in sys.argv[2].split(',')] if ',' in sys.argv[2] else list(range(int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4])))
meta=json.load(open(f'out/{name}/meta.json'))['frames']
cols=10; tw,th=200,230
fr=[meta[i] for i in idx if meta[i]]
rows=(len(fr)+cols-1)//cols
sh=Image.new('RGB',(cols*tw,rows*th),(70,60,90)); d=ImageDraw.Draw(sh)
for k,m in enumerate(fr):
    im=Image.open(f"out/{name}/f{m['i']:04d}.png")
    full=Image.new('RGBA',(1344,768),(70,60,90,255)); full.alpha_composite(im,(m['box'][0],m['box'][1]))
    # karakter çevresi
    cx=int(m['hip']); crop=full.crop((cx-420,20,cx+420,768)).resize((tw,int(748*tw/840)))
    sh.paste(crop.convert('RGB'),((k%cols)*tw,(k//cols)*th)); d.text(((k%cols)*tw+4,(k//cols)*th+2),str(m['i']),fill=(255,255,0))
out=sys.argv[-1] if sys.argv[-1].endswith('.png') else f'/tmp/s2_{name}.png'
sh.save(out); print(out)

import json, sys
from PIL import Image
name=sys.argv[1]; step=int(sys.argv[2]); a=int(sys.argv[3]) if len(sys.argv)>3 else 0; b=int(sys.argv[4]) if len(sys.argv)>4 else 9999
meta=json.load(open(f'out/{name}/meta.json'))['frames']
fr=[m for m in meta if m and a<=m['i']<b][::step]
cols=8; tw,th=224,128
rows=(len(fr)+cols-1)//cols
sh=Image.new('RGB',(cols*tw,rows*th),(70,60,90))
for k,m in enumerate(fr):
    im=Image.open(f"out/{name}/f{m['i']:04d}.png")
    full=Image.new('RGBA',(1344,768),(70,60,90,255))
    full.alpha_composite(im,(m['box'][0],m['box'][1]))
    sh.paste(full.convert('RGB').resize((tw,th)),((k%cols)*tw,(k//cols)*th))
sh.save(f'/tmp/sheet_{name}.png'); print(len(fr))

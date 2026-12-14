"""Build the offline label fonts. Usage: python tools/subset-fonts.py <cache-directory>.
Requires fonttools and brotli. All original Noto OFL notices ship in vendor/."""
from pathlib import Path
from urllib.parse import quote
from urllib.request import urlopen
from fontTools import subset
from fontTools.ttLib import TTFont
import sys
root=Path(__file__).resolve().parents[1]
cache=Path(sys.argv[1]);cache.mkdir(parents=True,exist_ok=True)
source=''.join(p.read_text(encoding='utf8') for p in (root/'src').glob('*.js') if p.name!='style.js')
licenses=[]
cjk_done=set()
for suffix,kind,first,last in [('','cyr',0x400,0x52f),('Arabic','ar',0x600,0x6ff),('Devanagari','hi',0x900,0x97f),('Bengali','bn',0x980,0x9ff),('JP','jp',0x3000,0x9fff),('SC','sc',0x4e00,0x9fff)]:
    family='NotoSans'+suffix
    path=cache/(family+'.ttf')
    license=cache/(family+'.OFL.txt')
    name=family+('[wght]' if suffix in ('JP','SC') else '[wdth,wght]')+'.ttf'
    for target,filename in ((path,name),(license,'OFL.txt')):
        if not target.is_file():
            url='https://raw.githubusercontent.com/google/fonts/main/ofl/'+family.lower()+'/'+quote(filename)
            target.write_bytes(urlopen(url,timeout=90).read())
    licenses.append(family+'\n'+license.read_text(encoding='utf8'))
    font=TTFont(path,recalcTimestamp=False)
    used=set(ord(c) for c in source if first<=ord(c)<=last)
    wanted=used-cjk_done if kind in ('jp','sc') else set(range(first,last+1))
    chosen=wanted & set(font.getBestCmap())
    if kind in ('jp','sc'):
        cjk_done.update(chosen)
    if not chosen:continue
    options=subset.Options()
    options.layout_features=['*']
    job=subset.Subsetter(options=options);job.populate(unicodes=chosen);job.subset(font)
    target=root/'vendor'/('noto-'+kind+'.woff2')
    font.flavor='woff2';font.save(target)
    print(target.name,len(chosen),target.stat().st_size)
missed=[c for c in set(source) if 0x3000<=ord(c)<=0x9fff and ord(c) not in cjk_done]
if missed:raise Exception('Missing CJK glyphs: '+''.join(missed))
(root/'vendor'/'noto-script-fonts.OFL.txt').write_text('\n\n'.join(licenses),encoding='utf8')

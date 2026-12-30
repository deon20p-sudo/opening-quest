# Draws the Google Play banner (store/graphics/feature-graphic-1024x500.png).
# The number of openings comes from the app's own data, so it is never out of date.
#   python tools/feature-graphic.py [number-of-openings] [out.png]
import json, os, sys
from PIL import Image, ImageDraw, ImageFont
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
count = sys.argv[1] if len(sys.argv) > 1 else len(json.load(open(f'{root}/web/data/openings.json', encoding='utf8'))['openings'])
out = sys.argv[2] if len(sys.argv) > 2 else f'{root}/store/graphics/feature-graphic-1024x500.png'
W, H = 1024, 500
hero = Image.open(f'{root}/web/img/hero.jpg').convert('RGB')
s = max(W / hero.width, H / hero.height)
hero = hero.resize((int(hero.width * s), int(hero.height * s)), Image.LANCZOS)
hero = hero.crop((hero.width - W, 0, hero.width, H))
# darken the left side for the text
grad = Image.new('L', (W, H)); gd = ImageDraw.Draw(grad)
for i in range(W):
    t = i / W
    gd.line([(i, 0), (i, H)], fill=242 if t < 0.42 else max(0, int(242 * (1 - (t - 0.42) / 0.3))))
img = Image.composite(Image.new('RGB', (W, H), (22, 21, 19)), hero, grad)
d = ImageDraw.Draw(img)
font = lambda name, size: ImageFont.truetype(f'C:/Windows/Fonts/{name}.ttf', size)
text = font('segoeui', 29)
d.text((60, 140), 'Opening Quest', font=font('georgiab', 70), fill=(243, 240, 234))
d.rectangle([60, 232, 150, 236], fill=(224, 115, 31))
d.text((60, 258), f'Learn {count} chess openings.', font=text, fill=(220, 214, 204))
d.text((60, 297), 'Beat 10 levels of bots in each.', font=text, fill=(220, 214, 204))
d.text((60, 366), 'LESSONS  ·  BOTS  ·  GAME ANALYSIS', font=font('segoeuib', 21), fill=(232, 125, 45))
img.save(out)
print(out, count)

# Draws docs/demo.gif from docs/demo.json, the words of the app itself (npm run demo). Needs Pillow and the fonts of Windows.
# It is a drawing and says so ("ilustrasi"): no recording of a screen. A folder as argument also gets every frame at full size.
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
STORY = json.loads((ROOT / 'docs/demo.json').read_text(encoding='utf-8'))
W, H, EDGE = 1080, 1260, 56
PAGE, CARD, TEXT, SOFT, LINE, FIELD = '#fff8ef', '#ffffff', '#2b211b', '#6b5a4e', '#dccbbb', '#8d7866'  # as in style.css
ACCENT, FITS, FITS_BACK, NO, NO_BACK, MINE = '#a8401c', '#17603a', '#e4f3e8', '#9a2d1b', '#fce7e1', '#dcf3d0'
FONTS = Path(r'C:\Windows\Fonts')


def font(size, kind='segoeui'):
    return ImageFont.truetype(str(FONTS / f'{kind}.ttf'), size)


def semi(size):
    return font(size, 'seguisb')


def black(size):
    return font(size, 'seguibl')


class Page:
    def __init__(self, title):
        self.image = Image.new('RGB', (W, H), PAGE)
        self.draw = ImageDraw.Draw(self.image)
        self.y = 200
        self.text(EDGE, 36, 'Dapur PO', black(46), ACCENT)
        self.text(EDGE, 100, title, black(58), TEXT)
        width = self.draw.textlength('ilustrasi', font=semi(32))
        self.box(W - EDGE - width - 44, 42, W - EDGE, 100, CARD, LINE, 29)
        self.text(W - EDGE - width - 22, 48, 'ilustrasi', semi(32), SOFT)
        foot = 'Chat dan angka dapurnya contoh. Jawabannya dari app.'
        self.text((W - self.draw.textlength(foot, font=font(30))) / 2, H - 56, foot, font(30), SOFT)

    def text(self, x, y, words, face, fill):
        assert x + self.draw.textlength(words, font=face) <= W - EDGE + 1, f'too wide: {words}'
        self.draw.text((x, y), words, font=face, fill=fill)

    def box(self, left, top, right, bottom, fill, line, radius=28, width=2):
        assert bottom <= H - 64, f'too low: {bottom}'
        self.draw.rounded_rectangle((left, top, right, bottom), radius, fill=fill, outline=line, width=width)

    def wrap(self, words, face, width):
        lines = ['']
        for word in words.split():
            longer = f'{lines[-1]} {word}'.strip()
            if lines[-1] and self.draw.textlength(longer, font=face) > width:
                lines.append(word)
            else:
                lines[-1] = longer
        return lines

    def bubble(self, words, who, mine=False):
        face = font(44)
        lines = self.wrap(words, face, 780)
        width = max([self.draw.textlength(line, font=face) for line in lines] + [self.draw.textlength(who, font=semi(30))]) + 64
        left = W - EDGE - width if mine else EDGE
        bottom = self.y + 84 + len(lines) * 58
        self.box(left, self.y, left + width, bottom, MINE if mine else CARD, LINE)
        self.text(left + 32, self.y + 14, who, semi(30), ACCENT)
        for index, line in enumerate(lines):
            self.text(left + 32, self.y + 58 + index * 58, line, face, TEXT)
        self.y = bottom + 32

    def answer(self, verdict, lines, fill, colour, bottom):
        self.box(EDGE, self.y, W - EDGE, bottom, fill, colour, 32, 5)
        self.text(EDGE + 36, self.y + 8, verdict, black(100), colour)
        self.y += 156
        for words in lines:
            for line in self.wrap(words, font(42), W - 2 * EDGE - 72):
                self.text(EDGE + 36, self.y, line, font(42), TEXT)
                self.y += 56
            self.y += 12


def chat(shown):
    page = Page('Pembeli nanya di chat')
    page.bubble(STORY['question'], 'Pembeli')
    if shown > 1:
        page.bubble(STORY['reply'], 'Kamu, tinggal tempel', mine=True)
    if shown > 2:
        page.bubble(STORY['agreed'], 'Pembeli')
    return page


def fits(offers):
    page = Page('Ordernya muat nggak?')
    x = EDGE
    for words in STORY['asked']:
        width = page.draw.textlength(words, font=semi(42)) + 52
        page.box(x, page.y, x + width, page.y + 80, CARD, FIELD, 20)
        page.text(x + 26, page.y + 11, words, semi(42), TEXT)
        x += width + 18
    page.y += 116
    if offers is None:
        return page
    refusal = STORY['refusal']
    page.answer(refusal['verdict'], [refusal['why']], NO_BACK, NO, 890)
    if offers:
        page.text(EDGE + 36, page.y + 8, refusal['title'], semi(44), TEXT)
        page.y += 82
    for offer in refusal['offers'][:offers]:
        page.box(EDGE + 36, page.y, W - EDGE - 36, page.y + 84, CARD, FIELD, 22)
        page.text(EDGE + 64, page.y + 12, offer['text'], semi(42), TEXT)
        page.text(W - EDGE - 64 - page.draw.textlength(offer['say'], font=black(42)), page.y + 12, offer['say'], black(42), FITS)
        page.y += 104
    return page


def accepted():
    page = Page('Ordernya muat nggak?')
    answer = STORY['acceptance']
    page.text(EDGE, page.y, answer['order'], semi(46), TEXT)
    page.y += 88
    page.answer(answer['verdict'], [f'{part}.' for part in answer['why'].rstrip('.').split('. ')], FITS_BACK, FITS, 700)
    return page


def shopping():
    page = Page('Belanja apa?')
    page.text(EDGE, page.y - 8, STORY['shopping']['until'], font(40), SOFT)
    page.y += 66
    for line in STORY['shopping']['lines']:
        page.box(EDGE, page.y, W - EDGE, page.y + 124, CARD, LINE, 22)
        page.draw.rounded_rectangle((EDGE + 28, page.y + 40, EDGE + 72, page.y + 84), 8, outline=FIELD, width=4)
        page.text(EDGE + 104, page.y + 8, line['name'], semi(42), TEXT)
        page.text(W - EDGE - 28 - page.draw.textlength(line['buy'], font=semi(42)), page.y + 8, line['buy'], semi(42), ACCENT)
        page.text(EDGE + 104, page.y + 66, line['why'], font(34), SOFT)
        page.y += 138
    page.text(EDGE, page.y + 14, STORY['shopping']['cost'], black(50), TEXT)
    return page


def schedule():
    page = Page('Mulai bikin jam berapa?')
    heading, *rows = [line.strip('*') for line in STORY['schedule'] if line]
    page.text(EDGE, page.y, heading, semi(46), ACCENT)
    page.y += 92
    for row in rows:
        when, what = row.removeprefix('- ').split(' ', 1)
        lines = page.wrap(what, font(42), W - 2 * EDGE - 330)
        high = 44 + len(lines) * 54
        page.box(EDGE, page.y, W - EDGE, page.y + high, CARD, LINE, 22)
        page.text(EDGE + 28, page.y + 20, when, semi(42), SOFT)
        for index, line in enumerate(lines):
            page.text(EDGE + 300, page.y + 20 + index * 54, line, font(42), TEXT)
        page.y += high + 14
    return page


FRAMES = [(chat(1), 1.8), (fits(None), 1.0), (fits(0), 2.0), (fits(1), 0.7), (fits(2), 2.6),
          (chat(2), 3.4), (chat(3), 1.4), (accepted(), 3.0), (shopping(), 3.4), (schedule(), 3.8)]

small = [page.image.resize((W // 2, H // 2), Image.LANCZOS) for page, _ in FRAMES]
small[0].save(ROOT / 'docs/demo.gif', save_all=True, append_images=small[1:], loop=0, optimize=True,
              duration=[int(seconds * 1000) for _, seconds in FRAMES])
print('docs/demo.gif', (ROOT / 'docs/demo.gif').stat().st_size // 1024, 'KB')
if len(sys.argv) > 1:
    for index, (page, _) in enumerate(FRAMES):
        page.image.save(Path(sys.argv[1]) / f'frame-{index}.png')
    sheet = Image.new('RGB', (5 * (W // 2 + 10), 2 * (H // 2 + 10)), '#444444')
    for index, image in enumerate(small):
        sheet.paste(image, (index % 5 * (W // 2 + 10), index // 5 * (H // 2 + 10)))
    sheet.save(Path(sys.argv[1]) / 'sheet.png')

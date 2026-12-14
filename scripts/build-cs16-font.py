"""Add German characters to the local cs16.css font.

Requires fontTools. Run with python3 scripts/build-cs16-font.py.
"""

from pathlib import Path

from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "public/fonts/ArialPixel.ttf"
OUTPUT = ROOT / "public/fonts/ArialPixel-Leetnet.ttf"
PIXEL = 64


def add_glyph(font, name, glyph, metrics):
    font["glyf"][name] = glyph
    font["hmtx"][name] = metrics


def rectangle(pen, x, y):
    pen.moveTo((x, y))
    pen.lineTo((x, y + PIXEL))
    pen.lineTo((x + PIXEL, y + PIXEL))
    pen.lineTo((x + PIXEL, y))
    pen.closePath()


def add_dieresis(font, name, base, dots, height):
    # Align the dots with the same pixel grid as the lowercase i.
    accent = f"{name}.dots"
    pen = TTGlyphPen(None)
    for x in dots:
        rectangle(pen, x, height)
    add_glyph(font, accent, pen.glyph(), (0, 0))

    pen = TTGlyphPen(font.getGlyphSet())
    pen.addComponent(base, (1, 0, 0, 1, 0, 0))
    pen.addComponent(accent, (1, 0, 0, 1, 0, 0))
    add_glyph(font, name, pen.glyph(), font["hmtx"][base])


def add_pixel_glyph(font, name, rows, advance):
    pen = TTGlyphPen(None)
    for row, line in enumerate(rows):
        for column, pixel in enumerate(line):
            if pixel == "#":
                rectangle(pen, column * PIXEL, (len(rows) - row - 1) * PIXEL)
    add_glyph(font, name, pen.glyph(), (advance, 0))


def main():
    font = TTFont(SOURCE, recalcTimestamp=False)
    umlauts = [
        ("Adieresis", "A", (128, 256), 640, "Ä"),
        ("Odieresis", "O", (128, 320), 640, "Ö"),
        ("Udieresis", "U", (128, 256), 640, "Ü"),
        ("adieresis", "a", (64, 256), 512, "ä"),
        ("odieresis", "o", (64, 256), 512, "ö"),
        ("udieresis", "u", (64, 256), 512, "ü"),
    ]
    # The source sets "A" two pixels further right than "E", which reads as a gap ("L AN-Party").
    a = font["glyf"]["A"]
    shift = a.xMin
    a.coordinates.translate((-shift, 0))
    a.recalcBounds(font["glyf"])
    advance, _ = font["hmtx"]["A"]
    font["hmtx"]["A"] = (advance - shift, 0)

    characters = {}
    for name, base, dots, height, character in umlauts:
        add_dieresis(font, name, base, dots, height)
        characters[ord(character)] = name

    add_pixel_glyph(font, "germandbls", [
        ".###..",
        "#...#.",
        "#...#.",
        "#..#..",
        "#.##..",
        "#...#.",
        "#...#.",
        "#...#.",
        "#.##..",
    ], 448)
    add_pixel_glyph(font, "uni1E9E", [
        ".####...",
        "#....#..",
        "#....#..",
        "#...#...",
        "#.###...",
        "#....#..",
        "#....#..",
        "#....#..",
        "#.###...",
    ], 512)
    characters.update({ord("ß"): "germandbls", ord("ẞ"): "uni1E9E"})

    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap.update(characters)

    font.save(OUTPUT)


if __name__ == "__main__":
    main()

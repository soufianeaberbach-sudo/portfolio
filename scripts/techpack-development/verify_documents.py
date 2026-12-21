"""Read-only verification of the final WebP/PDF/reader/cover asset graph.

Does not regenerate artwork. Run from any directory with requirements.txt installed.
"""
from pathlib import Path
import hashlib
import json
import sys
import subprocess
import fitz
from PIL import Image, ImageChops, ImageStat

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / 'public'
REPORTS = ROOT / 'docs/techpack-refinement-2026-10-25'

def read(name):
    return json.loads((REPORTS / name).read_text())

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def url_path(url):
    from urllib.parse import urlsplit
    return PUBLIC / urlsplit(url).path.lstrip('/')

manifest = json.loads((ROOT / 'src/data/techpacks.json').read_text())
assert len(manifest) == len({doc['styleCode'] for doc in manifest}) == len({doc['id'] for doc in manifest}) == 15
for lang in ['en', 'fr', 'es']:
    assert len({doc[lang]['category'] for doc in manifest}) == 15

def verify_webp(path, digest, size, rendered):
    assert sha(path) == digest, path
    with Image.open(path) as im:
        assert im.format == 'WEBP' and im.size == size, path
        # Encoded WebP copies are lossy. Compare pixels to the actual PDF,
        # in addition to matching the exact reviewed asset hashes.
        reference = rendered.resize(size, Image.Resampling.BICUBIC) if size != rendered.size else rendered
        error = max(ImageStat.Stat(ImageChops.difference(im.convert('RGB'), reference)).mean)
        assert error < 5, (path, error)
        return round(error, 3)

checks = []
files = set()
for doc in manifest:
    style = doc['styleCode']
    stem = style + '-' + doc['revision']
    path = PUBLIC / 'techpacks' / (stem + '.pdf')
    cover = PUBLIC / 'techpacks/previews' / (stem + '.webp')
    files.update([path,cover])
    assert sha(path) == doc['pdf']
    with fitz.open(path) as pdf:
        assert len(pdf) == len(doc['pages'])
        assert [title for _, title, _ in pdf.get_toc()] == [row['title'] for row in doc['pages']]
        assert pdf.embfile_count() == 0 and not pdf.needs_pass
        for n, (page, row) in enumerate(zip(pdf,doc['pages']), 1):
            text = page.get_text()
            assert style in text and ('REV ' + doc['revision'][1:]) in text
            assert f'{n:02} / {len(pdf):02}' in text
            assert abs(page.rect.width - 842) < .5 and abs(page.rect.height - 595) < .5
            pix = page.get_pixmap(dpi=300)
            image = Image.frombytes('RGB', (pix.width,pix.height), pix.samples)
            assert image.size == (3508,2481)
            result = dict(style=style, page=n)
            for directory, field, size in [('pages','image',image.size), ('reader','preview',(1600,1132))]:
                asset = PUBLIC / 'techpacks' / directory / stem / f'page-{n:02}.webp'
                files.add(asset)
                result[field] = verify_webp(asset,row[field],size,image)
            if n == 1:
                result['cover'] = verify_webp(cover,doc['cover'],(900,637),image)
            checks.append(result)
assert len(checks) == 136
assert files == {p for p in (PUBLIC/'techpacks').rglob('*') if p.is_file() and 'materials' not in p.parts}

for row in json.loads((PUBLIC / 'techpacks/materials/material-credits.json').read_text()):
    assert sha(url_path(row['url'])) == row['sha256']
    assert row['license'] and row['source'] and row['changes']

# The owner authorized display-copy localization of these three exact PR54
# sources. Preserve the original SHA256 record, prove it matches current main,
# and require the final localized Git blob pinned by the common source receipt.
# Every other foundation file and all fifty WebP/PDF pages remain exact.
localized_pr54 = {
    'src/components/portfolio/GarmentInspection.astro',
    'src/scripts/photo-inspection.ts',
    'src/scripts/menswear-reader.ts',
}
receipt = json.loads((ROOT / 'tests/fixtures/localization-preservation.json').read_text())
assert receipt['parentMain'] == '6a487817cd4a585c5140547aa9b74e2b8c6dac35'
localized_foundations = []
for row in read('pr54-preservation.json'):
    path = row['file']
    if sha(ROOT / path) == row['sha256']:
        continue
    assert path in localized_pr54, 'Unapproved PR54 foundation change: ' + path
    update = (receipt['changes'] | receipt['currentMainChanges'])[path]
    original = subprocess.check_output(['git', 'show', receipt['parentMain'] + ':' + path], cwd=ROOT)
    assert hashlib.sha256(original).hexdigest() == row['sha256'], 'Original foundation proof changed: ' + path
    git_blob = lambda b: hashlib.sha1(('blob ' + str(len(b)) + chr(0)).encode() + b).hexdigest()
    assert git_blob(original) == update['previousMainSHA1'], 'Localization baseline differs: ' + path
    assert git_blob((ROOT / path).read_bytes()) == update['authorizedSHA1'], 'Localized source differs from exact receipt: ' + path
    localized_foundations.append(path)
assert set(localized_foundations) == localized_pr54

sys.path.insert(0, str(ROOT / 'scripts/techpack-development'))
import artwork
open_path_checks = []
for g in [artwork.G[0],artwork.G[1],artwork.G[3],artwork.G[4]]:
    with artwork.shell(g,10)[0] as source:
        page=source[0]
        artwork.FUNCS[9](page,g)
        curves=[p for p in page.get_drawings()
                if p.get('color') and all(abs(a-b)<.001 for a,b in zip(p['color'],artwork.RED))
                and len(p['items'])>=3 and all(item[0]=='l' for item in p['items'])]
        assert curves, 'No curved measurement paths found: '+g['code']
        assert all(not p['closePath'] for p in curves), 'Unintended closing chord: '+g['code']
        open_path_checks.append(dict(style=g['code'],curvedMeasurementPaths=len(curves),
                                     allOpen=True,noClosingChord=True))

print(json.dumps(dict(pdfs=len(manifest), pages=len(checks), readingCopies=len(checks),
                     pr54FoundationFilesPreservedExceptAuthorizedLocalization=True,
                     localizedPR54Sources=localized_foundations,
                     artworkRegenerated=False, pageChecks=checks,
                     sourceMeasurementPaths=open_path_checks), indent=2))

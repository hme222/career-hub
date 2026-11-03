"""Check a resume .docx for layouts an applicant tracking system may not read.

    python3 -I lint_resume.py path/to/resume.docx [more.docx ...]

Also called by build_role_resumes.py after each build. Advice only; exits 1 if
any resume has a "fix" finding. Checks: tables, multiple columns, text boxes,
images and shapes, text in the page header or footer, and whether the contact
line and the usual section headings survive as plain body text.
"""
import sys, os, re
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '.pylib'))
from docx import Document
from docx.oxml.ns import qn

HEADINGS = ('SUMMARY', 'SKILLS', 'EXPERIENCE', 'EDUCATION')


def lint(path):
    """Return a list of (severity, message) for one docx."""
    d = Document(path)
    body = d.element.body
    out = []

    if d.tables:
        out.append(('fix', f'{len(d.tables)} table(s): many systems read table cells out of order. Use plain paragraphs.'))

    for s in d.sections:
        cols = s._sectPr.find(qn('w:cols'))
        if cols is not None and int(cols.get(qn('w:num'), '1')) > 1:
            out.append(('fix', 'Multiple columns: reading order is not guaranteed. Use one column.'))
            break

    if body.findall('.//' + qn('w:txbxContent')):
        out.append(('fix', 'Text box: text inside it is often skipped. Move it into the body.'))

    if body.findall('.//' + qn('w:drawing')) or body.findall('.//' + qn('w:pict')):
        out.append(('fix', 'Image or shape: text inside a graphic cannot be read. Use real text.'))

    for s in d.sections:
        for part, name in ((s.header, 'header'), (s.footer, 'footer')):
            if any(p.text.strip() for p in part.paragraphs):
                out.append(('fix', f'Text in the page {name}: some systems drop it. Keep contact details in the body.'))

    text = '\n'.join(p.text for p in d.paragraphs)
    if not re.search(r'[\w.+-]+@[\w-]+\.[\w.]+', text):
        out.append(('fix', 'No email address found in the body text.'))
    if not re.search(r'\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}', text):
        out.append(('fix', 'No phone number found in the body text.'))
    upper = text.upper()
    for h in HEADINGS:
        if h not in upper:
            out.append(('consider', f'No "{h}" heading found. Standard headings help a system sort your sections.'))
    return out


def report(path):
    findings = lint(path)
    name = os.path.basename(path)
    if not findings:
        print(f'lint ok: {name}')
        return False
    for sev, msg in findings:
        print(f'lint {sev}: {name}: {msg}')
    return any(sev == 'fix' for sev, _ in findings)


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit('Usage: python3 -I lint_resume.py resume.docx [...]')
    sys.exit(1 if any([report(p) for p in sys.argv[1:]]) else 0)

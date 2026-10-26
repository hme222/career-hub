import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '.pylib'))
from docx import Document
from docx.shared import Pt, Inches, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

def base(size):
    d = Document()
    s = d.sections[0]
    s.left_margin = s.right_margin = Inches(0.8)
    s.top_margin = s.bottom_margin = Inches(0.6)
    st = d.styles['Normal']
    st.font.name = 'Arial'; st.font.size = Pt(size)
    st.element.rPr.rFonts.set(qn('w:eastAsia'), 'Arial')
    st.paragraph_format.space_after = Pt(0)
    return d

def para(d, text='', bold=False, size=None, align=None, after=0, before=0, italic=False):
    p = d.add_paragraph()
    p.paragraph_format.space_after = Pt(after); p.paragraph_format.space_before = Pt(before)
    if align: p.alignment = align
    if text:
        r = p.add_run(text); r.bold = bold; r.italic = italic
        if size: r.font.size = Pt(size)
    return p

def heading(d, text):
    p = para(d, text.upper(), bold=True, size=10.5, before=8, after=3)
    pPr = p._p.get_or_add_pPr()
    b = OxmlElement('w:pBdr'); bt = OxmlElement('w:bottom')
    for k, v in (('val','single'),('sz','6'),('space','1'),('color','444444')): bt.set(qn('w:'+k), v)
    b.append(bt); pPr.append(b)

def bullet(d, text):
    p = d.add_paragraph(style='List Bullet')
    p.paragraph_format.space_after = Pt(1)
    p.paragraph_format.left_indent = Inches(0.25)
    p.add_run(text)
    return p

def role(d, left, right):
    p = para(d, before=5)
    p.paragraph_format.tab_stops.add_tab_stop(Inches(7.2), alignment=2)
    r = p.add_run(left); r.bold = True
    p.add_run('\t' + right)




DL = '/Users/hills_mac/Downloads/'
# ---------- Resume (one page)
d = base(10)
d.sections[0].top_margin = d.sections[0].bottom_margin = Inches(0.5)
d.sections[0].left_margin = d.sections[0].right_margin = Inches(0.7)
para(d, 'HILLARY ESPOSITO', bold=True, size=18, align=WD_ALIGN_PARAGRAPH.CENTER)
para(d, 'HEALTHCARE PRODUCT DESIGNER | UX RESEARCH, PROTOTYPING & SERVICE DESIGN', bold=True, size=10, align=WD_ALIGN_PARAGRAPH.CENTER, after=1)
para(d, 'New York City | 908-616-2712 | espositohillary@gmail.com | hillaryesposito.org | linkedin.com/in/hillaryesposito', size=9, align=WD_ALIGN_PARAGRAPH.CENTER)
heading(d, 'Professional Summary')
para(d, 'Healthcare product designer who designs the workflow before the screen, prototypes early, and explains the reasoning behind each decision. Six years at Memorial Sloan Kettering and 13+ years of Army leadership taught me to work directly with stakeholders and keep returning with evidence. Bilingual English/Spanish.')
heading(d, 'Core Skills')
p = para(d); p.add_run('Design & research: ').bold = True
p.add_run('digital product design, UX and UI, user flows, prototyping, design systems, usability testing, interviews, surveys, personas, journey maps, service blueprints, accessibility (WCAG 2.2 AA, VoiceOver)')
p = para(d, before=1); p.add_run('Tools: ').bold = True
p.add_run('Figma, FigJam, Mural, UserTesting, Storybook, Next.js (AI-assisted builds), Jira, Confluence, Epic workflows, HIPAA')
heading(d, 'Selected Projects')
role(d, 'Selected Participant | Yummy Labs Design Sprint with Knowunity', 'Sep 2026 - Oct 2026')
bullet(d, 'Designed "Say It Back," a voice-in, text-out recall feature, against the brief\'s 25% activation and 70% completion targets. Mapped a 39-screen Figma flow and directed an AI-assisted build of a 43-route Next.js prototype with a Storybook catalog. Earned the Yummy Labs badge; reviewed by Knowunity. Recall mocked; not shipped.')
role(d, 'Founder, Product Designer, Researcher | Grove Plant Care App', '2025 - Present')
bullet(d, 'A competitive analysis, five-user test, and 37-person survey narrowed 12 features to 3. Built personas and a journey map; redesign in progress.')
role(d, 'Participant | NYPL Built for NYC AI Hackathon (accessibility)', 'Aug 2026')
bullet(d, 'With one teammate, built a prototype that checks subway access by platform and direction from MTA and NYC Open Data. Led product strategy and data logic; designed for WCAG 2.2 AA and VoiceOver. Found 22,937 of 77,236 scheduled trips carry a return-trip hazard.')
role(d, 'UX Researcher | Independent Healthcare UX Study (self-directed)', '2026 - Present')
bullet(d, 'Interviewed six healthcare stakeholders on how care stalls waiting for approval. Built a Figma journey map with a confidence rating on each finding. No PHI collected. Hypothesis: staff and patients cannot see who owns the next step.')
heading(d, 'Professional Experience')
role(d, 'Training Facilitator (retitled Trainer I Specialist) | Memorial Sloan Kettering Cancer Center', '2022 - 2024')
bullet(d, 'Rewrote CPR certification material in plain language; the department certified a month before the original deadline instead of taking a four-month extension.')
bullet(d, 'Rebuilt the Epic, HIPAA, and compliance learning tracks with the design team and product managers; usability-tested them with different learner cohorts.')
role(d, 'Administrative Assistant / Office Coordinator | Memorial Sloan Kettering Cancer Center', '2018 - 2022')
bullet(d, 'Mapped a four-department paper filing detour in a service blueprint and made the case for a digital queue (six steps became five). IT first deprioritized it, so I kept returning with evidence. IT and UX built it after I changed roles; I later trained staff on it.')
role(d, 'Commissioned Officer, Medical Logistics & Company Leadership (Part-Time) | NJ Army National Guard', '2013 - Jan 2026')
bullet(d, 'Deployed to Iraq in 2024. Introduced digital tracking across seven aid stations in three countries, taking medical resupply from 1-2 months to 1-2 weeks. Directed logistics for 5,000+ soldiers and $2M in supplies.')
heading(d, 'Education and Credentials')
p = para(d); p.add_run('Education: ').bold = True
p.add_run('MHA with honors (2019) and BS Public Health (2017), Rutgers University; AS, Valley Forge Military College (2014)')
p = para(d, before=1); p.add_run('Credentials: ').bold = True
p.add_run('Google UX Design; Lean Six Sigma Green Belt; Noble Desktop full-time bootcamps in Software Engineering, UX Design, and Data Analytics (2025-2026)')
d.save(DL + 'Hillary_Esposito_Accenture_Work_and_Co_Designer_Resume.docx')

# ---------- Cover letter
d = base(11)
sec = d.sections[0]
sec.left_margin = sec.right_margin = Inches(1.0)
sec.top_margin = Inches(0.7); sec.bottom_margin = Inches(0.7)
para(d, 'HILLARY ESPOSITO', bold=True, size=18, align=WD_ALIGN_PARAGRAPH.CENTER)
para(d, 'HEALTHCARE PRODUCT DESIGNER | UX RESEARCH, PROTOTYPING & SERVICE DESIGN', bold=True, size=9.5, align=WD_ALIGN_PARAGRAPH.CENTER, after=2)
lh = para(d, 'New York City | 908-616-2712 | espositohillary@gmail.com | hillaryesposito.org | linkedin.com/in/hillaryesposito', size=8.5, align=WD_ALIGN_PARAGRAPH.CENTER, after=14)
pPr = lh._p.get_or_add_pPr()
b = OxmlElement('w:pBdr'); bt = OxmlElement('w:bottom')
for k, v in (('val','single'),('sz','6'),('space','6'),('color','444444')): bt.set(qn('w:'+k), v)
b.append(bt); pPr.append(b)
para(d, 'October 20, 2026', after=10)
para(d, 'Re: Designer, Digital Product Design Senior Analyst (Job No. R00361731), Work & Co', bold=True, after=10)
para(d, 'Dear Work & Co Hiring Team,', after=8)
paras = [
"The MTA is a Work & Co client, and this August I spent a hackathon inside its open data. With one teammate I built an accessibility-first subway planner, and it found that 22,937 of 77,236 scheduled trips carry a return-trip hazard. The question behind it was simple: can a rider know, rather than guess, whether the trip home is accessible? That is the kind of problem I look for, and it is why I'm applying for the Digital Product Design Senior Analyst role.",
"My depth is healthcare. For six years at Memorial Sloan Kettering I worked inside workflows that reach 21,000+ clinicians and staff. I mapped a four-department paper filing detour in a service blueprint and made the case for a digital queue to IT and UX: six steps became five, and one department left the loop. IT first deprioritized it, so I kept coming back with evidence. They built it after I changed roles, and I trained staff on it.",
"I design the workflow before the screen, then prototype to find the next test. For Grove, a plant care app, a five-user test and a 37-person survey narrowed twelve features to three. For Knowunity's design sprint I designed a voice-in, text-out recall flow where the student's own words are the proof, and I directed an AI-assisted build of a 43-route Next.js prototype from my specs. My case study says what is mocked and what no student has tested yet.",
"Healthcare is where I would start, but the discipline carries: high-stakes systems, many owners, and people who need to know what happens next. My own research keeps landing on that last point. Six healthcare interviews point to one hypothesis, that staff and patients cannot see who owns the next step. Before design I led medical logistics across seven aid stations in three countries, so I am used to working directly with the people who own a decision.",
"My work is at hillaryesposito.org. I live in New York City and can work from 120 Wall Street. I would welcome a conversation about which of your projects I could help with first.",
]
for t in paras:
    bp = para(d, t, after=8)
    bp.paragraph_format.line_spacing = 1.12
para(d, 'Sincerely,', before=4, after=18)
para(d, 'Hillary Esposito', bold=True)
d.save(DL + 'Hillary_Esposito_Accenture_Work_and_Co_Designer_Cover_Letter.docx')

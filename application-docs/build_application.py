import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '.pylib'))
from docx import Document
from docx.shared import Pt, Inches, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
import json

# Name and contact line come from the career hub profile (standard-tier facts only).
# Refresh with: npm run export-facts   (from the career-hub folder)
FACTS_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '.data', 'profile-facts.json')
try:
    with open(FACTS_PATH) as f:
        FACTS = json.load(f)
except FileNotFoundError:
    sys.exit('Missing .data/profile-facts.json. From the career-hub folder run: npm run export-facts')

def bare(url):
    return url.replace('https://', '').replace('http://', '')

NAME = FACTS['fullName'].upper()
CONTACT = ' | '.join([FACTS['city'], FACTS['phone'], FACTS['email'], bare(FACTS['portfolioUrl']), bare(FACTS['linkedinUrl'])])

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
d = base(9)
d.sections[0].top_margin = d.sections[0].bottom_margin = Inches(0.4)
d.sections[0].left_margin = d.sections[0].right_margin = Inches(0.65)
para(d, NAME, bold=True, size=18, align=WD_ALIGN_PARAGRAPH.CENTER)
para(d, 'DIGITAL PRODUCT DESIGNER | HEALTHCARE UX RESEARCH & SERVICE DESIGN', bold=True, size=10, align=WD_ALIGN_PARAGRAPH.CENTER, after=1)
para(d, CONTACT, size=8.5, align=WD_ALIGN_PARAGRAPH.CENTER)
heading(d, 'Professional Summary')
para(d, 'Digital Product Designer with six years at Memorial Sloan Kettering and 13+ years of Army service. I apply human-centered design to how care work actually gets done: find where it stalls and test fixes with the staff doing it and the stakeholders who own them. My work spans 21,000+ MSK staff and seven aid stations in three countries. Professional proficiency in Spanish.')
heading(d, 'Core Skills')
p = para(d); p.add_run('Research & service design: ').bold = True
p.add_run('user research (qualitative and quantitative), interviews, usability testing, surveys, competitor research, service blueprints, journey maps and touchpoints, personas, design systems and processes, human-centered design, accessibility (WCAG 2.2 AA, VoiceOver)')
p = para(d, before=1); p.add_run('Tools & healthcare: ').bold = True
p.add_run('Figma, FigJam, Mural, UserTesting, Jira, Confluence, Epic (instructor and end-user workflows), EMR workflows, HIPAA, Lean Six Sigma, React')
heading(d, 'Relevant Experience')
role(d, 'Training Facilitator | Memorial Sloan Kettering Cancer Center', '2022 - 2024')
bullet(d, 'On the Training and Compliance Team (role later retitled Trainer I Specialist), rewrote CPR certification material in plain language. The deadline was headed for a four-month extension; the department certified a month before the original deadline instead (owner-reported).')
bullet(d, 'Rebuilt the learning tracks for Epic, HIPAA, and compliance with the design team and product managers, using Mural, Jira, and Confluence. Usability-tested them with different learner cohorts and adapted a 1-3 week program to their skills.')
role(d, 'Administrative Assistant / Office Coordinator | Memorial Sloan Kettering Cancer Center', '2018 - 2022')
bullet(d, 'Applied service design to a four-department paper filing detour: mapped it in a blueprint and pitched a digital filing queue to leadership, product managers, IT, and UX. IT first deprioritized it, so I kept returning with evidence. IT and UX built it after I changed roles; I later trained staff on it.')
role(d, 'UX Researcher | Independent Healthcare UX Study (self-directed)', '2026 - Present')
bullet(d, 'Interviewed six healthcare stakeholders, providers and staff, (patient financial services, revenue operations, orthopedics, utilization review, psychiatry, health-plan member services) on how care stalls waiting for approval. One also spoke as a patient. No PHI collected; participants anonymized.')
bullet(d, 'Built a journey map in Figma and gave each finding a confidence rating. Used UserTesting for sessions and FigJam for synthesis. Working hypothesis: staff and patients cannot see who owns the next step. Wrote a large-hospital AI market scan.')
heading(d, 'Projects')
role(d, 'Participant | NYPL Built for NYC AI Hackathon (accessibility)', 'Aug 2026')
bullet(d, 'With one teammate, built a prototype that checks subway access by platform and direction from MTA and NYC Open Data. I led product strategy, data logic, and AI-assisted prototyping; designed with WCAG 2.2 AA and VoiceOver use in mind. Found 22,937 of 77,236 scheduled trips carry a return-trip hazard.')
role(d, 'Founder, Product Designer, Researcher | Grove Plant Care App', '2025 - Present')
bullet(d, 'A competitive analysis, a five-user test of the original prototype, and a 34-person survey narrowed 11 features to 3. Built personas and a journey map; accessibility priorities set around WCAG 2.2 AA and VoiceOver. Redesign in progress.')
role(d, 'Selected Participant | Yummy Labs Design Sprint with Knowunity (startup)', 'Sep 2026 - Oct 2026')
bullet(d, 'Designed "Say It Back," voice-in, text-out active recall, against the brief\'s targets of 25% activation and 70% completion. Studied the live beta and four speaking apps, built personas, mapped a 39-screen Figma flow, and directed an AI-assisted build of a 43-route prototype with a Storybook component catalog. Earned the Yummy Labs Design Sprint Badge; reviewed by Knowunity. Recall mocked; not shipped.')
heading(d, 'Military Experience')
role(d, 'Commissioned Officer, Medical Logistics & Company Leadership | NJ Army National Guard', '2013 - Jan 2026')
bullet(d, 'Introduced digital tracking across seven aid stations in three countries, cutting medical resupply time 85% (owner-reported). Directed logistics for 5,000+ soldiers and $2M in supplies.')
heading(d, 'Education and Credentials')
p = para(d); p.add_run('Education: ').bold = True
p.add_run('MHA with honors and BS Public Health, Rutgers University; AS, Valley Forge Military College')
p = para(d, before=1); p.add_run('Credentials: ').bold = True
p.add_run('Google UX Design; Lean Six Sigma Green Belt; Noble Desktop UX/Data/Software Engineering (full-time, post-deployment)')
d.save(DL + 'Hillary_Esposito_Mount_Sinai_Digital_Product_Designer_Resume.docx')

# ---------- Cover letter
d = base(11)
sec = d.sections[0]
sec.left_margin = sec.right_margin = Inches(1.0)
sec.top_margin = Inches(0.7); sec.bottom_margin = Inches(0.7)
para(d, NAME, bold=True, size=18, align=WD_ALIGN_PARAGRAPH.CENTER)
para(d, 'DIGITAL PRODUCT DESIGNER | HEALTHCARE UX RESEARCH & SERVICE DESIGN', bold=True, size=9.5, align=WD_ALIGN_PARAGRAPH.CENTER, after=2)
lh = para(d, CONTACT, size=8.5, align=WD_ALIGN_PARAGRAPH.CENTER, after=14)
pPr = lh._p.get_or_add_pPr()
b = OxmlElement('w:pBdr'); bt = OxmlElement('w:bottom')
for k, v in (('val','single'),('sz','6'),('space','6'),('color','444444')): bt.set(qn('w:'+k), v)
b.append(bt); pPr.append(b)
para(d, 'October 14, 2026', after=10)
para(d, 'Re: Digital Product Designer, Digital and Technology Partners (Onsite/Hybrid)', bold=True, after=10)
para(d, 'Dear Mount Sinai Digital and Technology Partners Hiring Team,', after=8)
paras = [
"MyMountSinai runs on Epic, and at Memorial Sloan Kettering I trained staff on Epic, so I know how people meet a vendor system. That is why I'm applying for the Digital Product Designer role. I also want to make a difference for the community through digital products, and Mount Sinai's scale and commitment to quality are where I'd like to do it. I bring six years at a cancer center and professional proficiency in Spanish.",
"At MSK, I mapped a four-department paper filing detour in a service blueprint and pitched a digital filing queue to IT and UX. IT first deprioritized it as not worth the effort, so I kept bringing evidence back. IT and UX built it after I changed roles. As a Training Facilitator on the Training and Compliance Team, I rewrote CPR certification material in plain language. The deadline was headed for an extension; the department finished a month before the original deadline. I also rebuilt the learning tracks for Epic, HIPAA, and compliance with the design team, testing them with different learner cohorts.",
"My current project is a self-directed healthcare UX study, UX Woman. I've interviewed six healthcare professionals about what happens when care waits on an approval. A pattern keeps recurring: staff and patients can't see who owns the next step. I'm treating that as a hypothesis and reconstructing real cases before I design anything.",
"At the NYPL Built for NYC AI hackathon I helped build an accessibility-first subway planner, and I was also selected for a Yummy Labs design sprint with the startup Knowunity. I use AI-assisted tools to prototype quickly, and I treat their output as a hypothesis to test.",
"The MSK and UX Woman case studies at hillaryesposito.org show the work in detail. I live in New York City and can work at 150 E 42nd Street on the hybrid schedule. I'd like to talk about which of your patient, provider, or staff workflows to look at first.",
]
for t in paras:
    bp = para(d, t, after=8)
    bp.paragraph_format.line_spacing = 1.12
para(d, 'Sincerely,', before=4, after=18)
para(d, 'Hillary Esposito', bold=True)
d.save(DL + 'Hillary_Esposito_Mount_Sinai_Digital_Product_Designer_Cover_Letter.docx')

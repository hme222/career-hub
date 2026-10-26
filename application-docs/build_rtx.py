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
d = base(9)
d.sections[0].top_margin = d.sections[0].bottom_margin = Inches(0.45)
d.sections[0].left_margin = d.sections[0].right_margin = Inches(0.7)
para(d, 'HILLARY ESPOSITO', bold=True, size=18, align=WD_ALIGN_PARAGRAPH.CENTER)
para(d, 'LOGISTICS PLANNING | SUPPLY FORECASTING, PRODUCT DISCOVERY & AI-ASSISTED PROTOTYPING', bold=True, size=10, align=WD_ALIGN_PARAGRAPH.CENTER, after=1)
para(d, 'New York City (remote) | 908-616-2712 | espositohillary@gmail.com | hillaryesposito.org | linkedin.com/in/hillaryesposito', size=8.5, align=WD_ALIGN_PARAGRAPH.CENTER)
heading(d, 'Professional Summary')
para(d, 'Medical logistics officer (part-time, 13+ years) and former Memorial Sloan Kettering staff member (six years) who takes a service from diagnosis to rollout. On deployment I led a team of five, forecast supply needs in Excel, and met our KPIs with no shortages for soldiers. At MSK I developed roadmaps and user stories for the learning tracks and built the budget case for a digital workflow that IT later built. MHA with honors, Lean Six Sigma Green Belt.')
heading(d, 'Core Skills')
p = para(d); p.add_run('Planning & analytics: ').bold = True
p.add_run('supply forecasting (burn rate), logistics planning, KPIs, Excel dashboards (current stats vs. future expenditure), budget proposals, prioritization under schedule pressure, order tracking, open-data analysis')
p = para(d, before=1); p.add_run('Product: ').bold = True
p.add_run('discovery and user interviews, roadmaps and user stories, lifecycle planning, workflow mapping and service blueprints, usability and prototype testing, Agile workshops, AI-assisted prototyping, stakeholder alignment, working with product managers and engineers')
p = para(d, before=1); p.add_run('Tools: ').bold = True
p.add_run('Excel, Jira, Confluence, Figma, FigJam, Mural, UserTesting, Next.js (AI-assisted builds), Epic workflows, HIPAA')
heading(d, 'Professional Experience')
role(d, 'Commissioned Officer, Medical Logistics & Company Leadership (Part-Time) | NJ Army National Guard', '2013 - Jan 2026')
bullet(d, 'As relocation lead with a team of five, recommended a $2M warehouse relocation for seven aid stations in three countries; first- and second-line leaders approved it. Phased the move from most essential to least and split personnel so no station went unsupplied, with cold chain deliveries due inside 48 hours. Medical resupply fell from 1-2 months to 1-2 weeks, an 85% cut.')
bullet(d, 'Built and maintained an Excel dashboard (Iraq, 2024) that pulled data from different locations and compared current stats with future expenditure. Forecast supply needs with a burn-rate calculation and projections from months of data, order frequency, and internal resupply. Met deployment KPIs with no shortages for soldiers. Supported 5,000+ soldiers by directing the supply chain.')
bullet(d, 'As service lead, took a supply-request problem from diagnosis to rollout: replaced seven request formats with one shared protocol and shared order status, and trained each site, so stations stopped over-ordering and running out.')
role(d, 'Administrative Assistant / Office Coordinator | Memorial Sloan Kettering Cancer Center', '2018 - 2022')
bullet(d, 'Championed a digital filing queue. Mapped a four-department paper filing detour in a service blueprint (six steps became five) and pitched a digital queue to leadership, product managers, IT, and UX. Built the budget for the proposal and projected ~$1M/year in paper savings. IT first deprioritized it, so I kept returning with evidence; IT and UX built it after I changed roles.')
role(d, 'Training Facilitator (retitled Trainer I Specialist) | Memorial Sloan Kettering Cancer Center', '2022 - 2024')
bullet(d, 'Rebuilt the Epic, HIPAA, and compliance learning tracks for 21,000+ MSK staff with the design team and product managers in Jira and Confluence. Developed roadmaps and user stories using lifecycles, usability-tested the tracks with different learner cohorts, worked with engineers, and took part in Agile workshops.')
heading(d, 'Selected Project')
role(d, 'Participant | NYPL Built for NYC AI Hackathon', 'Aug 2026')
bullet(d, 'With one teammate, built a prototype from MTA and NYC Open Data that checks subway access by platform and direction. I led product strategy and data logic and used AI-assisted tools. Found that 22,937 of 77,236 scheduled trips carry a return-trip hazard.')
heading(d, 'Education and Credentials')
p = para(d); p.add_run('Education: ').bold = True
p.add_run('MHA with honors (2019) and BS Public Health (2017), Rutgers University; AS, Valley Forge Military College (2014)')
p = para(d, before=1); p.add_run('Credentials: ').bold = True
p.add_run('Lean Six Sigma Green Belt; Google UX Design; Noble Desktop full-time bootcamps in Data Analytics, Software Engineering, and UX Design (2025-2026)')
para(d, 'Army and MSK results are from my own records and were not independently measured; the $1M figure is a projection.', italic=True, size=8, before=4)
d.save(DL + 'Hillary_Esposito_RTX_Pratt_Whitney_Product_Management_Resume.docx')

# ---------- Cover letter
d = base(11)
sec = d.sections[0]
sec.left_margin = sec.right_margin = Inches(1.0)
sec.top_margin = Inches(0.7); sec.bottom_margin = Inches(0.7)
para(d, 'HILLARY ESPOSITO', bold=True, size=18, align=WD_ALIGN_PARAGRAPH.CENTER)
para(d, 'LOGISTICS PLANNING | DATA-DRIVEN PRODUCT DISCOVERY & AI-ASSISTED PROTOTYPING', bold=True, size=9.5, align=WD_ALIGN_PARAGRAPH.CENTER, after=2)
lh = para(d, 'New York City (remote) | 908-616-2712 | espositohillary@gmail.com | hillaryesposito.org | linkedin.com/in/hillaryesposito', size=8.5, align=WD_ALIGN_PARAGRAPH.CENTER, after=14)
pPr = lh._p.get_or_add_pPr()
b = OxmlElement('w:pBdr'); bt = OxmlElement('w:bottom')
for k, v in (('val','single'),('sz','6'),('space','6'),('color','444444')): bt.set(qn('w:'+k), v)
b.append(bt); pPr.append(b)
para(d, 'October 20, 2026', after=10)
para(d, 'Re: DT Senior Manager, Product Management (Remote), Pratt & Whitney', bold=True, after=10)
para(d, 'Dear Pratt & Whitney Digital Technology Hiring Team,', after=8)
paras = [
"For 13 years I worked on the Army side of the supply chain, and I want to build, for the military customer, the visibility I had to build by hand. The Pratt & Whitney Digital Technology team builds the platforms behind financial forecasting, maintenance and logistics planning, and operational decision support for Commercial Engines Finance and Military Programs. A referral brought this Senior Manager role to my attention, and it fits how I work: put current status next to the plan, so the people deciding can act on it.",
"On my 2024 Iraq deployment I led a team of five and supported 5,000+ soldiers by directing the medical supply chain. I recommended moving a $2M warehouse forward to serve seven aid stations in three countries, and my first- and second-line leaders approved it. Prioritizing was the hard part: I phased the move from most essential to least, with cold chain deliveries due inside 48 hours. Resupply fell from one to two months to one to two weeks, and we met our KPIs.",
"The forecast behind it was an Excel dashboard that pulled data from different locations and projected needs from a burn rate, months of data, order frequency, and internal resupply. Soldiers had no shortages. In my experience, forecasts fail less on the number than on whether the person acting can see current status beside the plan. That is why I replaced seven request formats with one protocol and shared order status, and trained each site on it.",
"At Memorial Sloan Kettering I did the same work in software settings. As Training Facilitator I developed roadmaps and user stories using lifecycles, and I worked with engineers and took part in Agile workshops. As an Administrative Assistant I carried a digital filing queue from blueprint to budget to pitch. IT first deprioritized it, so I kept returning with evidence, and they built it after I changed roles.",
"This year I used AI-assisted tools for data exploration, workflow mapping, and rapid prototyping, backed by a full-time Software Engineering bootcamp. At the NYPL Built for NYC AI hackathon I led product strategy and data logic on a subway accessibility prototype and found that 22,937 of 77,236 scheduled trips carry a return-trip hazard.",
"In my first 90 days I would learn who uses each product and what decision it supports, and ask where people keep a side spreadsheet because they do not trust the platform. I hold an MHA with honors and a Lean Six Sigma Green Belt, and my work is at hillaryesposito.org. I would welcome a conversation.",
]
for t in paras:
    bp = para(d, t, after=8)
    bp.paragraph_format.line_spacing = 1.1
para(d, 'Sincerely,', before=4, after=18)
para(d, 'Hillary Esposito', bold=True)
d.save(DL + 'Hillary_Esposito_RTX_Pratt_Whitney_Product_Management_Cover_Letter.docx')

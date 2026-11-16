"""One tailored resume per job ID, edited in place.

Edit the role's entry in ROLES below, then run:
    python3 -I build_role_resumes.py            # rebuild every role
    python3 -I build_role_resumes.py 782373     # rebuild one role

Each role writes ONE file named by its job ID, so a rebuild overwrites it.
Never add a second entry for a job ID and never add a version suffix.
The Mount Sinai resume stays in build_application.py.
Every claim here must come from BASE or the owner's profile; no new facts.
"""
import sys, os, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '.pylib'))
from docx import Document
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lint_resume import report as lint_report

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.environ.get('RESUME_OUT_DIR', '/Users/hills_mac/Downloads/')

try:
    with open(os.path.join(HERE, '..', '.data', 'profile-facts.json')) as f:
        FACTS = json.load(f)
except FileNotFoundError:
    sys.exit('Missing .data/profile-facts.json. From the career-hub folder run: npm run export-facts')

def bare(url):
    return url.replace('https://', '').replace('http://', '')

NAME = FACTS['fullName'].upper()
CONTACT = ' | '.join([FACTS['city'], FACTS['phone'], FACTS['email'], bare(FACTS['portfolioUrl']), bare(FACTS['linkedinUrl'])])

# ---------------------------------------------------------------- shared facts
BASE = {
    'headline': 'DIGITAL PRODUCT DESIGNER | HEALTHCARE UX RESEARCH & SERVICE DESIGN',
    'summary': 'Digital Product Designer with six years at Memorial Sloan Kettering and 13+ years of Army service. I apply human-centered design to how care work actually gets done: find where it stalls and test fixes with the staff doing it and the stakeholders who own them. My work spans 21,000+ MSK staff and seven aid stations in three countries. Professional proficiency in Spanish.',
    'skills_research': 'user research (qualitative and quantitative), interviews, usability testing, surveys, competitor research, service blueprints, journey maps and touchpoints, personas, design systems and processes, human-centered design, accessibility (WCAG 2.2 AA, VoiceOver)',
    'skills_tools': 'Figma, FigJam, Mural, UserTesting, Jira, Confluence, Epic (instructor and end-user workflows), EMR workflows, HIPAA, Lean Six Sigma, React',
    'training': [
        'On the Training and Compliance Team (role later retitled Trainer I Specialist), rewrote CPR certification material in plain language. The deadline was headed for a four-month extension; the department certified a month before the original deadline instead.',
        'Rebuilt the learning tracks for Epic, HIPAA, and compliance with the design team and product managers, using Mural, Jira, and Confluence. Usability-tested them with different learner cohorts and adapted a 1-3 week program to their skills.',
    ],
    'admin': [
        'Applied service design to a four-department paper filing detour: mapped it in a blueprint and pitched a digital filing queue to leadership, product managers, IT, and UX. IT first deprioritized it, so I kept returning with evidence. IT and UX built it after I changed roles; I later trained staff on it.',
    ],
    'study': [
        'Interviewed six healthcare stakeholders, providers and staff, (patient financial services, revenue operations, orthopedics, utilization review, psychiatry, health-plan member services) on how care stalls waiting for approval. One also spoke as a patient. No PHI collected; participants anonymized.',
        'Built a journey map in Figma and gave each finding a confidence rating. Used UserTesting for sessions and FigJam for synthesis. Working hypothesis: staff and patients cannot see who owns the next step. Wrote a large-hospital AI market scan.',
    ],
    'hackathon': 'With one teammate, built a prototype that checks subway access by platform and direction from MTA and NYC Open Data. I led product strategy, data logic, and AI-assisted prototyping; designed with WCAG 2.2 AA and VoiceOver use in mind. Found 22,937 of 77,236 scheduled trips carry a return-trip hazard.',
    'grove': 'A competitive analysis, a five-user test of the original prototype, and a 34-person survey narrowed 11 features to 3. Built personas and a journey map; accessibility priorities set around WCAG 2.2 AA and VoiceOver. Redesign in progress.',
    'knowunity': 'Designed "Say It Back," voice-in, text-out active recall, against the brief\'s targets of 25% activation and 70% completion. Studied the live beta and four speaking apps, built personas, mapped a 39-screen Figma flow, and directed an AI-assisted build of a 43-route prototype with a Storybook component catalog. Earned the Yummy Labs Design Sprint Badge; reviewed by Knowunity. Concept and prototype only; not shipped.',
    'military': 'Introduced digital tracking across seven aid stations in three countries, cutting medical resupply time 85%. Directed logistics for 5,000+ soldiers and $2M in supplies.',
    'education': 'MHA with honors and BS Public Health, Rutgers University; AS, Valley Forge Military College',
    'credentials': 'Google UX Design; Lean Six Sigma Green Belt; Noble Desktop UX/Data/Software Engineering (full-time, post-deployment)',
    'order': ['experience', 'study', 'projects', 'military', 'education'],
}

# ----------------------------------------------------------------------- roles
# Only the fields listed under 'override' differ from BASE.
ROLES = {
    '782373': {
        'file': 'Hillary_Esposito_OTI_Senior_Product_Designer_782373_Resume.docx',
        'note': 'NYC Office of Technology and Innovation, Senior Product Designer (Brooklyn)',
        'override': {
            'summary': 'Digital Product Designer with six years at Memorial Sloan Kettering and 13+ years of Army service. I take work from user research through content and interface design to a tested prototype: find where a service stalls, turn complex rules into plain language, and test fixes with the people who use them. My work spans 21,000+ MSK staff and seven aid stations in three countries. Professional proficiency in Spanish.',
            'skills_research': 'user research (qualitative and quantitative), interviews, usability testing, surveys, competitor research, service blueprints, journey maps and touchpoints, personas, plain-language content design, design systems and processes, human-centered design, accessibility (WCAG 2.2 AA, VoiceOver)',
            'skills_tools': 'Figma, FigJam, Storybook, Mural, UserTesting, Jira, Confluence, Epic (instructor and end-user workflows), EMR workflows, HIPAA, Lean Six Sigma, React',
        },
    },
    '806186': {
        'file': 'Hillary_Esposito_OTI_Senior_Product_Design_Fellow_806186_Resume.docx',
        'note': 'NYC Office of Technology and Innovation, Senior Product Design Fellow (Brooklyn, 18-month grant)',
        'override': {
            'summary': 'Digital Product Designer with six years at Memorial Sloan Kettering and 13+ years of Army service. I take work from user research through content and interface design to a tested prototype: find where a service stalls, turn complex rules into plain language, and test fixes with the people who use them. My work spans 21,000+ MSK staff and seven aid stations in three countries. Professional proficiency in Spanish.',
            'skills_research': 'user research (qualitative and quantitative), interviews, usability testing, surveys, competitor research, service blueprints, journey maps and touchpoints, personas, plain-language content design, design systems and processes, human-centered design, accessibility (WCAG 2.2 AA, VoiceOver)',
            'skills_tools': 'Figma, FigJam, Storybook, Mural, UserTesting, Jira, Confluence, Epic (instructor and end-user workflows), EMR workflows, HIPAA, Lean Six Sigma, React',
        },
    },
    '5397654008': {
        'file': 'Hillary_Esposito_Anthropic_Product_Designer_Claude_Developer_Platform_5397654008_Resume.docx',
        'note': 'Anthropic, Product Designer, Claude Developer Platform (Greenhouse job 5397654008)',
        'override': {
            'headline': 'PRODUCT DESIGNER | COMPLEX WORKFLOWS, AI-ASSISTED PROTOTYPING & ACCESSIBILITY',
            'summary': 'Product designer for complex workflows, with six years at Memorial Sloan Kettering and 13+ years of Army service. I research where a system stalls, then prototype the fix in Figma, Figma Make, and Claude Code, and I direct AI-assisted builds with component catalogs. My work spans 21,000+ MSK staff and seven aid stations in three countries. Professional proficiency in Spanish.',
            'skills_research': 'user research (qualitative and quantitative), usability testing, interviews, surveys, journey maps, service blueprints, personas, competitor research, prototypes, design systems and processes, human-centered design, accessibility (WCAG 2.2 AA, VoiceOver)',
            'skills_tools': 'Figma, Figma Make, Claude Code, Storybook, React, FigJam, UserTesting, Jira, Confluence, Mural, Epic (instructor and end-user workflows), HIPAA, Lean Six Sigma',
            'order': ['projects', 'experience', 'study', 'military', 'education'],
        },
    },
    '6100e7d6-f105-4b52-8c9d-56d12e78dcdf': {
        'file': 'Hillary_Esposito_Brigit_Product_Designer_II_6100e7d6_Resume.docx',
        'note': 'Brigit, Product Designer II, Growth and Membership (Ashby job 6100e7d6-f105-4b52-8c9d-56d12e78dcdf)',
        'override': {
            'headline': 'PRODUCT DESIGNER | CONSUMER APPS, ACCESSIBILITY & USER RESEARCH',
            'summary': 'Product designer with a research focus, six years at Memorial Sloan Kettering and 13+ years of Army service. I design flows people need to trust, test them with real users through interviews, surveys, and usability tests, and prototype in Figma and Figma Make with accessibility (WCAG 2.2 AA, VoiceOver) built in from the start. My work spans 21,000+ MSK staff and seven aid stations in three countries. Professional proficiency in Spanish.',
            'skills_research': 'user research (qualitative and quantitative), usability testing, interviews, surveys, personas, journey maps, competitor research, service blueprints, prototypes, design systems and processes, human-centered design, accessibility (WCAG 2.2 AA, VoiceOver)',
            'skills_tools': 'Figma, Figma Make, FigJam, Storybook, React, UserTesting, Jira, Confluence, Mural, Epic (instructor and end-user workflows), HIPAA, Lean Six Sigma',
            'order': ['projects', 'experience', 'study', 'military', 'education'],
        },
    },
    '10576467': {
        'file': 'Hillary_Esposito_Amazon_UX_Designer_Shopping_Design_10576467_Resume.docx',
        'note': 'Amazon, UX Designer, Shopping Design (New York, job 10576467)',
        'override': {
            'headline': 'UX DESIGNER | USER RESEARCH, SERVICE DESIGN & PROTOTYPING',
            'summary': 'UX designer and researcher with six years at Memorial Sloan Kettering and 13+ years of Army service. I take a problem from interviews, surveys, and usability tests through journey maps to a tested prototype, and I pitch fixes to leadership, product managers, IT, and UX. My work spans 21,000+ MSK staff and seven aid stations in three countries. Professional proficiency in Spanish.',
            'skills_research': 'user research (qualitative and quantitative), usability testing, interviews, surveys, journey maps, service blueprints, personas, competitor research, wireframes and prototypes, design systems and processes, human-centered design, accessibility (WCAG 2.2 AA, VoiceOver)',
            'skills_tools': 'Figma, Figma Make, FigJam, Storybook, React, UserTesting, Jira, Confluence, Mural, Epic (instructor and end-user workflows), EMR workflows, HIPAA, Lean Six Sigma',
        },
    },
    '37e3a179-e08d-43ba-b8d3-2314358a6674': {
        'file': 'Hillary_Esposito_Assort_Health_Product_Designer_37e3a179_Resume.docx',
        'note': 'Assort Health, Product Designer (Ashby job 37e3a179-e08d-43ba-b8d3-2314358a6674)',
        'override': {
            'headline': 'PRODUCT DESIGNER | HEALTHCARE WORKFLOWS, MULTI-USER RESEARCH & AI-ASSISTED PROTOTYPING',
            'summary': 'Product designer for healthcare workflows with six years at Memorial Sloan Kettering and 13+ years of Army service. I research how healthcare staff and providers get through steps like approvals, then design and prototype the fix, and I direct AI-assisted builds with component catalogs. My work spans 21,000+ MSK staff and seven aid stations in three countries. Professional proficiency in Spanish.',
            'skills_research': 'personas, journey maps, service blueprints, user research (qualitative and quantitative), interviews, usability testing, surveys, competitor research, design systems and processes, human-centered design, accessibility (WCAG 2.2 AA, VoiceOver)',
            'skills_tools': 'Figma, FigJam, Storybook, React, AI-assisted prototyping, UserTesting, Jira, Confluence, Mural, Epic (instructor and end-user workflows), EMR workflows, HIPAA, Lean Six Sigma',
        },
    },
    '5392007008': {
        'file': 'Hillary_Esposito_Anthropic_UX_Researcher_Platform_5392007008_Resume.docx',
        'note': 'Anthropic, User Experience Researcher, Platform (Greenhouse job 5392007008)',
        'override': {
            'headline': 'PRODUCT DESIGNER | UX RESEARCH (INTERVIEWS, SURVEYS, USABILITY) & AI-ASSISTED PROTOTYPING',
            'summary': 'Product designer with a UX research focus, six years at Memorial Sloan Kettering and 13+ years of Army service. I run interviews, surveys, and usability tests, then turn findings into journey maps and tested prototypes, and I direct AI-assisted builds of working prototypes. My work spans 21,000+ MSK staff and seven aid stations in three countries. Professional proficiency in Spanish.',
            'skills_research': 'user research (qualitative and quantitative), interviews, surveys, usability testing, synthesis, confidence-rated findings, competitor research, journey maps, service blueprints, personas, human-centered design, accessibility (WCAG 2.2 AA, VoiceOver)',
            'skills_tools': 'UserTesting, FigJam, Figma, Storybook, React, AI-assisted prototyping, Jira, Confluence, Mural, Epic (instructor and end-user workflows), EMR workflows, HIPAA, Lean Six Sigma',
        },
    },
    '4484623017': {
        'file': 'Hillary_Esposito_EY_Senior_Product_Designer_4484623017_Resume.docx',
        'note': 'EY, Financial Services Technology Consulting, Product Designer - Senior (New York, NY; LinkedIn job 4484623017)',
        'override': {
            'headline': 'PRODUCT DESIGNER | AI-ASSISTED PROTOTYPING, WORKFLOW-DRIVEN & DATA-HEAVY PRODUCTS',
            'summary': 'Product designer with an MHA, six years at Memorial Sloan Kettering and 13+ years of Army service. I take work from problem framing and user research through user flows and Figma to tested prototypes, and I prototype in Figma, Figma Make, and Claude Code and direct AI-assisted builds of working prototypes. I design for role-based, approval-heavy workflows and present the case to leadership, product managers, IT, and UX. My work spans 21,000+ MSK staff and seven aid stations in three countries. Professional proficiency in Spanish.',
            'skills_research': 'problem framing, user flows, user research (qualitative and quantitative), interviews, usability testing, surveys, competitor research, service blueprints, journey maps, personas, design systems and processes, human-centered design, accessibility (WCAG 2.2 AA, VoiceOver)',
            'skills_tools': 'Figma (daily; 90%+ of my work uses auto-layout and components), Figma Make, Claude Code, Cursor (past use), FigJam, Storybook, React, AI-assisted prototyping, Jira, Confluence, Mural, UserTesting, Epic (instructor and end-user workflows), EMR workflows, HIPAA, Lean Six Sigma',
            'grove': BASE['grove'] + ' Waitlist landing page built; public launch planned for December 1, 2026.',
            'order': ['projects', 'experience', 'study', 'military', 'education'],
        },
    },
    '803212': {
        'file': 'Hillary_Esposito_NYC_Health_UX_Engineer_803212_Resume.docx',
        'note': 'NYC Health Department, Health Product Development & Engineering Lead (Queens)',
        'override': {
            'headline': 'UX DESIGN & ACCESSIBLE FRONT-END PROTOTYPING | PUBLIC HEALTH',
            'summary': 'Product designer with a BS in Public Health and an MHA, six years at Memorial Sloan Kettering and 13+ years of Army service. I design accessible, plain-language digital products for health settings and direct AI-assisted builds of working prototypes with component catalogs, testing them with the people who use them. Professional proficiency in Spanish.',
            'skills_research': 'accessibility (WCAG 2.2 AA, VoiceOver), plain-language and health-literacy writing, user research (qualitative and quantitative), usability testing, surveys, interviews, journey maps, service blueprints, personas, design systems and processes, human-centered design',
            'skills_tools': 'React, Storybook, Figma, FigJam, UserTesting, Jira, Confluence, Mural, Epic (instructor and end-user workflows), EMR workflows, HIPAA, Lean Six Sigma',
            'order': ['projects', 'experience', 'study', 'military', 'education'],
        },
    },
    '8189157': {
        'file': 'Hillary_Esposito_Flatiron_Senior_Product_Designer_Global_Evidence_8189157_Resume.docx',
        'note': 'Flatiron Health, Senior Product Designer, Global Evidence (NY office, hybrid; Greenhouse job 8189157)',
        'override': {
            'headline': 'PRODUCT DESIGNER | HEALTHCARE WORKFLOWS, RESEARCH-LED DESIGN & DATA/LLM-ASSISTED PROTOTYPING',
            'summary': 'Product designer with a research focus, an MHA, six years at Memorial Sloan Kettering and 13+ years of Army service. I research how clinical and operations staff get work through a system, map where it stalls, and test fixes with the people who use them. I work with data in SQL and Tableau and have built with LLMs using MCP. My work spans 21,000+ MSK staff and seven aid stations in three countries. Professional proficiency in Spanish.',
            'skills_research': 'user research (qualitative and quantitative), interviews, usability testing, surveys, confidence-rated findings, journey maps, service blueprints, personas, competitor research, design systems and processes, human-centered design, accessibility (WCAG 2.2 AA, VoiceOver)',
            'skills_tools': 'Figma, Figma Make, FigJam, SQL, Tableau, MCP, Claude Code, Storybook, React, UserTesting, Jira, Confluence, Mural, Epic (instructor and end-user workflows), EMR workflows, HIPAA, Lean Six Sigma',
            'study': [
                'Interviewed six healthcare stakeholders (providers and staff from patient financial services, revenue operations, orthopedics, utilization review, psychiatry, and health-plan member services) on how care stalls waiting for approval. One also spoke as a patient. No PHI collected; participants anonymized.',
                BASE['study'][1],
            ],
            'credentials': 'Google UX Design; Lean Six Sigma Green Belt; Noble Desktop UX/Data/Software Engineering (full-time, completed after my Army deployment)',
            'lead_projects': [
                ('Builder | Career Hub (private job-search tool, MCP)', 'Oct 2026 - Present',
                 'Built Career Hub, a private job-search tool: a local MCP server with 14 tools that tracks a job pipeline, scores fit against posting requirements with gaps marked, and reviews resume bullets, while every external action (submit, send) stays with me.'),
            ],
            'order': ['projects', 'experience', 'study', 'military', 'education'],
        },
    },
}

# --------------------------------------------------------------- docx helpers
def base_doc(size):
    d = Document()
    s = d.sections[0]
    s.left_margin = s.right_margin = Inches(0.8)
    s.top_margin = s.bottom_margin = Inches(0.6)
    st = d.styles['Normal']
    st.font.name = 'Arial'; st.font.size = Pt(size)
    st.element.rPr.rFonts.set(qn('w:eastAsia'), 'Arial')
    st.paragraph_format.space_after = Pt(0)
    return d

def para(d, text='', bold=False, size=None, align=None, after=0, before=0):
    p = d.add_paragraph()
    p.paragraph_format.space_after = Pt(after); p.paragraph_format.space_before = Pt(before)
    if align: p.alignment = align
    if text:
        r = p.add_run(text); r.bold = bold
        if size: r.font.size = Pt(size)
    return p

def heading(d, text):
    p = para(d, text.upper(), bold=True, size=10.5, before=8, after=3)
    pPr = p._p.get_or_add_pPr()
    b = OxmlElement('w:pBdr'); bt = OxmlElement('w:bottom')
    for k, v in (('val', 'single'), ('sz', '6'), ('space', '1'), ('color', '444444')): bt.set(qn('w:' + k), v)
    b.append(bt); pPr.append(b)

def bullet(d, text):
    p = d.add_paragraph(style='List Bullet')
    p.paragraph_format.space_after = Pt(1)
    p.paragraph_format.left_indent = Inches(0.25)
    p.add_run(text)

def role(d, left, right):
    p = para(d, before=5)
    p.paragraph_format.tab_stops.add_tab_stop(Inches(7.2), alignment=2)
    r = p.add_run(left); r.bold = True
    p.add_run('\t' + right)

def section(d, key, c):
    if key == 'experience':
        heading(d, 'Relevant Experience')
        role(d, 'Training Facilitator | Memorial Sloan Kettering Cancer Center', '2022 - 2024')
        for t in c['training']: bullet(d, t)
        role(d, 'Administrative Assistant / Office Coordinator | Memorial Sloan Kettering Cancer Center', '2018 - 2022')
        for t in c['admin']: bullet(d, t)
    elif key == 'study':
        role(d, 'UX Researcher | Independent Healthcare UX Study (self-directed)', '2026 - Present')
        for t in c['study']: bullet(d, t)
    elif key == 'projects':
        heading(d, 'Projects')
        for left, right, text in c.get('lead_projects', []):
            role(d, left, right)
            bullet(d, text)
        role(d, 'Participant | NYPL Built for NYC AI Hackathon (accessibility)', 'Aug 2026')
        bullet(d, c['hackathon'])
        role(d, 'Founder, Product Designer, Researcher | Grove Plant Care App', '2025 - Present')
        bullet(d, c['grove'])
        role(d, 'Selected Participant | Yummy Labs Design Sprint with Knowunity (startup)', 'Sep 2026 - Oct 2026')
        bullet(d, c['knowunity'])
    elif key == 'military':
        heading(d, 'Military Experience')
        role(d, 'Commissioned Officer, Medical Logistics & Company Leadership | NJ Army National Guard', '2013 - Jan 2026')
        bullet(d, c['military'])
    elif key == 'education':
        heading(d, 'Education and Credentials')
        p = para(d); p.add_run('Education: ').bold = True; p.add_run(c['education'])
        p = para(d, before=1); p.add_run('Credentials: ').bold = True; p.add_run(c['credentials'])

def build(job_id):
    spec = ROLES[job_id]
    c = {**BASE, **spec['override']}
    d = base_doc(9)
    d.sections[0].top_margin = d.sections[0].bottom_margin = Inches(0.4)
    d.sections[0].left_margin = d.sections[0].right_margin = Inches(0.65)
    para(d, NAME, bold=True, size=18, align=WD_ALIGN_PARAGRAPH.CENTER)
    para(d, c['headline'], bold=True, size=10, align=WD_ALIGN_PARAGRAPH.CENTER, after=1)
    para(d, CONTACT, size=8.5, align=WD_ALIGN_PARAGRAPH.CENTER)
    heading(d, 'Professional Summary')
    para(d, c['summary'])
    heading(d, 'Core Skills')
    p = para(d); p.add_run('Research & service design: ').bold = True; p.add_run(c['skills_research'])
    p = para(d, before=1); p.add_run('Tools & healthcare: ').bold = True; p.add_run(c['skills_tools'])
    # 'study' is a role under Relevant Experience, so it follows 'experience' directly.
    for k in c['order']:
        section(d, k, c)
    path = os.path.join(OUT_DIR, spec['file'])
    d.save(path)
    print('wrote', path)
    lint_report(path)

if __name__ == '__main__':
    ids = sys.argv[1:] or list(ROLES)
    for j in ids:
        if j not in ROLES:
            sys.exit(f'Unknown job ID {j}. Known: {", ".join(ROLES)}')
        build(j)

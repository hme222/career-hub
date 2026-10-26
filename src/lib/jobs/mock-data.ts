import type { Job, JobCategory } from "./types";

/**
 * MOCK DATA — replace with Supabase queries once the database is set up.
 * Nothing outside `src/lib/jobs/index.ts` should import this file.
 *
 * Companies below are fictional, and apply URLs use the reserved example.com
 * domain. All roles are remote or hybrid.
 */

export const mockCategories: JobCategory[] = [
  {
    slug: "ux-design",
    name: "UX Design",
    description: "Shape flows, interactions, and information architecture around real user needs.",
  },
  {
    slug: "product-design",
    name: "Product Design",
    description: "Own the end-to-end design of product areas, from concept to polished UI.",
  },
  {
    slug: "builder",
    name: "Builder",
    description:
      "Creative roles with hands-on building: prototyping, design engineering, and shipping ideas in code.",
  },
  {
    slug: "ux-research",
    name: "UX Research",
    description: "Ground product and design decisions in evidence from real people.",
  },
];

export const mockJobs: Job[] = [
  {
    id: "job_001",
    slug: "senior-ux-designer-lumen-health",
    title: "Senior UX Designer",
    company: "Lumen Health",
    categorySlug: "ux-design",
    employmentType: "full-time",
    workMode: "remote",
    location: "Remote (US)",
    salary: { min: 135000, max: 170000, currency: "USD", period: "year" },
    postedAt: "2026-10-05",
    summary:
      "Redesign patient-facing flows for a care-coordination platform, with a heavy focus on clarity and accessibility.",
    overview:
      "You will lead UX for the patient experience, working with product, engineering, and clinicians to simplify complex journeys into flows people can finish confidently.",
    responsibilities: [
      "Own end-to-end UX for patient onboarding and scheduling",
      "Map journeys, run workshops, and prototype solutions",
      "Partner with research to test and iterate",
      "Contribute to the shared design system",
    ],
    requirements: [
      "5+ years of UX design experience",
      "A portfolio showing strong flows and information architecture",
      "Experience designing for accessibility (WCAG)",
    ],
    niceToHave: ["Healthcare or regulated-industry experience"],
    benefits: ["Health, dental, and vision", "Flexible time off", "Learning budget"],
    applyUrl: "https://example.com/careers/senior-ux-designer",
    featured: true,
  },
  {
    id: "job_002",
    slug: "ux-designer-fieldnote",
    title: "UX Designer",
    company: "Fieldnote",
    categorySlug: "ux-design",
    employmentType: "full-time",
    workMode: "hybrid",
    location: "Brooklyn, NY (3 days/week)",
    salary: { min: 110000, max: 140000, currency: "USD", period: "year" },
    postedAt: "2026-09-29",
    summary:
      "Design note-taking and knowledge tools for researchers and writers on a small, tightly knit team.",
    overview:
      "You will design core features of a collaborative notes product, from structure and navigation to small interaction details.",
    responsibilities: [
      "Design features from sketch to shipped UI",
      "Run lightweight usability tests with real users",
      "Work closely with engineers during implementation",
    ],
    requirements: [
      "3+ years of UX or interaction design experience",
      "Fluency in Figma and prototyping tools",
      "Clear communication and a bias toward shipping",
    ],
    benefits: ["Health coverage", "Commuter benefits", "Team offsites"],
    applyUrl: "https://example.com/careers/ux-designer",
    featured: false,
  },
  {
    id: "job_003",
    slug: "product-designer-northwind-labs",
    title: "Product Designer",
    company: "Northwind Labs",
    categorySlug: "product-design",
    employmentType: "full-time",
    workMode: "remote",
    location: "Remote (Americas)",
    salary: { min: 125000, max: 160000, currency: "USD", period: "year" },
    postedAt: "2026-10-06",
    summary:
      "Lead design for a major product area at a developer-tools company, from discovery to polish.",
    overview:
      "You will drive design for a core product surface, partnering with PM and engineering to define problems, explore directions, and ship high-quality work.",
    responsibilities: [
      "Lead design from discovery through delivery",
      "Prototype and test ideas with real users",
      "Extend and maintain the design system",
    ],
    requirements: [
      "4+ years of product design experience",
      "A portfolio that shows process as well as outcomes",
      "Comfort working with developers and technical constraints",
    ],
    niceToHave: ["Experience with developer tools or B2B SaaS"],
    benefits: ["Equity", "Health, dental, and vision", "Home office stipend"],
    applyUrl: "https://example.com/careers/product-designer",
    featured: true,
  },
  {
    id: "job_004",
    slug: "senior-product-designer-growth-parcel",
    title: "Senior Product Designer, Growth",
    company: "Parcel",
    categorySlug: "product-design",
    employmentType: "full-time",
    workMode: "hybrid",
    location: "Boston, MA (2 days/week)",
    salary: { min: 150000, max: 185000, currency: "USD", period: "year" },
    postedAt: "2026-09-27",
    summary:
      "Design onboarding, activation, and upgrade experiences for a logistics software product.",
    overview:
      "You will own the design of growth surfaces, running experiments with product and data to improve how people discover and adopt the product.",
    responsibilities: [
      "Design and ship experiments across onboarding and upgrade flows",
      "Work with data to measure impact and iterate",
      "Maintain consistency with the core design system",
    ],
    requirements: [
      "6+ years of product design experience",
      "Experience designing experiments and growth flows",
      "Strong visual and interaction craft",
    ],
    benefits: ["Equity", "401(k) match", "Flexible time off"],
    applyUrl: "https://example.com/careers/senior-product-designer-growth",
    featured: false,
  },
  {
    id: "job_005",
    slug: "design-engineer-atlas-studio",
    title: "Design Engineer",
    company: "Atlas Studio",
    categorySlug: "builder",
    employmentType: "full-time",
    workMode: "remote",
    location: "Remote (Worldwide)",
    salary: { min: 130000, max: 165000, currency: "USD", period: "year" },
    postedAt: "2026-10-03",
    summary:
      "Sit between design and engineering: build interactive prototypes and polished UI components in code.",
    overview:
      "You will turn design ideas into working interfaces, owning motion, interaction detail, and the component library. Most of your time is prototyping and refining rather than heavy backend work.",
    responsibilities: [
      "Prototype interactions and motion in code",
      "Build and maintain a React component library",
      "Pair with designers to push craft and polish",
      "Raise the bar on accessibility and performance",
    ],
    requirements: [
      "3+ years building UI with React and TypeScript",
      "A strong eye for design and interaction detail",
      "Portfolio or public work that shows craft",
    ],
    niceToHave: ["Experience with animation libraries", "Familiarity with Figma"],
    benefits: ["Four-day week", "Health coverage", "Learning budget"],
    applyUrl: "https://example.com/careers/design-engineer",
    featured: true,
  },
  {
    id: "job_006",
    slug: "product-builder-kiln",
    title: "Product Builder",
    company: "Kiln",
    categorySlug: "builder",
    employmentType: "full-time",
    workMode: "remote",
    location: "Remote (US)",
    salary: { min: 120000, max: 155000, currency: "USD", period: "year" },
    postedAt: "2026-10-01",
    summary:
      "Take product ideas from sketch to working prototype to shipped feature, with design and light coding in one role.",
    overview:
      "You will work across discovery, design, and building, using modern tools (including AI-assisted ones) to get ideas in front of users quickly.",
    responsibilities: [
      "Sketch, prototype, and ship small product ideas end to end",
      "Test prototypes with users and iterate quickly",
      "Collaborate with engineers on production hand-off",
    ],
    requirements: [
      "Experience designing products and building working prototypes",
      "Comfort with front-end code (HTML, CSS, JavaScript)",
      "Strong product sense and communication skills",
    ],
    benefits: ["Equity", "Flexible hours", "Home office stipend"],
    applyUrl: "https://example.com/careers/product-builder",
    featured: false,
  },
  {
    id: "job_007",
    slug: "creative-technologist-moss-and-co",
    title: "Creative Technologist",
    company: "Moss & Co",
    categorySlug: "builder",
    employmentType: "contract",
    workMode: "hybrid",
    location: "New York, NY (2 days/week)",
    salary: { min: 70, max: 95, currency: "USD", period: "hour" },
    postedAt: "2026-09-25",
    summary:
      "Build interactive experiences and prototypes for client campaigns on a 6-month contract.",
    overview:
      "You will prototype and build interactive pieces for brand and product clients, working alongside designers and strategists.",
    responsibilities: [
      "Prototype interactive concepts quickly",
      "Build web experiences with a focus on craft",
      "Present work to clients with the creative team",
    ],
    requirements: [
      "3+ years in a creative technologist or design engineer role",
      "A portfolio of interactive work",
      "Comfort with JavaScript and creative coding tools",
    ],
    benefits: ["Flexible hours", "Possible extension or conversion"],
    applyUrl: "https://example.com/careers/creative-technologist",
    featured: false,
  },
  {
    id: "job_008",
    slug: "ux-researcher-brightpath",
    title: "UX Researcher",
    company: "Brightpath",
    categorySlug: "ux-research",
    employmentType: "full-time",
    workMode: "remote",
    location: "Remote (US)",
    salary: { min: 115000, max: 145000, currency: "USD", period: "year" },
    postedAt: "2026-10-02",
    summary:
      "Run generative and evaluative research for an education platform serving students and teachers.",
    overview:
      "You will plan and run studies that inform product direction, and turn findings into clear recommendations for design and product teams.",
    responsibilities: [
      "Plan and conduct interviews, usability tests, and surveys",
      "Synthesize findings into clear, actionable insights",
      "Build research habits across the product team",
    ],
    requirements: [
      "3+ years of UX research experience",
      "Strong qualitative research skills",
      "Experience presenting insights to cross-functional teams",
    ],
    benefits: ["Health, dental, and vision", "Flexible time off", "Learning budget"],
    applyUrl: "https://example.com/careers/ux-researcher",
    featured: true,
  },
  {
    id: "job_009",
    slug: "senior-ux-researcher-tidewater",
    title: "Senior UX Researcher",
    company: "Tidewater",
    categorySlug: "ux-research",
    employmentType: "full-time",
    workMode: "hybrid",
    location: "Chicago, IL (2 days/week)",
    salary: { min: 140000, max: 175000, currency: "USD", period: "year" },
    postedAt: "2026-09-22",
    summary:
      "Lead the research agenda for a fintech product, balancing strategic studies with fast turnaround work.",
    overview:
      "You will set research strategy, mentor a small team, and make sure customer insight shapes the roadmap.",
    responsibilities: [
      "Define and run the research roadmap",
      "Mentor researchers and designers on method",
      "Partner with product leadership on strategy",
    ],
    requirements: [
      "6+ years of UX research experience",
      "Experience leading mixed-method programs",
      "Strong stakeholder communication",
    ],
    benefits: ["Equity", "401(k) match", "Flexible time off"],
    applyUrl: "https://example.com/careers/senior-ux-researcher",
    featured: false,
  },
  {
    id: "job_010",
    slug: "contract-ux-researcher-fieldnote",
    title: "UX Researcher (Part-time Contract)",
    company: "Fieldnote",
    categorySlug: "ux-research",
    employmentType: "part-time",
    workMode: "remote",
    location: "Remote (US)",
    salary: { min: 60, max: 80, currency: "USD", period: "hour" },
    postedAt: "2026-09-26",
    summary:
      "Run focused studies, about 20 hours a week, to inform the next round of product decisions.",
    overview:
      "A part-time engagement planning and conducting research that feeds directly into design and roadmap decisions.",
    responsibilities: [
      "Plan and run user interviews and usability tests",
      "Synthesize findings into short, usable readouts",
      "Help set up a lightweight research practice",
    ],
    requirements: [
      "4+ years of UX research experience",
      "Strong qualitative research skills",
      "Self-directed and comfortable working async",
    ],
    benefits: ["Flexible schedule", "Fully remote"],
    applyUrl: "https://example.com/careers/ux-researcher-contract",
    featured: false,
  },
];

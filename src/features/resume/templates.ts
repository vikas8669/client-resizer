import { ResumeTemplateId } from "./types";

export interface ResumeTemplateMeta {
  id: ResumeTemplateId;
  name: string;
  tag: string;
  badge?: string;
  description: string;
  version: string;
  isFree: boolean;
  accentColor: string;
  recommendedFor: string;
  previewThumbnail?: string;
}

export const RESUME_TEMPLATES: ResumeTemplateMeta[] = [
  {
    id: "classic_ats",
    name: "Classic ATS (LaTeX)",
    tag: "Recommended · Screenshot Match",
    badge: "ATS Rank 1",
    description: "Monochrome, high-impact LaTeX-style typography designed specifically to score top rank in applicant tracking systems.",
    version: "1.0.0",
    isFree: true,
    accentColor: "#000000",
    recommendedFor: "Software engineers, tech professionals, and corporate job seekers",
  },
  {
    id: "latex_developer",
    name: "LaTeX Developer (Exact)",
    tag: "Jake's Style · FontAwesome & Underlined Links",
    badge: "LaTeX Pro",
    description: "Exact LaTeX article format with small-caps headings, underlined icon links, bold/italic subheadings, and underlined project titles.",
    version: "1.0.0",
    isFree: true,
    accentColor: "#0E5484",
    recommendedFor: "Full-stack & software developers, CS students, and ATS-first applications",
  },
  {
    id: "traditional",
    name: "Traditional Standard",
    tag: "Academic & Formal",
    badge: "Classic",
    description: "Classic structured resume with an academic tabular qualification layout, bio-data attributes, and formal declaration.",
    version: "1.0.0",
    isFree: true,
    accentColor: "#1e3a8a",
    recommendedFor: "Academic positions, government jobs, banking, and general applications",
  },
  {
    id: "executive",
    name: "Executive Corporate",
    tag: "Senior & Management",
    badge: "Executive",
    description: "Polished corporate layout with bold navy section accents, prominent leadership highlights, and structured achievements.",
    version: "1.0.0",
    isFree: true,
    accentColor: "#0f172a",
    recommendedFor: "Senior managers, directors, team leads, and consultants",
  },
  {
    id: "minimal",
    name: "Minimalist Clean",
    tag: "Modern Swiss Design",
    badge: "Clean",
    description: "Generous whitespace, elegant sans-serif typography, and subtle borders for a clean, distraction-free reading experience.",
    version: "1.0.0",
    isFree: true,
    accentColor: "#374151",
    recommendedFor: "Designers, writers, architects, and modern startups",
  },
  {
    id: "tech_compact",
    name: "Tech Modern",
    tag: "Software & Engineers",
    badge: "Tech Pro",
    description: "High-density technical layout with categorized skill chips, tech stacks for projects, and prominent GitHub/portfolio links.",
    version: "1.0.0",
    isFree: true,
    accentColor: "#4f46e5",
    recommendedFor: "Full-stack developers, DevOps engineers, and data scientists",
  },
];

export const getTemplateMeta = (id: ResumeTemplateId): ResumeTemplateMeta => {
  return RESUME_TEMPLATES.find((t) => t.id === id) || RESUME_TEMPLATES[0];
};
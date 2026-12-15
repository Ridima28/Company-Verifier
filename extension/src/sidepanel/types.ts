export type Confidence = "verified" | "strong" | "weak" | "community" | "missing";
export interface Indicator { key: string; category: string; title: string; detail: string; why: string; direction: "risk" | "positive" | "info"; confidence: Confidence; source_ids: string[]; points: number }
export interface Source { id: string; name: string; url: string; published: string | null; accessed: string; supports: string; reliability: "official" | "high" | "medium" | "low" | "user_generated" }
export interface ModuleResult { name: string; status: "ok" | "not_configured" | "error" | "skipped"; note: string; data: Record<string, any>; indicators: Indicator[] }
export interface Field { value: string | string[] | null; status: "verified" | "claimed" | "unavailable"; source_ids: string[] }
export interface Report {
  id: string; created_at: string; status: "running" | "done" | "error"; error: string | null;
  progress: { module: string; status: string; message: string; ts: string }[];
  email: { sender_name: string; sender_email: string; sender_domain: string; subject: string; date: string; link_count: number; attachment_count: number };
  entities: { company_name: string | null; website: string | null; country: string | null; job_title: string | null; salary_text: string | null; recruiter_name: string | null; is_recruitment: boolean; extraction: string } | null;
  official_domain: { domain?: string | null; basis?: string };
  profile: { fields?: Record<string, Field>; notes?: string };
  modules: Record<string, ModuleResult>;
  indicators: Indicator[]; sources: Source[];
  score: { value?: number; category?: string; meaning?: string; confidence?: { level: string; value: number; factors: Record<string, number> }; by_category?: Record<string, number>; model?: string; base?: number; positive_cap?: number };
  summary: { narrative?: string; main_reasons?: string[]; precautions?: string[]; generated_by?: string };
  disclaimer: string;
}
export interface ExtractedEmail {
  sender_name: string; sender_email: string; recipient_email: string; subject: string; date: string; body: string;
  links: string[]; attachments: { name: string; mime: string; size?: number }[]; auth_headers: Record<string, string>;
}
export type { ExtractDiagnostics, ExtractGmailResult, ReadEmailErrorCode } from "../gmailExtractor";
export interface Config { backendUrl: string; token: string }

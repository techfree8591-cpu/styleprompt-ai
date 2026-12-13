/** Mirrors the backend API contract (see backend/app/models/schemas.py). */

export interface StyleDna {
  color_palette: string[];
  lighting: string;
  composition: string;
  camera: string;
  textures: string[];
  typography: string;
  visual_effects: string[];
  mood: string[];
  art_movement: string;
  design_language: string;
}

export interface ModelPrompts {
  midjourney: string;
  flux: string;
  ideogram: string;
  gpt_image: string;
}

export interface StyleAnalysis {
  id?: string;
  image_url?: string | null;
  ai_provider: string;
  favorite?: boolean;
  created_at?: string | null;
  style_name: string;
  style_category: string;
  style_summary: string;
  confidence_score: number;
  style_dna: StyleDna;
  generated_prompt: string;
  negative_prompt: string;
  /** Absent on analyses saved before model-specific prompts existed. */
  model_prompts?: ModelPrompts | null;
}

export type CampaignTargetModel = "universal" | "midjourney" | "flux" | "ideogram" | "gpt_image";

export interface CampaignAssetPrompt {
  subject: string;
  prompt: string;
  negative_prompt: string;
}

export interface BatchCampaignResponse {
  style_name: string;
  target_model: string;
  assets: CampaignAssetPrompt[];
}

export interface HistoryItem {
  id: string;
  image_url?: string | null;
  style_name: string;
  style_category: string;
  style_summary: string;
  ai_provider: string;
  favorite: boolean;
  created_at: string;
}

export interface Limits {
  plan: "free" | "pro";
  daily_limit: number;
  used_today: number;
  unlimited: boolean;
  generations_used?: number;
  generations_limit?: number;
}

export interface FeedbackPayload {
  clarity_score: number;
  favorite_feature: "model_prompts" | "style_tuner" | "batch_campaign" | "image_studio" | "style_dna";
  confusion_or_bug?: string;
  would_pay_pro: "yes" | "maybe" | "no";
  contact_optional?: string;
}

export interface GenerateImageResponse {
  image_base64: string;
  mime_type: string;
  aspect_ratio: string;
  applied_prompt: string;
  generations_remaining: number;
}

export interface HealthStatus {
  status: "ok";
  ai_configured: boolean;
  supabase_configured: boolean;
  active_provider: string;
}

export interface Profile {
  id?: string;
  display_name: string;
  username: string;
  email: string;
  avatar_url: string;
  country: string;
  language: string;
  age?: number | null;
  gender: string;
  bio: string;
}

export interface Collection {
  id: string;
  name: string;
  created_at?: string | null;
  style_count: number;
}

export interface DimensionComparison {
  key: string;
  label: string;
  value_a: string;
  value_b: string;
  similar: boolean;
  note: string;
  similarity?: number | null;
}

export interface StyleComparison {
  id?: string;
  image_url_a?: string | null;
  image_url_b?: string | null;
  ai_provider: string;
  created_at?: string | null;
  style_a: StyleAnalysis;
  style_b: StyleAnalysis;
  similarity_score: number;
  dimensions: DimensionComparison[];
  ai_summary: string;
  merged_prompt: string;
  negative_prompt: string;
}

export interface ComparisonHistoryItem {
  id: string;
  style_name_a: string;
  style_name_b: string;
  image_url_a?: string | null;
  image_url_b?: string | null;
  similarity_score: number;
  ai_provider: string;
  created_at: string;
}

export type AuthMode = "email" | "google" | "anonymous";

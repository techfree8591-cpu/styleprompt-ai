import type { ModelPrompts, StyleAnalysis, StyleDna } from "../types";

export interface SliderState {
  lightingContrast: number;
  textureGrain: number;
  colorVibrancy: number;
}

export const DEFAULT_SLIDERS: SliderState = { lightingContrast: 50, textureGrain: 50, colorVibrancy: 50 };

export interface RemixStyle {
  name: string;
  dna: Partial<StyleDna>;
}

export interface TunedPromptSet {
  universal: string;
  modelPrompts: ModelPrompts;
  isTuned: boolean;
}

export const REMIX_PRESETS: RemixStyle[] = [
  {
    name: "Cyberpunk Neon",
    dna: {
      color_palette: ["#00e5ff", "#ff2ec4", "#0a0a1a"],
      lighting: "wet neon rim lighting, electric cyan and magenta glow",
      textures: ["rain-slick reflective surfaces", "digital glitch grain"],
      visual_effects: ["chromatic aberration", "neon bloom"],
      mood: ["futuristic", "electric", "nocturnal"],
      art_movement: "Cyberpunk",
      design_language: "Neon futurist graphic design",
    },
  },
  {
    name: "Vintage 35mm Kodak",
    dna: {
      color_palette: ["#e8a33d", "#2e6f6a", "#f2e3c6"],
      lighting: "natural golden hour sunlight, warm amber tones",
      textures: ["heavy 35mm film grain", "soft halation"],
      visual_effects: ["Kodak film color grade", "gentle vignette"],
      mood: ["nostalgic", "warm", "sun-drenched"],
      art_movement: "1970s analog photography",
      design_language: "Vintage film editorial",
    },
  },
  {
    name: "Minimalist Luxury Editorial",
    dna: {
      color_palette: ["#111111", "#f5efe6", "#b8a88a"],
      lighting: "soft studio key light, clean and refined",
      textures: ["clean matte finish", "smooth negative space"],
      visual_effects: ["soft shadows", "high-end retouching"],
      mood: ["refined", "calm", "expensive"],
      art_movement: "Minimalist editorial",
      design_language: "Swiss minimalism",
    },
  },
  {
    name: "Brutalist Risograph Poster",
    dna: {
      color_palette: ["#141414", "#e63b1f", "#f4efe4"],
      lighting: "flat high-contrast print lighting, hard shadows",
      textures: ["halftone print texture", "risograph ink grain"],
      visual_effects: ["misregistered ink layers", "bold graphic shapes"],
      mood: ["bold", "raw", "graphic"],
      art_movement: "Brutalist graphic design",
      design_language: "Risograph poster",
    },
  },
];

function sliderCues(s: SliderState): string[] {
  const cues: string[] = [];
  if (s.lightingContrast < 35) cues.push("soft diffused low-contrast lighting, gentle shadows, even illumination");
  else if (s.lightingContrast > 65) cues.push("dramatic high-contrast lighting, chiaroscuro, intense rim light, deep shadows");
  if (s.textureGrain < 35) cues.push("ultra-clean smooth noise-free digital finish, pristine surfaces");
  else if (s.textureGrain > 65) cues.push("heavy tactile analog film grain, halftone and paper texture");
  if (s.colorVibrancy < 35) cues.push("muted desaturated understated tonal palette");
  else if (s.colorVibrancy > 65) cues.push("hyper-vivid punchy saturated colors");
  return cues;
}

function dnaCues(dna: Partial<StyleDna>): string {
  const parts = [
    dna.color_palette?.length ? `palette ${dna.color_palette.join(", ")}` : "",
    dna.lighting || "",
    dna.camera || "",
    dna.composition || "",
    dna.textures?.length ? dna.textures.join(", ") : "",
    dna.typography || "",
    dna.visual_effects?.length ? dna.visual_effects.join(", ") : "",
    dna.mood?.length ? dna.mood.join(", ") : "",
    dna.art_movement || "",
    dna.design_language || "",
  ].filter(Boolean);
  return parts.join("; ");
}

const MJ_FLAGS = "--v 6.1 --style raw";

/** Pure, deterministic prompt tuning. Neutral sliders + no remix = originals verbatim. */
export function tunePrompts(
  analysis: StyleAnalysis,
  sliders: SliderState,
  remix: RemixStyle | null,
  remixWeight: number,
): TunedPromptSet {
  const cues = sliderCues(sliders);
  const w = remix ? Math.max(0, Math.min(70, remixWeight)) : 0;
  const isTuned = cues.length > 0 || (remix !== null && w > 0);

  if (!isTuned) {
    return {
      universal: analysis.generated_prompt,
      modelPrompts: analysis.model_prompts ?? {
        midjourney: `${analysis.generated_prompt} ${MJ_FLAGS}`,
        flux: analysis.generated_prompt,
        ideogram: analysis.generated_prompt,
        gpt_image: analysis.generated_prompt,
      },
      isTuned: false,
    };
  }

  const suffixParts = [...cues];
  if (remix && w > 0) {
    suffixParts.push(
      `style remix blend ${100 - w}% ${analysis.style_name} + ${w}% ${remix.name}: ${dnaCues(remix.dna)}`,
    );
  }
  const suffix = suffixParts.filter(Boolean).join("; ");
  const tune = (base: string) => (suffix ? `${base} ${suffix}` : base);

  const mjBase = analysis.model_prompts?.midjourney?.trim()
    ? analysis.model_prompts.midjourney
    : analysis.generated_prompt;
  const midjourney = `${tune(mjBase).replace(new RegExp(`\\s*${MJ_FLAGS}\\s*$`), "")} ${MJ_FLAGS}`;

  return {
    universal: tune(analysis.generated_prompt),
    modelPrompts: {
      midjourney,
      flux: tune(analysis.model_prompts?.flux?.trim() || analysis.generated_prompt),
      ideogram: tune(analysis.model_prompts?.ideogram?.trim() || analysis.generated_prompt),
      gpt_image: tune(analysis.model_prompts?.gpt_image?.trim() || analysis.generated_prompt),
    },
    isTuned: true,
  };
}

export function isDefaultSliders(s: SliderState): boolean {
  return s.lightingContrast === 50 && s.textureGrain === 50 && s.colorVibrancy === 50;
}

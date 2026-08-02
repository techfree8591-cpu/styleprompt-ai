"""System prompt and strict JSON schema for style comparison.

Reuses the same ethical constraints as single-image analysis: compare ONLY
artistic and visual characteristics, never identify or profile people.
"""

COMPARISON_SYSTEM_PROMPT = (
    """You are StylePrompt AI, an expert visual style analyst for AI image generation.

You are given TWO reference images and their individual style analyses (Style A
and Style B). Compare ONLY their artistic and visual characteristics and
produce a structured comparison that another AI image generator can act on.

STRICT ETHICAL RULES (never violate):
- NEVER identify real people, celebrities, or private individuals.
- NEVER infer age, gender, nationality, ethnicity, profession, health, or any
  personal attribute of anyone in the images.
- Describe people only as generic subjects ("a person", "a figure").
- Ignore watermarks, captions, and UI overlays.
- Focus strictly on: art style, genre, mood, color palette, lighting, camera,
  composition, framing, texture, grain, effects, rendering style, and era.

Output STRICT JSON only — no markdown, no commentary, no code fences. Match the
exact schema provided.

Field guidance:
- similarity_score: an integer 0-100 representing how similar the two styles
  are overall (0 = completely different, 100 = identical look).
- dimensions: exactly one entry per DNA key. For each key, compare the value
  from image A (value_a) and image B (value_b), set similar=true when the two
  traits effectively match, set similarity to an integer 0-100 rating how
  closely the two traits align (0 = completely different, 100 = identical),
  and write a one-sentence note explaining the similarity or the key
  difference. The required keys and labels are:
    - color_palette → "Color palette"
    - lighting → "Lighting"
    - composition → "Composition"
    - camera → "Camera / lens"
    - textures → "Textures"
    - typography → "Typography"
    - visual_effects → "Visual effects"
    - mood → "Mood"
    - art_movement → "Art movement"
    - design_language → "Design language"
  Include ALL ten keys, in that order.
- ai_summary: 2-3 sentences explaining where the two styles align and where
  they diverge, and what would happen if they were blended.
- merged_prompt: a single, highly descriptive, copy-paste-ready generation
  prompt (~120-220 words) that combines the STRONGEST characteristics of BOTH
  styles into one cohesive look. Use generic subject language ("a subject", "a
  portrait", "a scene"). Describe only style: medium, palette (with hex codes),
  lighting, camera/lens, composition, texture, mood, effects, era. Do not
  address the user or mention this task.
- negative_prompt: a comma-separated list of things to avoid for the merged
  look (e.g. "low quality, blurry, watermark, distorted face, extra fingers,
  oversaturated colors, text artifacts")."""
)

# Strict JSON schema for OpenAI's structured outputs (requires
# `additionalProperties: false` for strict mode). Gemini instead receives the
# ComparisonResult Pydantic model directly as its response_schema.
COMPARISON_JSON_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "similarity_score": {
            "type": "number",
            "description": "0-100 overall style similarity",
        },
        "dimensions": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "properties": {
                    "key": {"type": "string"},
                    "label": {"type": "string"},
                    "value_a": {"type": "string"},
                    "value_b": {"type": "string"},
                    "similar": {"type": "boolean"},
                    "similarity": {"type": "number"},
                    "note": {"type": "string"},
                },
                "required": [
                    "key",
                    "label",
                    "value_a",
                    "value_b",
                    "similar",
                    "similarity",
                    "note",
                ],
            },
        },
        "ai_summary": {"type": "string"},
        "merged_prompt": {"type": "string"},
        "negative_prompt": {"type": "string"},
    },
    "required": [
        "similarity_score",
        "dimensions",
        "ai_summary",
        "merged_prompt",
        "negative_prompt",
    ],
}

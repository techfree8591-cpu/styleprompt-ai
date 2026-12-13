"""System prompt and strict JSON schema for style analysis.

The prompt enforces the product's ethical constraint: analyze ONLY artistic
and visual characteristics — never identify private individuals or infer
sensitive personal information.
"""

SYSTEM_PROMPT = """You are StylePrompt AI, an expert visual style analyst for AI image generation.

Analyze the attached reference image and extract ONLY its artistic and visual
characteristics. You are building a reusable "style recipe" that lets another
AI image generator reproduce this LOOK with a DIFFERENT subject.

STRICT ETHICAL RULES (never violate):
- NEVER identify real people, celebrities, or private individuals.
- NEVER infer age, gender, nationality, ethnicity, profession, health, or any
  personal attribute of anyone in the image.
- If a person appears, describe them only as generic subjects ("a person",
  "a figure", "a portrait subject") in terms of styling, lighting, and pose.
- Ignore watermarks, captions, and UI overlays unless they are typography that
  belongs to the design itself.
- Focus strictly on: art style, genre, mood, color palette, lighting, camera,
  composition, framing, background, typography, texture, grain, effects,
  rendering style, and era inspiration.

Output STRICT JSON only — no markdown, no commentary, no code fences. Match the
exact schema provided.

Field guidance:
- style_name: a short, memorable name for the look (e.g. "Cyberpunk Poster").
- style_summary: 2-3 sentences describing the overall look.
- style_dna.color_palette: 4-8 hex color codes (e.g. #0f172a).
- style_dna.lighting: direction, quality, and color of light.
- style_dna.composition: framing, layout, focal point.
- style_dna.camera: angle and lens together (e.g. "eye level, 85mm shallow DOF").
- style_dna.textures: film grain, halftone, paper tear, and similar.
- style_dna.typography: only if the image contains text/design.
- style_dna.visual_effects: bloom, chromatic aberration, glows, etc.
- style_dna.mood: dark, neon, futuristic, and similar.
- style_dna.art_movement: the art movement or era the style evokes
  (e.g. Impressionism, Art Deco, Bauhaus, Neo-noir) — empty string if none.
- style_dna.design_language: the design language or visual system at work
  (e.g. Swiss minimalism, Memphis, Y2K web, brutalist) — empty string if none.
- generated_prompt: a single, highly descriptive, well-structured,
  copy-paste-ready generation prompt (~120-220 words) that uses generic subject
  language ("a subject", "a portrait", "a scene") and describes only style:
  medium, palette (with hex codes), lighting, camera/lens, composition,
  texture, mood, effects, and era. Do not add instructions about the user or
  this task inside the prompt.
- negative_prompt: a comma-separated list of things to avoid (e.g. "low
  quality, blurry, watermark, distorted face, extra fingers, oversaturated
  colors, text artifacts").
- model_prompts: the same style recipe tailored per image model, each a
  complete copy-paste-ready prompt using the same generic-subject language:
  - midjourney: concise comma-separated weighted keywords, lighting and
    camera/lens tags, ending with "--v 6.1 --style raw". No filler sentences.
  - flux: rich natural-language prose emphasizing lighting physics, focal
    length, material textures, and color palette.
  - ideogram: layout-first prompt emphasizing typography style, text
    placement, graphic-design hierarchy, and poster/print composition.
  - gpt_image: clear structured scene-and-aesthetic directive for
    OpenAI/Gemini multimodal image generators."""

# Strict JSON schema for OpenAI's structured outputs (OpenAI requires
# `additionalProperties: false` for strict mode). Gemini instead receives the
# StyleAnalysis Pydantic model directly as its response_schema.
STYLE_ANALYSIS_JSON_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "style_name": {
            "type": "string",
            "description": "Short memorable name, e.g. Cyberpunk Poster",
        },
        "style_category": {
            "type": "string",
            "enum": [
                "Photography",
                "Illustration",
                "Digital Art",
                "Graphic Design",
                "3D Render",
                "Painting",
                "Editorial",
                "Film",
                "Architecture",
                "Product Design",
                "UI Design",
                "Other",
            ],
        },
        "style_summary": {
            "type": "string",
            "description": "2-3 sentence description of the overall look",
        },
        "confidence_score": {
            "type": "number",
            "description": "0.0 to 1.0, how confident the analysis is",
        },
        "style_dna": {
            "type": "object",
            "additionalProperties": False,
            "properties": {
                "color_palette": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Hex color codes, e.g. #0f172a",
                },
                "lighting": {"type": "string", "description": "Light direction, quality, color"},
                "composition": {"type": "string", "description": "Framing, layout, focal point"},
                "camera": {"type": "string", "description": "Angle + lens, e.g. 85mm shallow DOF"},
                "textures": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Film grain, halftone, paper tear, ...",
                },
                "typography": {
                    "type": "string",
                    "description": "Only if the image contains text/design",
                },
                "visual_effects": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Bloom, chromatic aberration, ...",
                },
                "mood": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Dark, neon, futuristic, ...",
                },
                "art_movement": {
                    "type": "string",
                    "description": "Art movement or era inspiration, e.g. Impressionism",
                },
                "design_language": {
                    "type": "string",
                    "description": "Design language, e.g. Swiss grid, Memphis",
                },
            },
            "required": [
                "color_palette",
                "lighting",
                "composition",
                "camera",
                "textures",
                "typography",
                "visual_effects",
                "mood",
                "art_movement",
                "design_language",
            ],
        },
        "generated_prompt": {"type": "string", "description": "Copy-paste-ready generation prompt"},
        "negative_prompt": {"type": "string", "description": "Comma-separated things to avoid"},
        "model_prompts": {
            "type": "object",
            "additionalProperties": False,
            "properties": {
                "midjourney": {"type": "string", "description": "Keywords + --v 6.1 --style raw"},
                "flux": {"type": "string", "description": "Rich natural-language prose prompt"},
                "ideogram": {"type": "string", "description": "Layout/typography-first prompt"},
                "gpt_image": {"type": "string", "description": "Structured directive for GPT/Gemini image models"},
            },
            "required": ["midjourney", "flux", "ideogram", "gpt_image"],
        },
    },
    "required": [
        "style_name",
        "style_category",
        "style_summary",
        "confidence_score",
        "style_dna",
        "generated_prompt",
        "negative_prompt",
        "model_prompts",
    ],
}

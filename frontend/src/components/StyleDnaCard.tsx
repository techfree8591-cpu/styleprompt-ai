import { Camera, GalleryHorizontalEnd, Landmark, Layers, Palette, Type, Wand2 } from "lucide-react";
import type { StyleDna } from "../types";
import { Badge } from "./ui/Badge";
import { useToast } from "../context/ToastContext";

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
        <span className="text-brand-400">{icon}</span>
        {title}
      </h4>
      {children}
    </div>
  );
}

function Chips({ values }: { values: string[] }) {
  if (!values.length) return <p className="text-sm text-zinc-500">—</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map((v) => (
        <Badge key={v}>{v}</Badge>
      ))}
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <p className="text-sm text-zinc-300">
      <span className="font-medium text-zinc-500">{label}: </span>
      {value}
    </p>
  );
}

export function StyleDnaCard({ dna }: { dna: StyleDna }) {
  const { toast } = useToast();

  const copyColor = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      toast(`Copied ${hex}`);
    } catch {
      toast("Could not copy color.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <Section icon={<Palette className="size-3.5" />} title="Color palette">
        {dna.color_palette.length ? (
          <div className="flex flex-wrap gap-2">
            {dna.color_palette.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => copyColor(hex)}
                title={`${hex} (click to copy)`}
                className="group flex items-center gap-2 rounded-full border border-white/10 bg-black/30 py-1 pl-1 pr-3 transition hover:border-brand-400/50"
              >
                <span
                  className="size-6 rounded-full border border-white/20"
                  style={{ backgroundColor: hex }}
                />
                <span className="font-mono text-xs text-zinc-300 group-hover:text-white">{hex}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-zinc-500">—</p>
        )}
      </Section>

      <Section icon={<Layers className="size-3.5" />} title="Mood">
        <Chips values={dna.mood} />
      </Section>

      <Section icon={<Wand2 className="size-3.5" />} title="Lighting">
        <Line label="Setup" value={dna.lighting} />
      </Section>

      <Section icon={<Camera className="size-3.5" />} title="Camera & composition">
        <Line label="Camera" value={dna.camera} />
        <Line label="Composition" value={dna.composition} />
      </Section>

      <Section icon={<Layers className="size-3.5" />} title="Textures">
        <Chips values={dna.textures} />
      </Section>

      <Section icon={<Wand2 className="size-3.5" />} title="Visual effects">
        <Chips values={dna.visual_effects} />
      </Section>

      <Section icon={<Type className="size-3.5" />} title="Typography">
        <Line label="Style" value={dna.typography} />
      </Section>

      <Section icon={<Landmark className="size-3.5" />} title="Art movement">
        <Line label="Movement" value={dna.art_movement} />
      </Section>

      <Section icon={<GalleryHorizontalEnd className="size-3.5" />} title="Design language">
        <Line label="Language" value={dna.design_language} />
      </Section>
    </div>
  );
}

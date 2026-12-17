"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { LoopVideo } from "@/components/home/LoopVideo";
import { mockCorner, type Media } from "./media";

// A large rounded photo or looping clip with an optional product mock-up floating over a corner: the
// homepage's media language for inner pages (heroes and rows). `priority` only for above-the-fold photos.
export function MediaBlock({ media, mock, priority, ratio = "4 / 3", className }: { media: Media; mock?: ReactNode; priority?: boolean; ratio?: string; className?: string }) {
  return (
    <div className={className ? `ipMedia ${className}` : "ipMedia"} data-mock={mockCorner(media)} style={{ ["--ip-ar" as string]: ratio }}>
      {media.kind === "clip" ? (
        <LoopVideo name={media.name} width={media.w} height={media.h} />
      ) : (
        <div className="ipVid">
          <Image src={`/landing/photos/${media.name}.webp`} width={media.w} height={media.h} sizes="(max-width: 960px) 94vw, 50vw" alt={media.alt} {...(priority ? { priority: true } : { loading: "lazy" as const })} />
        </div>
      )}
      {mock ? <div className="ipMediaMock">{mock}</div> : null}
    </div>
  );
}

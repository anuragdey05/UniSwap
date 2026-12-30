"use client";

import { useState } from "react";
import type { Category, Photo } from "@/lib/market/types";
import { ItemPicture } from "@/components/ui/bits";

export function Gallery({ photos, title, category }: { photos: Photo[]; title: string; category: Category }) {
  const [index, setIndex] = useState(0);
  return (
    <div className="gallery">
      <div className="gallery-main"><ItemPicture photo={photos[index] ?? null} title={title} category={category} eager /></div>
      {photos.length > 1 && (
        <div className="thumbs">
          {photos.map((photo, n) => (
            <button key={photo.path} type="button" aria-label={`Show photo ${n + 1} of ${photos.length}`} aria-current={n === index ? "true" : undefined} onClick={() => setIndex(n)}>
              <ItemPicture photo={{ ...photo, alt: "" }} title={title} category={category} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

import { Star } from "@phosphor-icons/react/dist/ssr";
import Image from "next/image";
import type { Category, Person, Photo } from "@/lib/market/types";

export function Avatar({ person, large }: { person: Person; large?: boolean }) {
  const initials = person.name.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
  return (
    <span className={large ? "avatar avatar-large" : "avatar"} aria-hidden="true">
      {person.avatarUrl ? <Image src={person.avatarUrl} alt="" width={72} height={72} unoptimized /> : initials}
    </span>
  );
}

/** The photo, or a paper notice in the category's colour when there isn't one. */
export function ItemPicture({ photo, title, category, eager }: { photo: Photo | null; title: string; category: Category; eager?: boolean }) {
  if (photo) return <Image src={photo.url} alt={photo.alt} width={photo.width} height={photo.height} loading={eager ? "eager" : "lazy"} unoptimized />;
  return <span className="paper notice" data-cat={category.slug} aria-hidden="true"><span>{title}</span></span>;
}

export function Thumb({ photo, category }: { photo: Photo | null; category: Category }) {
  return (
    <span className="thumb paper" data-cat={category.slug} aria-hidden="true">
      {photo && <Image src={photo.url} alt="" width={photo.width} height={photo.height} unoptimized />}
    </span>
  );
}

export function Stars({ rating }: { rating: number }) {
  return (
    <span className="stars" role="img" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={16} weight={n <= Math.round(rating) ? "fill" : "regular"} />)}
    </span>
  );
}

export function Blank({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="blank">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Bone({ height, width }: { height: string; width?: string }) {
  return <div className="bone" style={{ height, width }} />;
}

export function LoadingRows({ label }: { label: string }) {
  return (
    <main className="main narrow stack" role="status" aria-label={label}>
      <Bone height="2.5rem" width="12rem" />
      {[1, 2, 3, 4].map((n) => <Bone key={n} height="4.5rem" />)}
    </main>
  );
}

import { Bone } from "@/components/ui/bits";

export default function Loading() {
  return (
    <main className="main" role="status" aria-label="Loading listings">
      <div className="grid">
        {Array.from({ length: 8 }, (_, n) => (
          <div key={n} className="stack-tight"><div className="bone card-pic" /><Bone height="1.5rem" width="45%" /><Bone height="1rem" width="80%" /></div>
        ))}
      </div>
    </main>
  );
}

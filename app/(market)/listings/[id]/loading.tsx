import { Bone } from "@/components/ui/bits";

export default function Loading() {
  return (
    <main className="main item" role="status" aria-label="Loading listing">
      <div className="bone gallery-main" />
      <div className="stack"><Bone height="2.5rem" /><Bone height="14rem" /><Bone height="3rem" width="70%" /></div>
    </main>
  );
}

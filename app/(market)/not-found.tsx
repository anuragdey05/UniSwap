import Link from "next/link";
import { Blank } from "@/components/ui/bits";

export default function NotFound() {
  return (
    <main className="main">
      <Blank title="This isn't here any more" action={<Link className="btn btn-main" href="/">Browse listings</Link>}>
        The item may have been removed, or the link may be wrong.
      </Blank>
    </main>
  );
}

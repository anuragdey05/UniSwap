import Link from "next/link";
import { Blank } from "@/components/ui/bits";

export default function NotFound() {
  return (
    <main className="main">
      <Blank title="There is no page at this address" action={<Link className="btn btn-main" href="/">Go to UniSwap</Link>}>Check the link and try again.</Blank>
    </main>
  );
}

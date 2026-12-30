import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { MyProfileTools, PersonTools } from "@/components/account/profile-tools";
import { ListingGrid } from "@/components/browse/listing-card";
import { Avatar, Blank, Stars } from "@/components/ui/bits";
import { monthAndYear, shortDate } from "@/lib/format";
import { getProfile, getViewer } from "@/lib/market/queries";

const load = cache(getProfile);

export async function generateMetadata({ params }: PageProps<"/people/[id]">): Promise<Metadata> {
  return { title: (await load((await params).id))?.name ?? "Profile not found" };
}

export default async function PersonPage({ params }: PageProps<"/people/[id]">) {
  const [profile, viewer] = await Promise.all([load((await params).id), getViewer()]);
  if (!viewer) redirect("/login");
  if (!profile) notFound();
  const first = profile.name.split(" ")[0];

  return (
    <main className="main">
      <div className="profile-head">
        <Avatar person={profile} large />
        <div>
          <h1>{profile.name}</h1>
          <p className="muted">Joined {monthAndYear(profile.joinedAt)}. {profile.completedSales} {profile.completedSales === 1 ? "item" : "items"} sold.</p>
          {profile.rating !== null && <p><Stars rating={profile.rating} /> {profile.rating} from {profile.ratingCount} {profile.ratingCount === 1 ? "review" : "reviews"}</p>}
          {profile.bio && <p className="prose">{profile.bio}</p>}
        </div>
        {profile.isMe ? <MyProfileTools name={profile.name} bio={profile.bio} email={viewer.email} isAdmin={viewer.isAdmin} /> : <PersonTools id={profile.id} name={profile.name} blocked={profile.blockedByMe} />}
      </div>

      <section className="group">
        <h2>{profile.isMe ? "Your listings" : `Listed by ${first}`}</h2>
        {profile.listings.length ? <ListingGrid listings={profile.listings} own={profile.isMe} />
          : profile.isMe ? <Blank title="Nothing for sale" action={<Link className="btn btn-main" href="/sell">Sell an item</Link>} />
          : <p className="muted">{first} has nothing for sale right now.</p>}
      </section>

      <section className="group narrow">
        <h2>Reviews</h2>
        {profile.reviews.length ? (
          <ul className="reviews">
            {profile.reviews.map((review) => (
              <li key={review.id}><p><Stars rating={review.rating} /> <strong>{review.author.name}</strong> <span className="muted">{shortDate(review.createdAt)}</span></p>{review.body && <p className="prose">{review.body}</p>}</li>
            ))}
          </ul>
        ) : <p className="muted">Reviews appear after a completed deal.</p>}
      </section>
    </main>
  );
}

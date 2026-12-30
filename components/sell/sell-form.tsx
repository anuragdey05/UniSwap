"use client";

import { ArrowLeft, Camera, Trash } from "@phosphor-icons/react/dist/ssr";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { conditionNames, parseRupees } from "@/lib/format";
import { saveListing } from "@/lib/market/actions";
import { uploadPhoto } from "@/lib/market/photos";
import type { Category, EditableListing, ItemCondition, ListingFormat, ListingInput, Photo } from "@/lib/market/types";
import { MoneyField, SelectField, TextArea, TextField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useSubmit } from "@/components/ui/use-submit";

const MAX_PHOTOS = 5;
const durations = [[24, "1 day"], [72, "3 days"], [120, "5 days"], [168, "7 days"]] as const;

export function SellForm({ categories, listing }: { categories: Category[]; listing?: EditableListing }) {
  const router = useRouter();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const { pending, error, setError, fieldErrors, setFieldErrors, submit } = useSubmit();
  const [format, setFormat] = useState<ListingFormat>(listing?.format ?? "fixed_price");
  const [photos, setPhotos] = useState<Photo[]>(listing?.photos ?? []);
  const [uploading, setUploading] = useState(0);
  const [photoError, setPhotoError] = useState<string>();
  const live = listing?.status === "published";
  const locked = listing?.termsLocked ?? false;

  async function addPhotos(files: File[]) {
    const room = MAX_PHOTOS - photos.length - uploading;
    const chosen = files.slice(0, room);
    setPhotoError(files.length > room ? `You can add up to ${MAX_PHOTOS} photos, so some were left out.` : undefined);
    setUploading((n) => n + chosen.length);
    await Promise.all(chosen.map(async (file) => {
      try {
        const photo = await uploadPhoto(file);
        setPhotos((current) => [...current, { ...photo, alt: "" }]);
      } catch (problem) {
        setPhotoError(problem instanceof Error ? problem.message : `${file.name} didn't upload. Try again.`);
      } finally {
        setUploading((n) => n - 1);
      }
    }));
  }

  function save(publish: boolean) {
    const form = new FormData(formRef.current!);
    const text = (key: string) => String(form.get(key) ?? "").trim();
    const errors: Record<string, string> = {};
    const money = (key: string, required: boolean) => {
      const amount = parseRupees(text(key));
      if (amount === null && (required || text(key))) errors[key] = "Enter an amount, such as 1500.";
      return amount;
    };

    const title = text("title");
    const description = text("description");
    if (title.length < 3) errors.title = "Use at least 3 characters.";
    if (description.length < 10) errors.description = "Write at least 10 characters.";
    if (!text("category")) errors.category = "Choose a category.";
    if (!text("condition")) errors.condition = "Choose the condition.";

    const price = format === "fixed_price" ? money("price", true) : null;
    let auction: ListingInput["auction"] = null;
    if (format === "auction" && locked) auction = listing!.auction;
    else if (format === "auction") {
      const startPrice = money("startPrice", true);
      const increment = money("increment", true);
      const reservePrice = money("reservePrice", false);
      const buyNowPrice = money("buyNowPrice", false);
      if (startPrice && reservePrice && reservePrice < startPrice) errors.reservePrice = "Set this at or above the starting price.";
      if (startPrice && buyNowPrice && buyNowPrice <= startPrice) errors.buyNowPrice = "Set this above the starting price.";
      auction = { startPrice: startPrice ?? 0, increment: increment ?? 0, reservePrice, buyNowPrice, durationHours: Number(text("durationHours")) };
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError("Check the highlighted fields.");
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }

    const input: ListingInput = {
      id: listing?.id, publish, title, description, category: text("category"), condition: text("condition") as ItemCondition, format, price,
      acceptsOffers: format === "fixed_price" && form.has("acceptsOffers"), handoffLocation: text("handoffLocation") || null, auction,
      photos: photos.map((photo, n) => ({ ...photo, alt: `${title}, photo ${n + 1}` })),
    };
    submit(() => saveListing(input), ({ id }) => {
      toast(live ? "Changes saved" : publish ? "Published" : "Draft saved");
      router.push(publish || live ? `/listings/${id}` : "/activity?view=selling");
    });
  }

  return (
    <form ref={formRef} className="sell" noValidate onSubmit={(event) => { event.preventDefault(); save(true); }} onInput={(event) => {
      // Clear a field's error as soon as it is changed.
      const { name } = event.target as HTMLInputElement;
      if (!fieldErrors[name]) return;
      const { [name]: _fixed, ...rest } = fieldErrors;
      setFieldErrors(rest);
      if (!Object.keys(rest).length) setError(null);
    }}>
      <section aria-labelledby="photos-title">
        <div>
          <h2 id="photos-title">Photos</h2>
          <p className="muted">Up to {MAX_PHOTOS}. The first one is the cover. Show any damage clearly.</p>
        </div>
        <ul className="photos">
          {photos.map((photo, n) => (
            <li key={photo.path}>
              <Image src={photo.url} alt={`Photo ${n + 1}`} width={photo.width} height={photo.height} unoptimized />
              {n === 0 && <span className="cover">Cover</span>}
              <div className="photo-tools">
                {n > 0 ? <button type="button" aria-label={`Move photo ${n + 1} earlier`} onClick={() => setPhotos((all) => all.with(n - 1, all[n]).with(n, all[n - 1]))}><ArrowLeft size={18} weight="bold" /></button> : <span />}
                <button type="button" aria-label={`Remove photo ${n + 1}`} onClick={() => setPhotos((all) => all.filter((p) => p !== photo))}><Trash size={18} weight="bold" /></button>
              </div>
            </li>
          ))}
          {Array.from({ length: uploading }, (_, n) => <li key={`up-${n}`} className="bone" role="status" aria-label="Uploading photo" />)}
          {photos.length + uploading < MAX_PHOTOS && (
            <li style={{ background: "none" }}>
              <label className="photo-add">
                <Camera size={24} weight="bold" aria-hidden="true" />Add photos
                <input className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = "";
                  void addPhotos(files);
                }} />
              </label>
            </li>
          )}
        </ul>
        {photoError && <p className="error-text" role="alert">{photoError}</p>}
      </section>

      <section aria-labelledby="item-title">
        <h2 id="item-title">The item</h2>
        <TextField label="Title" name="title" maxLength={100} defaultValue={listing?.title} error={fieldErrors.title} placeholder="Study table and chair" />
        <div className="two">
          <SelectField label="Category" name="category" defaultValue={listing?.category ?? ""} error={fieldErrors.category}>
            <option value="" disabled>Choose one</option>
            {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </SelectField>
          <SelectField label="Condition" name="condition" defaultValue={listing?.condition ?? ""} error={fieldErrors.condition}>
            <option value="" disabled>Choose one</option>
            {Object.entries(conditionNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </SelectField>
        </div>
        <TextArea label="Description" name="description" maxLength={3000} defaultValue={listing?.description} error={fieldErrors.description} hint="Say how old it is, what is included and anything that doesn't work." />
        <TextField label="Where to meet (optional)" name="handoffLocation" maxLength={120} defaultValue={listing?.handoffLocation ?? ""} error={fieldErrors.handoffLocation} hint="Pick a busy spot on campus, such as the library entrance." />
      </section>

      <section aria-labelledby="price-title">
        <h2 id="price-title">Price</h2>
        <fieldset className="choice" disabled={live}>
          <legend className="visually-hidden">How do you want to sell it?</legend>
          <label><input type="radio" name="format" value="fixed_price" checked={format === "fixed_price"} onChange={() => setFormat("fixed_price")} /><span><strong>Fixed price</strong><small>The first buyer gets it</small></span></label>
          <label><input type="radio" name="format" value="auction" checked={format === "auction"} onChange={() => setFormat("auction")} /><span><strong>Auction</strong><small>The highest bid wins</small></span></label>
        </fieldset>

        {format === "fixed_price" ? (
          <>
            <MoneyField label="Price" name="price" defaultValue={listing?.price ?? ""} error={fieldErrors.price} />
            <label className="check"><input type="checkbox" name="acceptsOffers" defaultChecked={listing?.acceptsOffers ?? true} /><span>Accept offers<small>Buyers can suggest a lower price. You choose whether to take it.</small></span></label>
          </>
        ) : locked ? <p className="muted">The auction is live, so its prices and closing time can&apos;t change.</p> : (
          <>
            <div className="two">
              <MoneyField label="Starting price" name="startPrice" defaultValue={listing?.auction?.startPrice ?? ""} error={fieldErrors.startPrice} />
              <MoneyField label="Bid step" name="increment" defaultValue={listing?.auction?.increment ?? 50} error={fieldErrors.increment} />
            </div>
            <SelectField label="Runs for" name="durationHours" defaultValue={listing?.auction?.durationHours ?? 72}>
              {durations.map(([hours, name]) => <option key={hours} value={hours}>{name}</option>)}
            </SelectField>
            <MoneyField label="Reserve price (optional)" name="reservePrice" defaultValue={listing?.auction?.reservePrice ?? ""} error={fieldErrors.reservePrice} hint="The item won't sell below this. Buyers see only whether it is met." />
            <MoneyField label="Buy now price (optional)" name="buyNowPrice" defaultValue={listing?.auction?.buyNowPrice ?? ""} error={fieldErrors.buyNowPrice} hint="Someone can pay this to end the auction early, until the first bid." />
          </>
        )}
      </section>

      <div className="sell-foot">
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="btn-row">
          <button className="btn btn-main" disabled={pending || uploading > 0}>{uploading ? "Uploading photos…" : pending ? "Saving…" : live ? "Save changes" : "Publish"}</button>
          {!live && <button type="button" className="btn" disabled={pending || uploading > 0} onClick={() => save(false)}>Save draft</button>}
        </div>
      </div>
    </form>
  );
}

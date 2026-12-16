import { FormEvent, useEffect, useState } from "react";
import { Wine, createWine, listWines, uploadImage } from "./api";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export default function App() {
  const [view, setView] = useState<"catalog" | "add">("catalog");
  return (
    <main>
      <header>
        <h1>🍷 Wine Library</h1>
        <nav>
          <button className={view === "catalog" ? "active" : ""} onClick={() => setView("catalog")}>Catalog</button>
          <button className={view === "add" ? "active" : ""} onClick={() => setView("add")}>Add Wine</button>
        </nav>
      </header>
      {view === "catalog" ? <Catalog /> : <AddWine />}
    </main>
  );
}

function Catalog() {
  const [wines, setWines] = useState<Wine[] | null>(null);
  const [error, setError] = useState("");

  const load = () => {
    setError("");
    setWines(null);
    listWines().then(setWines).catch((e) => setError(e.message));
  };
  useEffect(load, []);

  return (
    <section>
      <button onClick={load}>Refresh</button>
      {error && <p className="error">{error}</p>}
      {!wines && !error && <p>Loading…</p>}
      {wines?.length === 0 && <p className="empty">No wines yet. Use “Add Wine” to save your first discovery.</p>}
      <div className="grid">
        {wines?.map((wine) => (
          <article key={wine.id} className="card">
            {wine.imageUrl ? <img src={wine.imageUrl} alt={wine.name} /> : <div className="no-image">No photo</div>}
            <h2>{wine.name}</h2>
            {(wine.winery || wine.region) && <p className="meta">{[wine.winery, wine.region].filter(Boolean).join(" · ")}</p>}
            {wine.description && <p>{wine.description}</p>}
            {wine.purchaseLocation && <p className="meta">Buy at: {wine.purchaseLocation}</p>}
            {wine.purchaseUrl && <a href={wine.purchaseUrl} target="_blank" rel="noopener noreferrer">Purchase online ↗</a>}
            <p className="date">Added {new Date(wine.createdAt).toLocaleDateString()}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function AddWine() {
  const [status, setStatus] = useState<{ kind: "success" | "error" | "busy"; text: string } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form)) as Record<string, string | File>;
    const photo = data.photo as File;
    const name = (data.name as string).trim();

    if (!name) return setStatus({ kind: "error", text: "Wine name is required." });
    if (photo.size > MAX_IMAGE_BYTES) return setStatus({ kind: "error", text: "Photo must be 5 MB or smaller." });

    try {
      setStatus({ kind: "busy", text: photo.size ? "Uploading photo…" : "Saving…" });
      const imageKey = photo.size ? await uploadImage(photo) : undefined;
      setStatus({ kind: "busy", text: "Saving…" });
      await createWine({
        name,
        description: data.description as string,
        winery: data.winery as string,
        region: data.region as string,
        purchaseLocation: data.purchaseLocation as string,
        purchaseUrl: data.purchaseUrl as string,
        imageKey,
      });
      form.reset();
      setStatus({ kind: "success", text: `Saved “${name}”. Open the Catalog to see it.` });
    } catch (e) {
      setStatus({ kind: "error", text: (e as Error).message });
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <label>Wine name *<input name="name" required maxLength={200} /></label>
      <label>Photo<input name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/gif" /></label>
      <label>Description / tasting notes<textarea name="description" rows={4} maxLength={2000} /></label>
      <label>Winery / producer<input name="winery" maxLength={200} /></label>
      <label>Country / region<input name="region" maxLength={200} /></label>
      <label>Where to buy<input name="purchaseLocation" maxLength={200} /></label>
      <label>Purchase URL<input name="purchaseUrl" type="url" placeholder="https://…" /></label>
      <button type="submit" disabled={status?.kind === "busy"}>Save wine</button>
      {status && <p className={status.kind}>{status.text}</p>}
    </form>
  );
}

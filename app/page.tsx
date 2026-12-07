import { Catalog } from "@/components/catalog";

export default function HomePage() {
  return (
    <main>
      <section className="border-b border-line">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-pine">Community shelf</p>
          <h1 className="mt-3 max-w-2xl font-serif text-5xl leading-tight tracking-tight text-ink">
            Borrow what your neighbors already own.
          </h1>
          <p className="mt-4 max-w-xl text-lg text-muted">
            The public catalog shows an item&apos;s name and category. Who owns it stays off this page until you
            send a request.
          </p>
        </div>
      </section>
      <Catalog />
    </main>
  );
}

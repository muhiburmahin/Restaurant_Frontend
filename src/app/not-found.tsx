import { ButtonLink } from "@/components/ui/button";
import { Field, TextInput } from "@/components/ui/field";
export default function NotFound() {
  return (
    <main className="container-x flex min-h-[70dvh] flex-col items-center justify-center py-20 text-center">
      <p className="eyebrow">404 — off the menu</p>
      <h1 className="mt-3 font-display text-4xl font-semibold sm:text-5xl">This page left the pass without us.</h1>
      <p className="mt-4 max-w-md text-lg text-ink-muted">The page you wanted is not here. A table and the menu, however, are very much available.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <ButtonLink href="/reservations" size="lg">Book a Table</ButtonLink>
        <ButtonLink href="/menu" size="lg" variant="secondary">View Menu</ButtonLink>
      </div>
      <form action="/menu" className="mt-10 w-full max-w-sm text-left">
        <Field id="nf-search" label="Search the menu">
          <TextInput id="nf-search" name="q" type="search" autoComplete="off" placeholder="e.g. salmon" />
        </Field>
      </form>
    </main>
  );
}

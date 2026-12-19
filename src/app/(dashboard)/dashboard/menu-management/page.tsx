"use client";
import { Plus, Search, Utensils } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { LoadMore, useLoadMore } from "@/components/shared/load-more";
import { Field, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Badge, EmptyState } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { AdminHead, Cell, FilterTabs, LoadBanner, Panel, StatCard, StatusBadge, Toggle, focusFirstInvalid, tdCls, thCls } from "@/features/admin/shared";
import {
  archiveDish, fetchAllergenRecords, fetchDietaryRecords, fetchMenuCategories, fetchMenuItems,
  patchDishPrice, saveDish, setDishSoldOut, type AdminDish, type AllergenLabel,
  type DietaryLabel, type MenuCategoryRow, type TagRecord,
} from "@/features/admin/api";
import { apiErrorMessage } from "@/lib/api/client";
import { formatMinutes, formatPercent, money, moneyExact } from "@/lib/format";
import { CATEGORIES, DISHES } from "@/lib/sample/menu";
import { cn } from "@/lib/utils";

type Row = AdminDish;
// "fish" is offered in the UI but has no backend allergen code yet
// (saveDish drops it with a note), so it sits outside AllergenLabel.
const ALLERGENS = [
  "gluten", "dairy", "egg", "nuts", "fish", "shellfish", "soy",
] as const satisfies readonly (AllergenLabel | "fish")[];
const DIETARY = ["vegetarian", "vegan", "gluten-free"] as const satisfies
  readonly DietaryLabel[];
/** Dish drawer form; price/cost/prep stay text until submit. */
interface DishForm {
  name: string; price: string; costPrice: string; category: string;
  description: string; allergens: string[]; dietary: string[];
  prepMinutes: string;
}
interface DishDrawerProps {
  dish: Row | null; categories: MenuCategoryRow[];
  onClose: () => void; onSave: (r: Row, isNew: boolean) => void;
}

function priceError(v: string): string | undefined {
  const n = Number(v);
  if (!v.trim()) return "Enter a price, e.g. 24 or 24.50.";
  if (Number.isNaN(n)) return "Price must be a number, e.g. 24 or 24.50 — no $ sign needed.";
  if (n <= 0) return "Price must be more than $0 — use Sold out or Archive to take a dish off the menu.";
  if (n > 500) return "Price looks too high — maximum is $500. Check for a stray zero.";
  if (Math.round(n * 100) !== n * 100) return "Price can have at most 2 decimal places (cents).";
  return undefined;
}

const SAMPLE_ROWS: Row[] = DISHES.map((d) => ({
  ...d, archived: false, categoryId: d.category, status: d.isSoldOut ? "SOLD_OUT" : "LIVE",
}));
const SAMPLE_CATS: MenuCategoryRow[] = CATEGORIES.map((c, i) => ({
  id: c.id, slug: c.id, name: c.label, description: null, sortOrder: i, isActive: true,
}));

export default function AdminMenuPage() {
  const { toast } = useToast();
  const [dishes, setDishes] = useState<Row[]>(SAMPLE_ROWS);
  const [dishesTotal, setDishesTotal] = useState(SAMPLE_ROWS.length);
  const [categories, setCategories] = useState<MenuCategoryRow[]>(SAMPLE_CATS);
  const [categoriesTotal, setCategoriesTotal] = useState(SAMPLE_CATS.length);
  const [allergenRecords, setAllergenRecords] = useState<TagRecord[]>([]);
  const [dietaryRecords, setDietaryRecords] = useState<TagRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSample, setIsSample] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setLoadError(null);
    try {
      const [items, cats, allergens, dietary] = await Promise.all([
        fetchMenuItems(SAMPLE_ROWS), fetchMenuCategories(SAMPLE_CATS),
        fetchAllergenRecords(), fetchDietaryRecords(),
      ]);
      setDishes(items.data); setDishesTotal(items.total);
      setCategories(cats.data.items);
      setCategoriesTotal(cats.data.meta?.total ?? cats.data.items.length);
      setAllergenRecords(allergens.data.items); setDietaryRecords(dietary.data.items);
      setIsSample(items.isSample);
    } catch (e) { setLoadError(apiErrorMessage(e)); }
    finally { setLoading(false); }
  }, []);
  // Initial data load from the backend (external system sync).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  const replaceRow = (row: Row) => setDishes((ds) => ds.map((x) => x.id === row.id ? row : x));
  const dishesPager = useLoadMore({
    items: dishes, total: dishesTotal, enabled: !isSample && !loading,
    fetchPage: async (page) => {
      const r = await fetchMenuItems([], page);
      return { items: r.data, total: r.total };
    },
    getId: (d) => d.id,
    onAppend: (items, total) => { setDishes(items); setDishesTotal(total); },
  });
  const categoriesPager = useLoadMore({
    items: categories, total: categoriesTotal, enabled: !isSample && !loading,
    fetchPage: async (page) => {
      const r = await fetchMenuCategories([], page);
      return { items: r.data.items, total: r.data.meta?.total ?? r.data.items.length };
    },
    getId: (c) => c.id,
    onAppend: (items, total) => { setCategories(items); setCategoriesTotal(total); },
  });
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("all");
  const [editingPrice, setEditingPrice] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState("");
  const [priceErr, setPriceErr] = useState<string | undefined>();
  const [drawer, setDrawer] = useState<Row | "new" | null>(null);

  const live = useMemo(() => dishes.filter((d) => !d.archived), [dishes]);
  const soldOut = live.filter((d) => d.isSoldOut);
  const shown = live.filter((d) =>
    (cat === "all" || d.category === cat) &&
    (d.name + d.description).toLowerCase().includes(query.trim().toLowerCase()));

  const catCounts = useMemo(() => {
    const c: Record<string, number> = { all: live.length };
    for (const d of live) c[d.category] = (c[d.category] ?? 0) + 1;
    return c;
  }, [live]);

  function savePrice(d: Row): void {
    const err = priceError(priceDraft);
    if (err) { setPriceErr(err); document.getElementById(`price-${d.id}`)?.focus(); return; }
    const n = Number(priceDraft);
    void patchDishPrice(d, n).then((r) => {
      replaceRow(r.data); setEditingPrice(null); setPriceErr(undefined);
      toast(`${d.name} price updated to ${moneyExact(n)} — live on the public menu now.`);
    }).catch((e) => { setPriceErr(apiErrorMessage(e)); });
  }

  const priceCell = (d: Row) => editingPrice === d.id ? (
    <div className="min-w-44">
      <label htmlFor={`price-${d.id}`} className="sr-only">Price for {d.name} in dollars</label>
      <div className="flex items-center gap-1.5">
        <span aria-hidden className="font-semibold">$</span>
        <TextInput id={`price-${d.id}`} inputMode="decimal" value={priceDraft} error={priceErr}
          className="min-h-11 px-3 py-2" onChange={(e) => setPriceDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") savePrice(d); if (e.key === "Escape") setEditingPrice(null); }} />
      </div>
      {priceErr && <p role="alert" className="mt-1 text-sm font-medium text-error">{priceErr}</p>}
      <div className="mt-1.5 flex gap-1.5">
        <Button size="sm" onClick={() => savePrice(d)}>Save</Button>
        <Button size="sm" variant="ghost" onClick={() => { setEditingPrice(null); setPriceErr(undefined); }}>Cancel</Button>
      </div>
    </div>
  ) : (
    <button className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 font-semibold underline-offset-4 hover:bg-surface hover:underline"
      aria-label={`Edit price for ${d.name}, currently ${moneyExact(d.price)}`}
      onClick={() => { setEditingPrice(d.id); setPriceDraft(String(d.price)); setPriceErr(undefined); }}>
      {moneyExact(d.price)} <span className="text-[12px] font-medium text-gold-text">edit</span>
    </button>
  );

  const liveToggle = (d: Row) => (
    <Toggle label={d.isSoldOut ? "Sold out" : "Live"} ariaLabel={`${d.name} on the public menu`} checked={!d.isSoldOut}
      onChange={(v) => {
        void setDishSoldOut(d, !v).then((r) => {
          replaceRow(r.data);
          toast(v ? `${d.name} is Live again on the public menu.` : `${d.name} marked Sold out (86'd) — guests see it greyed out.`);
        }).catch((e) => toast(apiErrorMessage(e), "error"));
      }} />
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <AdminHead eyebrow="Menu Manager" title="Menu, prices & the 86 board"
        line="Counts match the public menu exactly. Price and sold-out changes go live for guests immediately."
        action={<Button size="sm" onClick={() => setDrawer("new")}><Plus className="size-4" aria-hidden /> Add dish</Button>} />
      <LoadBanner loading={loading} error={loadError} isSample={isSample} onRetry={() => void load()} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Dishes on menu" value={String(live.length)} note={categories.map((c) => `${c.name} ${catCounts[c.id] ?? 0}`).join(" · ")} />
        <StatCard label="Live now" value={String(live.length - soldOut.length)} note="Orderable by guests" tone="good" />
        <StatCard label="Sold out (86'd)" value={String(soldOut.length)} note={soldOut.map((d) => d.name).join(", ") || "Nothing 86'd"} tone={soldOut.length ? "warn" : undefined} />
        <StatCard label="Archived" value={String(dishes.length - live.length)} note="Kept for history, never erased" />
      </div>

      {soldOut.length > 0 && (
        <section aria-label="86 board" className="rounded-lg border border-warning/50 bg-warning/10 p-5">
          <h2 className="font-display text-xl font-semibold">86 board — sold out tonight ({soldOut.length})</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {soldOut.map((d) => (
              <li key={d.id} className="flex items-center gap-2 rounded-full border border-warning/50 bg-background px-3 py-1.5 text-sm font-medium">
                {d.name}
                <button className="inline-flex min-h-11 items-center font-bold text-gold-text underline-offset-4 hover:underline"
                  onClick={() => {
                    void setDishSoldOut(d, false).then((r) => { replaceRow(r.data); toast(`${d.name} is Live again.`); })
                      .catch((e) => toast(apiErrorMessage(e), "error"));
                  }}>Bring back</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-muted" aria-hidden />
          <label htmlFor="menu-search" className="sr-only">Search dishes</label>
          <TextInput id="menu-search" type="search" autoComplete="off" placeholder="Search dishes…" className="pl-11" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>
      <FilterTabs label="Filter by category" value={cat} onChange={setCat}
        tabs={[{ id: "all", label: "All", count: catCounts.all },
          ...categories.map((c) => ({ id: c.id, label: c.name, count: catCounts[c.id] ?? 0 }))]} />
      <LoadMore shown={categories.length} total={categoriesTotal}
        label="menu categories" pager={categoriesPager} />

      <Panel title={`Dishes (${shown.length} shown)`}>
        {shown.length === 0 ? (
          <EmptyState icon={<Utensils className="size-8" aria-hidden />} title="No dishes match"
            line={`Nothing matches “${query}” in this category. Clear the search or add a new dish.`}
            action={<Button size="sm" variant="secondary" onClick={() => { setQuery(""); setCat("all"); }}>Clear search & filters</Button>} />
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-md border border-line lg:block">
              <table className="w-full border-collapse text-[15px]">
                <thead><tr className="border-b border-line">
                  <th scope="col" className={thCls}>Dish</th><th scope="col" className={thCls}>Category</th><th scope="col" className={thCls}>Price</th>
                  <th scope="col" className={thCls}>Cost / margin</th><th scope="col" className={thCls}>Allergens</th><th scope="col" className={thCls}>Live / sold out</th><th scope="col" className={thCls}>Actions</th>
                </tr></thead>
                <tbody>
                  {shown.map((d) => (
                    <tr key={d.id} className={cn("border-b border-line/60 last:border-0", d.isSoldOut && "opacity-70")}>
                      <td className={tdCls}><strong>{d.name}</strong>{d.badges.map((b) => <Badge key={b} tone="gold" className="ml-2">{b}</Badge>)}
                        <br /><span className="text-sm text-ink-muted">{d.dietary.join(", ") || "—"} · {d.prepMinutes == null ? "— min prep" : `${formatMinutes(d.prepMinutes)} prep`}</span></td>
                      <td className={tdCls}>{categories.find((c) => c.id === d.category)?.name ?? d.category}</td>
                      <td className={tdCls}>{priceCell(d)}</td>
                      <td className={tdCls}>{d.costPrice ? <>{moneyExact(d.costPrice)}<br /><span className="text-sm text-ink-muted">{formatPercent(((d.price - d.costPrice) / d.price) * 100, 0)} margin</span></> : "—"}</td>
                      <td className={tdCls}>{d.allergens.length ? d.allergens.join(", ") : "None listed"}</td>
                      <td className={tdCls}><div className="min-w-36">{liveToggle(d)}</div></td>
                      <td className={tdCls}>
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => setDrawer(d)}>Edit</Button>
                          <Button size="sm" variant="ghost" onClick={() => {
                            void archiveDish(d).then((r) => { replaceRow(r.data); toast(`${d.name} archived — off the menu, kept for order history.`); })
                              .catch((e) => toast(apiErrorMessage(e), "error"));
                          }}>Archive</Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="space-y-3 lg:hidden">
              {shown.map((d) => (
                <li key={d.id} className={cn("space-y-3 rounded-md border border-line p-4", d.isSoldOut && "opacity-80")}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-display text-xl font-semibold">{d.name}</p>
                    <StatusBadge status={d.isSoldOut ? "Sold out" : "Live"} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Cell label="Category">{categories.find((c) => c.id === d.category)?.name ?? d.category}</Cell>
                    <Cell label="Margin">{d.costPrice ? `${formatPercent(((d.price - d.costPrice) / d.price) * 100, 0)} (cost ${moneyExact(d.costPrice)})` : "—"}</Cell>
                    <Cell label="Allergens">{d.allergens.join(", ") || "None listed"}</Cell>
                    <Cell label="Dietary">{d.dietary.join(", ") || "—"}</Cell>
                  </div>
                  <div><p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Price</p>{priceCell(d)}</div>
                  {liveToggle(d)}
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setDrawer(d)}>Edit dish</Button>
                    <Button size="sm" variant="ghost" onClick={() => {
                      void archiveDish(d).then((r) => { replaceRow(r.data); toast(`${d.name} archived — off the menu, kept for order history.`); })
                        .catch((e) => toast(apiErrorMessage(e), "error"));
                    }}>Archive</Button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        <LoadMore shown={dishes.length} total={dishesTotal}
          label="dishes" pager={dishesPager} />
      </Panel>

      {drawer && (
        <DishDrawer dish={drawer === "new" ? null : drawer} categories={categories} onClose={() => setDrawer(null)}
          onSave={(row, isNew) => {
            const existing = isNew ? null : dishes.find((x) => x.id === row.id) ?? null;
            void saveDish(existing, {
              name: row.name, description: row.description, price: row.price, costPrice: row.costPrice,
              categoryId: row.category, allergens: row.allergens, dietary: row.dietary,
              prepMinutes: row.prepMinutes ?? 15,
            }, row, allergenRecords, dietaryRecords).then((r) => {
              setDishes((ds) => isNew ? [...ds, r.data] : ds.map((x) => x.id === r.data.id ? r.data : x));
              setDrawer(null);
              toast(isNew ? `${r.data.name} added to the menu at ${money(r.data.price)}.` : `${r.data.name} updated.`);
              if (!r.isSample && row.allergens.includes("fish"))
                toast("Note: fish is not a backend allergen code, so it was not saved.", "error");
            }).catch((e) => toast(apiErrorMessage(e), "error"));
          }} />
      )}
    </div>
  );
}

function DishDrawer({ dish, categories, onClose, onSave }: DishDrawerProps) {
  const [form, setForm] = useState<DishForm>({
    name: dish?.name ?? "", price: dish ? String(dish.price) : "", costPrice: dish?.costPrice ? String(dish.costPrice) : "",
    category: dish?.category ?? categories[0]?.id ?? "", description: dish?.description ?? "",
    allergens: dish?.allergens ?? [], dietary: dish?.dietary ?? [], prepMinutes: dish?.prepMinutes ? String(dish.prepMinutes) : "15",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const toggleIn = (key: "allergens" | "dietary", v: string): void =>
    setForm((f) => ({ ...f, [key]: f[key].includes(v) ? f[key].filter((x) => x !== v) : [...f[key], v] }));

  function submit(e: FormEvent): void {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (form.name.trim().length < 2) errs.name = "Enter the dish name (at least 2 characters).";
    const pe = priceError(form.price); if (pe) errs.price = pe;
    if (form.costPrice && (Number.isNaN(Number(form.costPrice)) || Number(form.costPrice) < 0))
      errs.costPrice = "Cost must be a number of $0 or more, e.g. 7.80.";
    if (form.costPrice && !errs.price && Number(form.costPrice) >= Number(form.price))
      errs.costPrice = "Cost is at or above the price — margin would be zero or negative. Check both numbers.";
    if (Object.keys(errs).length) { setErrors(errs); focusFirstInvalid(
      Object.fromEntries(Object.entries(errs).map(([k, v]) => [`dish-${k === "costPrice" ? "cost" : k}`, v])),
      ["dish-name", "dish-price", "dish-cost"]); return; }
    const slug = form.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    onSave({
      id: dish?.id ?? `d-${slug}`, slug: dish?.slug ?? slug, name: form.name.trim(),
      description: form.description.trim() || "Description coming with the client shoot.",
      price: Number(form.price), costPrice: form.costPrice ? Number(form.costPrice) : undefined,
      category: form.category, allergens: form.allergens, dietary: form.dietary,
      imageUrl: dish?.imageUrl ?? null, imageAlt: dish?.imageAlt ?? "",
      badges: dish?.badges ?? [], isSoldOut: dish?.isSoldOut ?? false,
      archived: dish?.archived ?? false, categoryId: form.category,
      status: dish?.status ?? "LIVE", version: dish?.version,
      orderableFor: dish?.orderableFor ?? ["pickup", "delivery"],
      prepMinutes: Number(form.prepMinutes) || 15,
    }, !dish);
  }

  return (
    <Modal title={dish ? `Edit ${dish.name}` : "Add a dish"} onClose={onClose} wide>
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="dish-name" label="Dish name" required error={errors.name}>
            <TextInput id="dish-name" value={form.name} error={errors.name} placeholder="Ember Steak"
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field id="dish-category" label="Category" required>
            <SelectInput id="dish-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </SelectInput>
          </Field>
          <Field id="dish-price" label="Price ($)" required error={errors.price}>
            <TextInput id="dish-price" inputMode="decimal" value={form.price} error={errors.price} placeholder="24.00"
              onChange={(e) => setForm({ ...form, price: e.target.value })} />
          </Field>
          <Field id="dish-cost" label="Cost price ($)" optional error={errors.costPrice} hint="Owner-only; drives the margin %.">
            <TextInput id="dish-cost" inputMode="decimal" value={form.costPrice} error={errors.costPrice} placeholder="7.80"
              onChange={(e) => setForm({ ...form, costPrice: e.target.value })} />
          </Field>
        </div>
        <Field id="dish-desc" label="Description" optional>
          <TextArea id="dish-desc" value={form.description} placeholder="How it reads on the guest menu…"
            onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <fieldset>
          <legend className="text-sm font-semibold">Allergens</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {ALLERGENS.map((a) => (
              <button key={a} type="button" aria-pressed={form.allergens.includes(a)} onClick={() => toggleIn("allergens", a)}
                className={cn("inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold capitalize",
                  form.allergens.includes(a) ? "border-secondary bg-secondary text-on-dark" : "border-line bg-surface/60 hover:border-gold-text")}>{a}</button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold">Dietary</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {DIETARY.map((a) => (
              <button key={a} type="button" aria-pressed={form.dietary.includes(a)} onClick={() => toggleIn("dietary", a)}
                className={cn("inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold capitalize",
                  form.dietary.includes(a) ? "border-secondary bg-secondary text-on-dark" : "border-line bg-surface/60 hover:border-gold-text")}>{a}</button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="dish-prep" label="Prep minutes" optional>
            <TextInput id="dish-prep" type="number" min={1} max={90} value={form.prepMinutes}
              onChange={(e) => setForm({ ...form, prepMinutes: e.target.value })} />
          </Field>
          <div className="rounded-md border border-dashed border-line p-4 text-sm text-ink-muted">
            <p className="font-semibold text-ink">Photo</p>
            <p className="mt-1">{dish?.imageUrl ? `Current: ${dish.imageUrl} (credit on file).` : "No photo yet — the menu shows a clean text card, never a stock fake."} Upload + photographer credit are wired in production.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{dish ? "Save dish" : "Add to menu"}</Button>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  );
}

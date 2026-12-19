"use client";
import { Newspaper, Plus, Scale, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, TextArea, TextInput } from "@/components/ui/field";
import { Badge, EmptyState } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { Panel, Toggle, focusFirstInvalid } from "@/features/admin/shared";
import { formatDate, todayISO } from "@/lib/format";
import {
  awardItemSchema, legalContentSchema, pressContentSchema, pressItemSchema,
  resolveLegalContent,
  type AwardItem, type ContentSlotErrors, type ContentSlots,
  type LegalContent, type PressContent, type PressItem,
} from "./content-slots";
import type * as z from "zod";

/**
 * Dashboard → Content editors for the Press / Privacy / Terms slots.
 * `save` persists the whole slots object (sample-mode localStorage) and
 * returns exact field errors keyed "section.field"; empty slots keep the
 * public honest placeholder — nothing is invented here.
 */
type Save = (next: ContentSlots) => Promise<ContentSlotErrors>;

type PressSettingsValues = Omit<PressContent, "items" | "awards">;
type PressItemFormValues = Omit<PressItem, "id" | "published">;
type AwardFormValues = Omit<AwardItem, "id" | "published">;
/** Error maps are keyed by the rendered field element ids. */
type PressSettingsErrors = Partial<Record<
  | "press-intro" | "press-media-name" | "press-media-email"
  | "press-media-phone" | "press-fact-opened" | "press-fact-seats",
  string
>>;
type PressItemErrors = Partial<Record<
  "press-outlet" | "press-headline" | "press-quote" | "press-date" | "press-url",
  string
>>;
type AwardErrors = Partial<Record<"award-name" | "award-body" | "award-year", string>>;

function zodErrors<K extends string>(
  result: { success: true } | { success: false; error: z.ZodError },
  idFor: (field: string) => K,
): Partial<Record<K, string>> {
  const errs: Partial<Record<K, string>> = {};
  if (!result.success && result.error) {
    for (const issue of result.error.issues) {
      const id = idFor(String(issue.path[0] ?? "form"));
      if (!errs[id]) errs[id] = issue.message;
    }
  }
  return errs;
}

export function PressSlotsEditor({ slots, save }: { slots: ContentSlots; save: Save }) {
  const { toast } = useToast();
  const press = slots.press;
  const [draft, setDraft] = useState<PressSettingsValues>({
    intro: press.intro, mediaContactName: press.mediaContactName,
    mediaContactEmail: press.mediaContactEmail, mediaContactPhone: press.mediaContactPhone,
    factOpened: press.factOpened, factSeats: press.factSeats,
  });
  const [draftErrors, setDraftErrors] = useState<PressSettingsErrors>({});
  const [itemForm, setItemForm] = useState<PressItemFormValues>(
    { outlet: "", headline: "", quote: "", date: "", url: "" },
  );
  const [itemErrors, setItemErrors] = useState<PressItemErrors>({});
  const [awardForm, setAwardForm] = useState<AwardFormValues>({ name: "", body: "", year: "" });
  const [awardErrors, setAwardErrors] = useState<AwardErrors>({});

  const fieldId = (f: string): keyof PressSettingsErrors => {
    const ids: Record<keyof PressSettingsValues, keyof PressSettingsErrors> = {
      intro: "press-intro", mediaContactName: "press-media-name",
      mediaContactEmail: "press-media-email", mediaContactPhone: "press-media-phone",
      factOpened: "press-fact-opened", factSeats: "press-fact-seats",
    };
    return Object.entries(ids).find(([field]) => field === f)?.[1] ?? "press-intro";
  };

  async function saveSettings(e: FormEvent) {
    e.preventDefault();
    const candidate = { ...press, ...draft };
    const errs = zodErrors(pressContentSchema.safeParse(candidate), fieldId);
    setDraftErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, ["press-intro", "press-media-name", "press-media-email", "press-media-phone", "press-fact-opened", "press-fact-seats"]); return; }
    const saveErrs = await save({ ...slots, press: candidate });
    if (Object.keys(saveErrs).length) { toast("Could not save press settings — check the highlighted fields."); return; }
    toast("Press page settings saved.");
  }

  async function addItem(e: FormEvent) {
    e.preventDefault();
    const item = { id: Date.now(), ...itemForm, published: false };
    const itemIds: Record<keyof PressItemFormValues, keyof PressItemErrors> = {
      outlet: "press-outlet", headline: "press-headline", quote: "press-quote",
      date: "press-date", url: "press-url",
    };
    const errs = zodErrors(pressItemSchema.safeParse(item),
      (f): keyof PressItemErrors =>
        Object.entries(itemIds).find(([field]) => field === f)?.[1] ?? "press-outlet");
    setItemErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, ["press-outlet", "press-headline", "press-quote", "press-date", "press-url"]); return; }
    const errs2 = await save({ ...slots, press: { ...press, items: [item, ...press.items] } });
    if (Object.keys(errs2).length) { toast(errs2.form ?? "Could not save the press item.", "error"); return; }
    setItemForm({ outlet: "", headline: "", quote: "", date: "", url: "" });
    toast("Press item added as a draft — switch it on only once you have verified the coverage.");
  }

  async function addAward(e: FormEvent) {
    e.preventDefault();
    const award = { id: Date.now(), ...awardForm, published: false };
    const awardIds: Record<keyof AwardFormValues, keyof AwardErrors> = {
      name: "award-name", body: "award-body", year: "award-year",
    };
    const errs = zodErrors(awardItemSchema.safeParse(award),
      (f): keyof AwardErrors =>
        Object.entries(awardIds).find(([field]) => field === f)?.[1] ?? "award-name");
    setAwardErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, ["award-name", "award-body", "award-year"]); return; }
    const errs2 = await save({ ...slots, press: { ...press, awards: [award, ...press.awards] } });
    if (Object.keys(errs2).length) { toast(errs2.form ?? "Could not save the award.", "error"); return; }
    setAwardForm({ name: "", body: "", year: "" });
    toast("Award added as a draft — switch it on only once you have verified it.");
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Press items">
          <div className="mb-5 rounded-md border border-info/40 bg-info/10 px-4 py-3 text-sm">
            <Badge tone="info">Honest placeholder</Badge>
            <p className="mt-1.5">No press coverage is invented here. The public Press page shows its placeholder slots until real coverage is added below and switched on — only add pieces that actually ran. In demo mode it persists in this browser; with a backend configured it saves to content blocks.</p>
          </div>
          {press.items.length === 0 ? (
            <EmptyState icon={<Newspaper className="size-8" aria-hidden />} title="No press items yet"
              line="When a review or feature is published, add it with the form — outlet, headline and date exactly as they appeared." />
          ) : (
            <ul className="divide-y divide-line/60">
              {press.items.map((p) => (
                <li key={p.id} className="py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{p.headline}</p>
                      {p.quote && <p className="mt-0.5 text-sm italic text-ink-muted">“{p.quote}”</p>}
                      <p className="text-sm text-ink-muted">{p.outlet} · {formatDate(p.date)}{p.url ? ` · ${p.url}` : ""}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={p.published ? "success" : "warning"}>{p.published ? "Live on Press page" : "Draft — not public"}</Badge>
                      <Button type="button" variant="ghost" size="sm" aria-label={`Delete press item ${p.headline}`}
                        onClick={async () => { const errs = await save({ ...slots, press: { ...press, items: press.items.filter((x) => x.id !== p.id) } }); if (Object.keys(errs).length) { toast(errs.form ?? "Could not save.", "error"); return; } toast("Press item deleted."); }}>
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-1">
                    <Toggle label="Show on public Press page" ariaLabel={`Show press item ${p.headline} on public Press page`} checked={p.published}
                      note="Switch on only after verifying the piece ran as written."
                      onChange={async (v) => { const errs = await save({ ...slots, press: { ...press, items: press.items.map((x) => (x.id === p.id ? { ...x, published: v } : x)) } }); if (Object.keys(errs).length) { toast(errs.form ?? "Could not save.", "error"); return; } toast(v ? "Press item is now live on the Press page." : "Press item hidden — back to draft."); }} />
                  </div>
                </li>
              ))}
            </ul>
          )}

          <h3 className="mt-8 font-display text-lg font-semibold">Awards</h3>
          {press.awards.length === 0 ? (
            <p className="mt-2 text-sm text-ink-muted">No awards yet — the public Recognition slots stay as honest placeholders until a real award is added and switched on.</p>
          ) : (
            <ul className="divide-y divide-line/60">
              {press.awards.map((a) => (
                <li key={a.id} className="py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{a.name}</p>
                      <p className="text-sm text-ink-muted">{a.body} · {a.year}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={a.published ? "success" : "warning"}>{a.published ? "Live on Press page" : "Draft — not public"}</Badge>
                      <Button type="button" variant="ghost" size="sm" aria-label={`Delete award ${a.name}`}
                        onClick={async () => { const errs = await save({ ...slots, press: { ...press, awards: press.awards.filter((x) => x.id !== a.id) } }); if (Object.keys(errs).length) { toast(errs.form ?? "Could not save.", "error"); return; } toast("Award deleted."); }}>
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-1">
                    <Toggle label="Show on public Press page" ariaLabel={`Show award ${a.name} on public Press page`} checked={a.published}
                      note="Switch on only after verifying the award was given as named."
                      onChange={async (v) => { const errs = await save({ ...slots, press: { ...press, awards: press.awards.map((x) => (x.id === a.id ? { ...x, published: v } : x)) } }); if (Object.keys(errs).length) { toast(errs.form ?? "Could not save.", "error"); return; } toast(v ? "Award is now live on the Press page." : "Award hidden — back to draft."); }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-6">
          <Panel title="Add a press item">
            <form onSubmit={addItem} noValidate className="space-y-4">
              <Field id="press-outlet" label="Outlet" required error={itemErrors["press-outlet"]}>
                <TextInput id="press-outlet" placeholder="Publication name, exactly as printed" value={itemForm.outlet} error={itemErrors["press-outlet"]}
                  onChange={(e) => setItemForm({ ...itemForm, outlet: e.target.value })} />
              </Field>
              <Field id="press-headline" label="Headline" required error={itemErrors["press-headline"]}>
                <TextInput id="press-headline" placeholder="Headline exactly as published" value={itemForm.headline} error={itemErrors["press-headline"]}
                  onChange={(e) => setItemForm({ ...itemForm, headline: e.target.value })} />
              </Field>
              <Field id="press-quote" label="Verbatim quote" optional error={itemErrors["press-quote"]}
                hint="Copy the exact words from the piece — never paraphrase into a quote.">
                <TextArea id="press-quote" placeholder="Exact quote from the piece" value={itemForm.quote} error={itemErrors["press-quote"]}
                  onChange={(e) => setItemForm({ ...itemForm, quote: e.target.value })} />
              </Field>
              <Field id="press-date" label="Date published" required error={itemErrors["press-date"]}>
                <TextInput id="press-date" type="date" max={todayISO()} value={itemForm.date} error={itemErrors["press-date"]}
                  onChange={(e) => setItemForm({ ...itemForm, date: e.target.value })} />
              </Field>
              <Field id="press-url" label="Link to the piece" optional error={itemErrors["press-url"]}>
                <TextInput id="press-url" type="url" autoComplete="off" placeholder="https://…" value={itemForm.url} error={itemErrors["press-url"]}
                  onChange={(e) => setItemForm({ ...itemForm, url: e.target.value })} />
              </Field>
              <Button type="submit"><Plus className="size-4" aria-hidden /> Add as draft</Button>
            </form>
          </Panel>

          <Panel title="Add an award">
            <form onSubmit={addAward} noValidate className="space-y-4">
              <Field id="award-name" label="Award name" required error={awardErrors["award-name"]}>
                <TextInput id="award-name" placeholder="Award name, exactly as awarded" value={awardForm.name} error={awardErrors["award-name"]}
                  onChange={(e) => setAwardForm({ ...awardForm, name: e.target.value })} />
              </Field>
              <Field id="award-body" label="Awarding body" required error={awardErrors["award-body"]}>
                <TextInput id="award-body" placeholder="Who gave the award" value={awardForm.body} error={awardErrors["award-body"]}
                  onChange={(e) => setAwardForm({ ...awardForm, body: e.target.value })} />
              </Field>
              <Field id="award-year" label="Year" required error={awardErrors["award-year"]}>
                <TextInput id="award-year" inputMode="numeric" placeholder="2026" value={awardForm.year} error={awardErrors["award-year"]}
                  onChange={(e) => setAwardForm({ ...awardForm, year: e.target.value })} />
              </Field>
              <Button type="submit"><Plus className="size-4" aria-hidden /> Add as draft</Button>
            </form>
          </Panel>
        </div>
      </div>

      <Panel title="Press page settings">
        <p className="mb-4 text-sm text-ink-muted">
          Leave a field blank to keep its honest placeholder on the public Press page.
          Preview: <a href="/press" target="_blank" rel="noreferrer" className="font-semibold text-gold-text underline-offset-4 hover:underline">/press</a>
        </p>
        <form onSubmit={saveSettings} noValidate className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field id="press-intro" label="Press intro" optional error={draftErrors["press-intro"]}
              hint="Shown under the Press page heading. Blank keeps the placeholder line.">
              <TextArea id="press-intro" value={draft.intro} error={draftErrors["press-intro"]}
                onChange={(e) => setDraft({ ...draft, intro: e.target.value })} />
            </Field>
          </div>
          <Field id="press-media-name" label="Media contact name" optional error={draftErrors["press-media-name"]}>
            <TextInput id="press-media-name" autoComplete="off" value={draft.mediaContactName} error={draftErrors["press-media-name"]}
              onChange={(e) => setDraft({ ...draft, mediaContactName: e.target.value })} />
          </Field>
          <Field id="press-media-email" label="Media contact email" optional error={draftErrors["press-media-email"]}>
            <TextInput id="press-media-email" type="email" autoComplete="off" placeholder="press@example.com" value={draft.mediaContactEmail} error={draftErrors["press-media-email"]}
              onChange={(e) => setDraft({ ...draft, mediaContactEmail: e.target.value })} />
          </Field>
          <Field id="press-media-phone" label="Media contact phone" optional error={draftErrors["press-media-phone"]}>
            <TextInput id="press-media-phone" type="tel" autoComplete="off" value={draft.mediaContactPhone} error={draftErrors["press-media-phone"]}
              onChange={(e) => setDraft({ ...draft, mediaContactPhone: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field id="press-fact-opened" label="Fact sheet: opened" optional error={draftErrors["press-fact-opened"]}>
              <TextInput id="press-fact-opened" placeholder="March 2024" value={draft.factOpened} error={draftErrors["press-fact-opened"]}
                onChange={(e) => setDraft({ ...draft, factOpened: e.target.value })} />
            </Field>
            <Field id="press-fact-seats" label="Fact sheet: seats" optional error={draftErrors["press-fact-seats"]}>
              <TextInput id="press-fact-seats" placeholder="64 seats" value={draft.factSeats} error={draftErrors["press-fact-seats"]}
                onChange={(e) => setDraft({ ...draft, factSeats: e.target.value })} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Button type="submit">Save press settings</Button>
          </div>
        </form>
      </Panel>
    </div>
  );
}

function LegalSlotEditor({ slotKey, title, href, slots, save }:
  { slotKey: "privacy" | "terms"; title: string; href: string; slots: ContentSlots; save: Save }) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<LegalContent>(slots[slotKey]);
  const bodyId = `legal-${slotKey}-body` as const;
  const dateId = `legal-${slotKey}-updated` as const;
  const [errors, setErrors] =
    useState<Partial<Record<typeof bodyId | typeof dateId, string>>>({});
  const live = !resolveLegalContent(slots[slotKey]).isPlaceholder;

  async function onSave(e: FormEvent) {
    e.preventDefault();
    const errs = zodErrors(legalContentSchema.safeParse(draft),
      (f) => (f === "lastUpdated" ? dateId : bodyId));
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstInvalid(errs, [bodyId, dateId]); return; }
    const saveErrs = await save({ ...slots, [slotKey]: draft });
    if (Object.keys(saveErrs).length) { toast(saveErrs.form ?? "Could not save.", "error"); return; }
    toast(draft.body.trim()
      ? `${title} saved — the public page now shows this text.`
      : `${title} cleared — the public page is back to the honest placeholder.`);
  }

  async function clear() {
    if (!window.confirm(`Clear the saved ${title} text? The public page returns to the placeholder skeleton.`)) return;
    const empty = { body: "", lastUpdated: "" };
    setDraft(empty); setErrors({});
    const saveErrs = await save({ ...slots, [slotKey]: empty });
    if (Object.keys(saveErrs).length) { toast(saveErrs.form ?? "Could not clear.", "error"); return; }
    toast(`${title} cleared — placeholder restored.`);
  }

  return (
    <Panel title={title} action={
      <Badge tone={live ? "success" : "warning"}>{live ? "Live admin text" : "Placeholder — owner/legal-supplied"}</Badge>
    }>
      <p className="mb-4 text-sm text-ink-muted">
        Paste the final text supplied by the owner with their legal adviser — never draft legal
        copy here. Blank body keeps the placeholder skeleton. Start a line with
        <code className="mx-1 rounded bg-surface px-1">## </code> for a section heading;
        a blank line starts a new paragraph. Preview:{" "}
        <a href={href} target="_blank" rel="noreferrer" className="font-semibold text-gold-text underline-offset-4 hover:underline">{href}</a>
      </p>
      <form onSubmit={onSave} noValidate className="space-y-4">
        <Field id={bodyId} label={`${title} body`} optional error={errors[bodyId]}>
          <TextArea id={bodyId} rows={14} className="min-h-64" value={draft.body} error={errors[bodyId]}
            placeholder="[Final wording — owner/legal-supplied before launch.]"
            onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
        </Field>
        <Field id={dateId} label="Last updated" optional error={errors[dateId]}
          hint="Required once body text is published — shown at the top of the public page.">
          <TextInput id={dateId} type="date" max={todayISO()} value={draft.lastUpdated} error={errors[dateId]}
            onChange={(e) => setDraft({ ...draft, lastUpdated: e.target.value })} />
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button type="submit">Save {title}</Button>
          {live && (
            <Button type="button" variant="ghost" onClick={clear}>
              <Trash2 className="size-4" aria-hidden /> Clear — restore placeholder
            </Button>
          )}
        </div>
      </form>
    </Panel>
  );
}

export function LegalSlotsEditor({ slots, save }: { slots: ContentSlots; save: Save }) {
  return (
    <div className="space-y-6">
      <div className="rounded-md border border-info/40 bg-info/10 px-4 py-3 text-sm">
        <p className="flex items-center gap-2 font-semibold"><Scale className="size-4" aria-hidden /> Legal pages are owner/legal-supplied</p>
        <p className="mt-1">Until final text is saved here, /privacy and /terms show their honest placeholder skeletons. In demo mode it persists in this browser; with a backend configured it saves to content blocks.</p>
      </div>
      <LegalSlotEditor slotKey="privacy" title="Privacy Policy" href="/privacy" slots={slots} save={save} />
      <LegalSlotEditor slotKey="terms" title="Terms of Service" href="/terms" slots={slots} save={save} />
    </div>
  );
}

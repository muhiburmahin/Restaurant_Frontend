"use client";
import { Briefcase, MapPin, Send } from "lucide-react";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextArea, TextInput } from "@/components/ui/field";
import { Badge, Card, SampleBadge, SectionHeading } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { SuccessCard, focusFirstInvalid, submitEnquiry } from "@/features/public-content/shared";
import { apiErrorMessage, isBackendConfigured, mapFieldErrors } from "@/lib/api/client";
import { ENDPOINTS } from "@/lib/api/endpoints";
import type { CareerRole } from "@/features/public-content/mappers";
import { CAREERS } from "@/lib/sample/careers";
import { resumeFileError, uploadResume } from "./resume-upload";
import { emailSchema, fieldErrors, nameSchema, phoneSchema } from "@/lib/validation/schemas";

const applySchemaFor = (roleRequired: boolean) => z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  role: roleRequired
    ? z.string().min(1, "Choose the role you're applying for.")
    : z.string(),
  message: z.string().trim()
    .min(20, "Tell us a little about your experience — at least 20 characters.")
    .max(1500, "Keep it under 1,500 characters — your resume can carry the rest."),
  // Backend ApplyDto requires consent:true to process the application.
  consent: z.boolean().refine((v) => v, "Tick the box so we can process your application."),
});

type ApplyValues = z.infer<ReturnType<typeof applySchemaFor>>;
type ApplyFormValues = Omit<ApplyValues, "consent">;
type ApplyErrors = Partial<Record<keyof ApplyValues | "resume", string>>;
/** Backend ApplyDto — distinct from the form values above. */
interface ApplyPayload {
  roleId?: string;
  fullName: string;
  email: string;
  phone: string;
  experienceText: string;
  coverNote: string;
  resumeUploadAssetId?: string;
  consent: true;
}

export function Careers({ roles = CAREERS, isSample = true }: {
  roles?: CareerRole[];
  isSample?: boolean;
} = {}) {
  const { toast } = useToast();
  const [form, setForm] = useState<ApplyFormValues>({ name: "", email: "", phone: "", role: "", message: "" });
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<ApplyErrors>({});
  const [sending, setSending] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [resume, setResume] = useState<File | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  function applyFor(roleId: string) {
    setForm((f) => ({ ...f, role: roleId }));
    document.getElementById("careers-apply")?.scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("app-name")?.focus({ preventScroll: true });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = applySchemaFor(roles.length > 0).safeParse({ ...form, consent });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      focusFirstInvalid(formRef.current);
      return;
    }
    if (resume) {
      const fileError = resumeFileError(resume);
      if (fileError) {
        setErrors({ resume: fileError });
        document.getElementById("app-resume")?.focus();
        return;
      }
    }
    setErrors({});
    setSending(true);
    try {
      // Backend ApplyDto: fullName/email/phone/experienceText/consent.
      // Configured mode sends the real roleId (and the uploaded
      // resume's asset id); demo sample ids never leave the browser.
      const d = parsed.data;
      const configured = isBackendConfigured() && !isSample;
      let resumeUploadAssetId: string | undefined;
      if (resume && configured) {
        const uploaded = await uploadResume(resume);
        resumeUploadAssetId = uploaded.resumeUploadAssetId ?? undefined;
      }
      const payload: ApplyPayload = {
        ...(configured && d.role ? { roleId: d.role } : {}),
        fullName: d.name, email: d.email, phone: d.phone,
        experienceText: d.message,
        coverNote: `Applying for: ${roleTitle}.`,
        ...(resumeUploadAssetId ? { resumeUploadAssetId } : {}),
        consent: true,
      };
      const ref = await submitEnquiry(ENDPOINTS.careersApplications, payload, "EO-APP");
      setCode(ref);
      toast(`Application sent — reference ${ref}. We reply to every applicant.`);
    } catch (error) {
      setErrors(mapFieldErrors(error, { fullName: "name", experienceText: "message", file: "resume" }));
      toast(apiErrorMessage(error), "error");
    } finally {
      setSending(false);
    }
  }

  const set = (key: keyof ApplyFormValues) =>
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const roleTitle = roles.find((c) => c.id === form.role)?.title ?? "the role";

  return (
    <>
      <section className="container-x py-14 sm:py-20">
        <div className="flex flex-col items-start gap-3">
          <SectionHeading eyebrow="Open roles" title="Work the fire with us"
            line="Pay ranges up front, staff meal every shift, and training on the hearth for kitchen roles." />
          {isSample && <SampleBadge />}
        </div>
        {roles.length === 0 && (
          <p className="mt-8 text-ink-muted">
            No open roles right now — join the talent list below and we will
            remember you when a spot opens.
          </p>
        )}
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {roles.map((job) => (
            <Card key={job.id} className="flex flex-col">
              <h3 className="font-display text-2xl font-semibold">{job.title}</h3>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge>{job.type}</Badge>
                <Badge tone="gold">{job.pay}</Badge>
              </div>
              <p className="mt-3 flex items-center gap-2 text-sm text-ink-muted">
                <MapPin className="size-4 shrink-0 text-gold-text" aria-hidden /> {job.location}
              </p>
              {job.blurb && <p className="mt-2 flex-1 text-ink-muted">{job.blurb}</p>}
              <Button className="mt-6 w-full" variant={form.role === job.id ? "primary" : "secondary"}
                onClick={() => applyFor(job.id)}>
                <Briefcase className="size-4" aria-hidden /> Apply — {job.title}
              </Button>
            </Card>
          ))}
        </div>
        <p className="mt-6 text-ink-muted">
          No role that fits? Apply anyway below and choose the closest — good people get
          remembered when a spot opens.
        </p>
      </section>

      <section className="bg-surface/50">
        <div id="careers-apply" className="container-x scroll-mt-28 py-14 sm:py-20">
          <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.2fr]">
            <div>
              <SectionHeading eyebrow="Apply" title="Two minutes, no cover-letter theatre"
                line="Tell us who you are and what you've done. We reply to every applicant within a week." />
              <Card className="mt-8">
                <h3 className="font-display text-xl font-semibold">About your resume</h3>
                <p className="mt-2 text-ink-muted">
                  {isSample
                    ? "This is a demo, so a resume you pick here is not uploaded or stored. In the live site it uploads as a private PDF (up to 5 MB) with your application."
                    : "Attach a PDF resume (up to 5 MB) with your application — it is stored privately and only the hiring team can open it. No resume handy? Apply anyway and bring a printed copy to a trial shift."}
                </p>
              </Card>
            </div>
            <div>
              {code ? (
                <SuccessCard code={code} title="Application sent"
                  line={`Thanks ${form.name.split(" ")[0]} — your application for ${roleTitle} is in. We'll email ${form.email} within a week either way. Reference ${code}.`}>
                  <Button variant="secondary" onClick={() => setCode(null)}>Apply for another role</Button>
                </SuccessCard>
              ) : (
                <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-5">
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field id="app-name" label="Your name" required error={errors.name}>
                      <TextInput id="app-name" autoComplete="name" value={form.name} onChange={set("name")} error={errors.name} placeholder="e.g. Maya Rahman" />
                    </Field>
                    <Field id="app-phone" label="Phone" required error={errors.phone}>
                      <TextInput id="app-phone" type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} error={errors.phone} placeholder="+1 555 010 2211" />
                    </Field>
                  </div>
                  <Field id="app-email" label="Email" required error={errors.email}>
                    <TextInput id="app-email" type="email" autoComplete="email" value={form.email} onChange={set("email")} error={errors.email} placeholder="name@example.com" />
                  </Field>
                  <Field id="app-role" label="Role" required error={errors.role}>
                    <SelectInput id="app-role" value={form.role} onChange={set("role")} error={errors.role}>
                      <option value="">Choose a role…</option>
                      {roles.map((c) => (
                        <option key={c.id} value={c.id}>{c.title} — {c.type}, {c.pay}</option>
                      ))}
                    </SelectInput>
                  </Field>
                  <Field id="app-message" label="Your experience" required error={errors.message}
                    hint="Where you've worked, what you're proud of, when you can start.">
                    <TextArea id="app-message" value={form.message} onChange={set("message")} error={errors.message}
                      placeholder="Two years on a hot line, happiest during a Friday rush…" />
                  </Field>
                  <Field id="app-resume" label="Resume (PDF, optional)" error={errors.resume}
                    hint={isSample
                      ? "Demo mode — the file stays on your device and is not uploaded."
                      : "PDF only, up to 5 MB. Stored privately for the hiring team."}>
                    <input id="app-resume" type="file" accept="application/pdf,.pdf"
                      aria-invalid={!!errors.resume}
                      aria-describedby={errors.resume ? "app-resume-error" : undefined}
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        setResume(file);
                        setErrors((prev) => ({ ...prev, resume: file ? resumeFileError(file) ?? "" : "" }));
                      }}
                      className="min-h-11 w-full rounded-input border border-line bg-surface px-3 py-2 text-base text-ink file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-full file:border-0 file:bg-secondary file:px-4 file:py-1.5 file:text-sm file:font-semibold file:text-on-dark" />
                  </Field>
                  <div>
                    <label htmlFor="app-consent" className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
                      <input id="app-consent" type="checkbox" checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                        aria-invalid={!!errors.consent}
                        aria-describedby={errors.consent ? "app-consent-error" : undefined}
                        className="mt-0.5 size-5 shrink-0 accent-[#7a5a1e]" />
                      <span>I agree to Ember &amp; Oak processing my application and contacting me about it. <span aria-hidden className="text-error">*</span></span>
                    </label>
                    {errors.consent && <p id="app-consent-error" role="alert" className="mt-1 text-sm font-medium text-error">{errors.consent}</p>}
                  </div>
                  <Button type="submit" size="lg" loading={sending} className="w-full sm:w-auto">
                    <Send className="size-5" aria-hidden /> Send application
                  </Button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

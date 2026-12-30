"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { reviewDraft, type ReviewState } from "../../../actions";
import { Icon } from "@/components/icons";
import { Alert, Badge, Button, cx } from "@/components/ui";
import type { Draft, MediaAsset } from "@/lib/types";

// The same limits as services/ts/content/drafts.ts.
const MAX_IMAGES: Record<string, number> = {
  x: 4,
  linkedin: 20,
  facebook: 10,
  instagram: 10,
};

type Image = Pick<MediaAsset, "id" | "file_name" | "alt_text" | "status">;

/** The images posted with a draft, and a picker to choose them from the media library. */
export function DraftImages({
  draft,
  materialId,
  library,
  attached,
  canEdit,
}: {
  draft: Draft;
  materialId: string;
  /** Active images, in library order. */
  library: Image[];
  /** The draft's images in posting order; null where an image could not be loaded. */
  attached: Array<Image | null>;
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState<ReviewState, FormData>(
    reviewDraft.bind(null, draft.id, materialId),
    {},
  );
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<string[]>(draft.media_asset_ids);
  const max = MAX_IMAGES[draft.platform] ?? 4;
  const byId = new Map(
    [...attached.filter((a): a is Image => a !== null), ...library].map((a) => [
      a.id,
      a,
    ]),
  );
  const editable = canEdit && draft.approval_status !== "archived";

  const toggle = (id: string) =>
    setSelected((s) =>
      s.includes(id)
        ? s.filter((x) => x !== id)
        : s.length < max
          ? [...s, id]
          : s,
    );
  const move = (i: number, by: -1 | 1) =>
    setSelected((s) => {
      const next = [...s];
      next.splice(i + by, 0, ...next.splice(i, 1));
      return next;
    });

  if (!picking) {
    if (!attached.length && !editable) return null;
    return (
      <section aria-label="Images" className="space-y-2.5">
        {attached.length > 0 && (
          <p className="flex items-center gap-1.5 text-[0.8125rem] font-medium text-ink">
            <Icon name="media" size={14} className="text-subtle" />
            {attached.length === 1 ? "1 image" : `${attached.length} images`}
          </p>
        )}
        {attached.length > 0 && (
          <ul className="flex flex-wrap gap-2.5">
            {draft.media_asset_ids.map((id, i) => {
              const img = attached[i];
              return (
                <li key={id} className="relative w-28">
                  <Thumb id={id} alt={img?.alt_text ?? ""} />
                  <div className="absolute inset-x-1.5 bottom-1.5 flex flex-wrap gap-1">
                    {img && !img.alt_text && <AltWarning />}
                    {img?.status === "archived" && <Badge>Archived</Badge>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {state.error && <Alert>{state.error}</Alert>}
        {editable && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon="media"
            onClick={() => setPicking(true)}
          >
            {attached.length ? "Change images" : "Add images"}
          </Button>
        )}
      </section>
    );
  }

  const available = library.filter((a) => !selected.includes(a.id));
  return (
    <form
      action={action}
      className="space-y-4 rounded-card border border-line bg-raised p-4 sm:p-5"
    >
      <input type="hidden" name="revision" value={draft.revision} />
      {selected.map((id) => (
        <input key={id} type="hidden" name="mediaId" value={id} />
      ))}
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-semibold text-ink">Images to post</p>
        <p className="inline-flex h-6 items-center rounded-full border border-line bg-surface px-2.5 text-xs text-muted tabular-nums">
          {selected.length}/{max}
          {draft.platform === "x" && " · posted with the first post"}
        </p>
      </div>
      {state.error && <Alert>{state.error}</Alert>}

      {selected.length === 0 ? (
        <p className="text-xs text-muted">
          None chosen. Pick from your library below.
        </p>
      ) : (
        <ol className="flex flex-wrap gap-2">
          {selected.map((id, i) => (
            <li key={id} className="relative w-28 space-y-1">
              <span className="absolute top-1.5 left-1.5 z-10 grid size-5 place-items-center rounded-full bg-ink text-[0.6875rem] font-semibold text-lime tabular-nums">
                {i + 1}
              </span>
              <div className="relative">
                <Thumb id={id} alt={byId.get(id)?.alt_text ?? ""} />
                {byId.has(id) && !byId.get(id)?.alt_text && (
                  <div className="absolute inset-x-1.5 bottom-1.5">
                    <AltWarning />
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                  aria-label="Move earlier"
                  className="grid size-6 place-items-center rounded-full text-muted hover:bg-sunken hover:text-ink disabled:opacity-30"
                >
                  <Icon name="chevronLeft" size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => toggle(id)}
                  className="rounded-full px-2 py-0.5 text-muted hover:bg-danger-soft hover:text-danger"
                >
                  Remove
                </button>
                <button
                  type="button"
                  disabled={i === selected.length - 1}
                  onClick={() => move(i, 1)}
                  aria-label="Move later"
                  className="grid size-6 place-items-center rounded-full text-muted hover:bg-sunken hover:text-ink disabled:opacity-30"
                >
                  <Icon name="chevronRight" size={14} />
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className="border-t border-line pt-3">
        <p className="mb-2 text-[0.8125rem] font-medium text-ink">From your library</p>
        {library.length === 0 ? (
          <p className="text-xs text-muted">
            Your media library is empty.{" "}
            <Link href="/media" className="text-accent hover:underline">
              Upload images
            </Link>
          </p>
        ) : available.length === 0 ? (
          <p className="text-xs text-muted">Every library image is chosen.</p>
        ) : (
          <ul className="grid max-h-72 grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2 overflow-y-auto">
            {available.map((img) => (
              <li key={img.id} className="relative">
                <button
                  type="button"
                  disabled={selected.length >= max}
                  onClick={() => toggle(img.id)}
                  title={img.alt_text || img.file_name}
                  className="block w-full rounded-card ring-lime-deep ring-offset-2 ring-offset-raised transition-shadow hover:ring-2 focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Thumb
                    id={img.id}
                    alt={`Add ${img.alt_text || img.file_name}${img.alt_text ? "" : " (no alt text)"}`}
                  />
                </button>
                {!img.alt_text && (
                  <span
                    aria-hidden
                    title="No alt text"
                    className="pointer-events-none absolute top-1 right-1 grid size-5 place-items-center rounded-full border border-[#f2c98a] bg-warning-soft text-warning"
                  >
                    <Icon name="alert" size={11} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <Button type="submit" name="action" value="media" icon="check" disabled={pending}>
          {pending ? "Saving…" : "Save images"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            setSelected(draft.media_asset_ids);
            setPicking(false);
          }}
        >
          Cancel
        </Button>
        {draft.approval_status === "approved" && (
          <p className="text-xs text-muted">
            Saving sends the draft back for approval.
          </p>
        )}
      </div>
    </form>
  );
}

function Thumb({ id, alt }: { id: string; alt: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- served by our own session-checked route
    <img
      src={`/media-file/${id}`}
      alt={alt}
      loading="lazy"
      className={cx(
        "aspect-square w-full rounded-card border border-line bg-sunken object-cover",
      )}
    />
  );
}

/** Images without alt text are posted unreadable to screen readers; flag them where they are chosen. */
function AltWarning() {
  return (
    <span className="inline-flex h-5 items-center gap-1 rounded-full border border-[#f2c98a] bg-warning-soft px-1.5 text-[0.6875rem] font-medium text-warning shadow-card">
      <Icon name="alert" size={10} />
      No alt text
    </span>
  );
}

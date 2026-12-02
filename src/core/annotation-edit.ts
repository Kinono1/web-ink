import type { Annotation } from "./model";

type EditableDraft = {
  base: Annotation;
  note: string;
  tags: string;
  color: string;
};

export function rebaseDraft<T extends EditableDraft>(draft: T, latest: T["base"]): T {
  return {
    ...draft,
    base: latest,
    note: draft.note === draft.base.note ? latest.note : draft.note,
    tags: draft.tags === draft.base.tags.join(", ") ? latest.tags.join(", ") : draft.tags,
    color: draft.color === draft.base.color ? latest.color : draft.color,
  };
}

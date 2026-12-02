---
name: Web Ink
description: Local-first annotation surfaces for web and PDF reading.
colors:
  light-canvas: "#f6f7f9"
  light-panel: "#ffffff"
  light-text: "#18181b"
  light-secondary: "#52525b"
  light-tertiary: "#71717a"
  light-separator: "#e4e4e7"
  light-fill: "#eef0f4"
  light-fill-hover: "#e4e4e7"
  light-accent: "#2563eb"
  light-on-accent: "#ffffff"
  light-accent-fill: "#dbeafe"
  light-primary: "#27272a"
  light-primary-text: "#ffffff"
  light-danger: "#b42318"
  light-warning: "#9b5b00"
  light-warning-fill: "#fff7df"
  light-success: "#16803c"
  raised-shadow: "rgb(0 0 0 / 14%)"
  raised-outline: "rgb(0 0 0 / 6%)"
  dark-canvas: "#111318"
  dark-panel: "#191c23"
  dark-text: "#f4f4f5"
  dark-secondary: "#a1a1aa"
  dark-separator: "#2b303b"
  dark-fill: "#252a34"
  dark-fill-hover: "#2b303b"
  dark-accent: "#60a5fa"
  dark-on-accent: "#111318"
  dark-accent-fill: "#1e3a5f"
  dark-primary: "#f4f4f5"
  dark-primary-text: "#18181b"
  dark-danger: "#fda4af"
  dark-warning: "#facc15"
  dark-warning-fill: "#4b3c00"
  dark-success: "#86efac"
typography:
  meta: { fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Segoe UI", "Microsoft YaHei", system-ui, sans-serif', fontSize: "12px" }
  body: { fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Segoe UI", "Microsoft YaHei", system-ui, sans-serif', fontSize: "14px" }
  title: { fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Segoe UI", "Microsoft YaHei", system-ui, sans-serif', fontSize: "16px" }
  display: { fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Segoe UI", "Microsoft YaHei", system-ui, sans-serif', fontSize: "22px" }
  excerpt: { fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Segoe UI", "Microsoft YaHei", system-ui, sans-serif' }
rounded: { control: "8px", surface: "12px", pill: "999px" }
spacing: { 4: "4px", 8: "8px", 12: "12px", 16: "16px", 24: "24px", 32: "32px" }
components:
  primary-action: { backgroundColor: "{colors.light-primary}", textColor: "{colors.light-primary-text}", rounded: "{rounded.control}", padding: "4px 10px", height: "36px" }
  quiet-action: { backgroundColor: "transparent", textColor: "{colors.light-secondary}", rounded: "{rounded.control}", padding: "4px 10px", height: "36px" }
  search-field: { backgroundColor: "{colors.light-fill}", textColor: "{colors.light-text}", rounded: "{rounded.control}", padding: "0 10px 0 32px", height: "36px" }
  record-row: { backgroundColor: "transparent", textColor: "{colors.light-text}", rounded: "{rounded.control}", padding: "10px 12px 10px 22px" }
  floating-surface: { backgroundColor: "{colors.light-panel}", textColor: "{colors.light-text}", rounded: "{rounded.surface}", padding: "8px" }
---

## Overview

Web Ink is an **Operate** interface for local web and PDF annotation: calm,
document-first, and clear about the active document, current state, and local
data boundary. Its compact workbench takes cues from Linear's clear hierarchy
and restrained surfaces while keeping the document central. Shared theme and
component CSS are the production visual source; the Stage A direction supplies
the intended reader layout.

Light and dark roles reverse deliberately. Accent indicates focus, selection,
or explicit active state. Primary action uses stone roles. Stored annotation
colors belong to each record's narrow rule or swatch, never the UI accent.

**Key Characteristics:** document identity precedes utilities; state uses fill,
outline, and labels together; PDF paper remains white in a dark workspace.

## Colors

The frontmatter holds paired semantic roles for canvas, panel, text, control
fill, separator, accent, primary action, and status. Use the matching theme
role rather than creating a surface-local palette.

**The Accent-For-State Rule.** Accent roles are for keyboard focus, selection,
and explicit active state; ordinary committed actions use the primary pair.

## Typography

System sans serves UI, fields, metadata, notes, and captured excerpts. Meta
supports dates and tags; body supports controls and notes; title supports compact
headings; display supports empty and detail hierarchy. Use source-applied
400/500/600 weights; do not load web fonts.

## Layout

Management uses a centered column. At 1000 px the library shows documents
alongside annotations and their details. Narrower layouts can collapse the
document list. Below 700 px, Back restores the annotation list's scroll position
and focuses the record that opened the detail.

The PDF reader keeps a 52 px bar with page navigation, document outline,
annotation access, and search. The outline can use the same rail as fallback
notes. The active area tool and return position appear during those actions.
Compact layouts give the page field and annotation access priority.

## Elevation & Depth

Persistent UI is separated by canvas/panel roles and one-pixel separators.
Menus, dialogs, and selection surfaces use the implemented soft shadow plus a
separator ring; page paper has its thin document edge.

**The Quiet-Surface Rule.** Keep page chrome and rows flat at rest; lift only
transient or selected surfaces.

Floating controls use `--ink-elevation-float` or `--ink-elevation-dialog`.
Ordinary chrome, record rows, and PDF paper stay opaque. The PDF focus controls
may use a translucent surface with blur; system or product reduced transparency
selects a solid surface. One 200ms capsule reveal communicates entering focus;
system and product reduced motion remove it.

## Shapes

Controls, rows, inputs, and note cards use the control radius. Splits, dialogs,
and panels use the surface radius. Pills remain for segmented controls and
small status treatments. Controls retain the shared 36px hit target; focus is
an offset outline rather than a shape change.

## Components

### Buttons

Primary is the one committed action; quiet utilities are transparent until
hover. Keyboard focus uses the accent outline with offset. Fast transitions
are removed for reduced motion.

### Inputs / Fields

Search, note, tag, and source fields use surface or fill roles, separator
borders, and control geometry. Source choices name local-file and public-URL
boundaries explicitly. Placeholders use the secondary text role. Selected
small labels use the text role over the accent fill so text contrast does not
depend on the focus accent. The tag filter uses the same 36px/8px field rules.

### Navigation

Segmented controls use a compact filled track with a raised selected segment. The PDF
header is one compact row for document identity and essential actions.

### Cards / Containers

Library splits, dialogs, menus, and PDF transient surfaces use panel roles.
Record rows and PDF notes apply a record-owned left rule while normal text roles
carry their content.

### Empty and Recovery States

Empty library copy directs a reader to mark text or an image from Current page.
Alerts name a failure, retain existing work, and offer bounded recovery.

## Do's and Don'ts

### Do:

- **Do** use paired semantic roles, including the inverted dark primary pair.
- **Do** label selection and status as well as applying a fill or color.
- **Do** preserve white PDF paper and disable motion when requested.

### Don't:

- **Don't** turn stored annotation colors into the global accent or CTA palette.
- **Don't** add a second reader bar, remote font, or decorative imagery.
- **Don't** treat static prototype or CSS evidence as proof of native behavior,
  PDF handoff, persistence, or responsive visual acceptance.

## Production reference boundary

### Annotation palette (2026-10-11)

The shared color choices use the local Apple AnnotationKit theme's
`themes.<name>.highlight_color.default` RGB values. PDF paper stays white in
both UI themes, so the framework's night colors are not substituted.

| Color | RGB | Stored HEX |
| --- | --- | --- |
| Yellow | 250, 205, 90 | `#facd5a` |
| Green | 124, 200, 104 | `#7cc868` |
| Blue | 105, 176, 241 | `#69b0f1` |
| Pink | 251, 92, 137 | `#fb5c89` |
| Purple | 200, 133, 218 | `#c885da` |

Observed source:
`/System/Library/PrivateFrameworks/AnnotationKit.framework/Versions/A/Resources/AKAnnotationTheme.plist`.
Its SHA-256 was
`9341d39319ccdf58d45cb417e01dee1f1f1bceef6959a8a56b4b33d1e1911968`;
Preview 11.0 (1147) links this framework. On 2026-10-11 the five colors were
also applied through Preview's native UI to an original temporary PDF. The
saved PDF's five `/C` RGB arrays matched this table exactly. Its highlight
appearance streams use `/BM /Multiply` without reduced alpha. PDF text marks
therefore use per-record multiply blending against the canvas, inside the
existing isolated page: white paper takes the selected color and black text
stays black. Area outlines and webpage highlighting retain their own drawing
behavior. No Apple source code, image, or resource file is redistributed.

Web and PDF creation, the library editor and default-color controls consume the
same `COLORS`. A new installation defaults to the new yellow. Existing defaults,
custom colors, the removed orange default, record colors and JSON exports
retain their saved values: a stored HEX cannot distinguish an old stock choice
from a custom choice with the same value. Existing users can choose a new
default explicitly in Settings; no color migration or new preference is added.
Changing the default in Settings updates the next PDF annotation as well.


[docs/design/v032-prototype.html](design/v032-prototype.html) is static synthetic
prototype material. This document is grounded in [src/core/theme.ts](../src/core/theme.ts),
management and side-panel CSS, and [src/pdf/pdf.css](../src/pdf/pdf.css).
Candidate synthetic-browser and package evidence is recorded in
[docs/archive/VALIDATION-v0.3.2.md](archive/VALIDATION-v0.3.2.md); native activation and final
PR/main/installation acceptance remain pending.

### Floating launcher

The draggable pen opens a compact, document-aware menu and closes on its second click, outside input, Escape, drag, or document replacement. PDF sources lead directly to the same-tab reader; multiple embedded sources are explicit choices. Normal webpages expose their annotation mode in the first action. Local PDF, current notes, and library remain fixed destinations. The menu does not show annotation records, download a PDF on expansion, or load the annotation engine. It uses the shared surface, type, focus, and theme tokens and stays inside the viewport.

The launcher menu is 240px wide when space permits, with 14px system text,
38px minimum rows and 16px icons. Every action shares a left-aligned icon and
text column. The current-PDF action uses a short label; a separator places the
local-file action after the document and library actions. Narrow windows and
long source names wrap text without clipping it or shrinking the hit target.

### Focus reading and annotation presets

Focus is optional and scoped to the current reader session. It hides the 52px
reader row, requests closing this window's existing Web Ink panel, and retains
a bottom capsule for pages, annotations and exit. Escape from reading controls
exits; editors and modal dialogs retain their own Escape behavior. A browser
without a usable side-panel close API gets an accurate manual-close hint.
Unsaved notes block entering focus. Focus never changes PDF identity or zoom.

Presets pair a label with a saved color; the swatch and label communicate the
choice together. Three defaults are Important, Question and Insight
(重要、疑问、精彩); up to five may be edited from Settings or the reader's More
menu. Clicking one explicitly saves the selected text and its label as a tag.
Alt+Shift+1–5 operates on a live selection, avoiding Chrome's Cmd+number tab
shortcuts. Copy and ordinary selection remain inert. The independent local
preference does not change durable annotations or JSON backups. Different
extension views share the preference but have no cross-view transaction lock;
the last successful write wins.

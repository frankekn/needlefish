---
name: Needlefish Benchmark
description: A public marine observation bulletin where benchmark evidence is the product.
colors:
  deep-ocean-ink: "#071931"
  harbor-muted: "#495e76"
  paper-white: "#f1f6ff"
  pure-white: "#ffffff"
  data-cyan: "#81e6ff"
  evidence-blue: "#144eb8"
  exception-orange: "#b03616"
  chart-line: "#d5deeb"
typography:
  display:
    fontFamily: "Helvetica Neue, Arial, sans-serif"
    fontSize: "clamp(2rem, 5.48vw, 4.9rem)"
    fontWeight: 650
    lineHeight: 1.01
    letterSpacing: "-0.045em"
  headline:
    fontFamily: "Helvetica Neue, Arial, sans-serif"
    fontSize: "clamp(2.2rem, 3.1vw, 2.8rem)"
    fontWeight: 650
    lineHeight: 1
    letterSpacing: "-0.045em"
  body:
    fontFamily: "Helvetica Neue, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Helvetica Neue, Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.07em"
  measurement:
    fontFamily: "ui-monospace, SFMono-Regular, monospace"
    fontSize: "1.15rem"
    fontWeight: 700
    lineHeight: 1
rounded:
  focus: "3px"
  scrollbar: "8px"
  control: "8px"
spacing:
  xs: "8px"
  sm: "13px"
  md: "18px"
  lg: "28px"
  section: "clamp(42px, 3.7vw, 64px)"
components:
  status:
    backgroundColor: "transparent"
    textColor: "{colors.deep-ocean-ink}"
    typography: "{typography.label}"
    padding: "0"
  leaderboard:
    backgroundColor: "{colors.pure-white}"
    textColor: "{colors.deep-ocean-ink}"
    rounded: "0"
  evidence-link:
    textColor: "{colors.evidence-blue}"
    typography: "{typography.body}"
---

# Design System: Needlefish Benchmark

## Overview

**Creative North Star: "The Marine Observation Bulletin"**

Needlefish presents evaluation evidence as a public bulletin from a working marine observatory: sober, exact, and legible at a glance. The navy mast and methodology frame a white leaderboard. The white wordmark, fish and favicon come from `assets/banner.png`. The interactive wave uses the published draws. A decorative wave remains beside the methodology and in the static fallback.

The system follows an editorial layout. Oversized questions create entry points, compact measurement type carries proof, and ruled tables expose the comparable evidence before any explanatory narrative. It refuses generic marketing cards and decorative dashboard chrome.

**Key Characteristics:**

- Leaderboard-first editorial hierarchy
- Deep ink and paper surfaces divided by crisp data lines
- Bold sans questions, plain sans explanation, and monospace measurements
- Cyan data signals with orange reserved for exceptions
- A static leaderboard and score chart with optional interactive views

## Colors

The palette feels like ink, instrument paper, and marked exceptions rather than software-brand decoration.

### Primary

- **Deep-Ocean Ink:** Primary text, dark surfaces, and the strongest structural rules.
- **Evidence Blue:** Links, active disclosures, chart marks, and themed scrollbars that lead toward inspectable evidence.

### Secondary

- **Data Cyan:** Selection, the mast data line, and cool informational emphasis.

### Tertiary

- **Exception Orange:** Focus on white surfaces and below-gate intervals.

### Neutral

- **Paper White:** The page field and editorial reading surface.
- **Pure White:** The leaderboard and plot surface where dense evidence needs maximum clarity.
- **Harbor Muted:** Supporting labels, explanatory copy, and secondary measurements.
- **Chart Line:** Table rules, dividers, and quiet structural boundaries.

### Named Rules

**The Evidence Before Accent Rule.** Color directs attention to data, navigation, or exceptions; it never creates a decorative marketing layer ahead of results.

Orange marks focus and failed gates on light backgrounds. Cyan identifies keyboard focus on dark surfaces.

## Typography

**Display Font:** Helvetica Neue with Arial and sans-serif fallbacks.

**Body Font:** Helvetica Neue (with Arial and sans-serif fallbacks).

**Label/Mono Font:** The platform UI monospace stack for measurements and code only.

**Character:** Tightly spaced bold headings introduce the question and each evidence section. Plain sans copy keeps methods direct, while tabular monospace makes protocol counts and ranks read like instrument output.

### Hierarchy

- **Display:** A tightly tracked, compact-line headline for the single first-viewport question, constrained to a narrow measure.
- **Headline:** Editorial section titles that reset the reading rhythm before each evidence class.
- **Body:** Plain explanatory prose with a readable maximum measure of roughly 70–72 characters.
- **Label:** Compact uppercase table and method labels with deliberate tracking.
- **Measurement:** Tabular monospace for ranks, counts, hashes, effort values, and code identifiers.

### Named Rules

**The Measurement Boundary Rule.** Monospace belongs only to measurements and code; prose, navigation, and status language remain sans-serif.

Chart values use the same precision as the table. Each interval shows both endpoints.

## Layout

The centered shell spans 88% of the viewport up to 1260px. The question shares the mast with the fish from the repository banner. A ruled strip lists four protocol facts above the results.

At 850px and below, table rows reflow around the model and score. The chart places the interval beneath the numbers, and the trust strip becomes a two-column grid. At 700px and below, the illustration moves under the introduction and navigation links occupy their own row.

**The Leaderboard-First Rule.** Result, qualification, and route status precede charts and methodology; explanation never delays access to the evidence.

## Elevation & Depth

The system uses no shadows. Depth comes from tonal contrast, ruled edges, and table headers. White evidence surfaces sit on paper through color and borders, not simulated elevation.

**The Flat Bulletin Rule.** Surfaces stay flat; hierarchy is earned with contrast, spacing, and rules rather than cards or shadows.

## Shapes

The form language is mostly square and typeset: sections, tables, plots, and route rows use straight ruled edges. Rounded controls identify the GitHub link and the view switch. Small rounding appears only where it supports interaction, including focus outlines and scrollbar thumbs.

## Components

### Mast Navigation

The white wordmark links to the top. The primary links lead to results, model comparison, the defect atlas, methodology, raw reports, and GitHub. Keyboard focus uses a contrasting outline.

### Benchmark Ocean

Each dot represents one draw from the latest scored run of a model. A dot can show a hit, a miss, a clean pass, a false positive, invalid output, or a control. Valid parity and honeypot draws are controls. The legend counts individual draws. The balanced score still uses the frozen family weights.

Scrolling aligns the wave into rows in leaderboard order, followed by models below the gate. With one model selected, the three rows represent its draws. A legend button highlights one outcome. Keyboard arrows inspect the dots. The readout links to the source report. Reduced motion keeps the wave still.

### Model Battle

The two selectors use the same runs as the ocean. Each positive case belongs to one of four groups based on which models hit it in all three draws. The groups link to their cases in the atlas. Invalid draws count against stability. Times describe the recorded run, including provider and hardware differences.

### Defect Atlas

Rows identify models, with A and B first. Columns identify positive cases by their one-based position in the frozen catalog. Cells show the number of hits and use a shared color scale from zero to three. Select a cell to see the outcome and time of each draw. The filters combine tier, changed file language, defect class, and stable-hit group. Holdouts have no public label or language.

### Trust Rail

Line icons pair with short labels on a navy strip. Vertical hairlines separate facts on desktop.

### Leaderboard

A native radio group switches between table and chart when at least three scored models are available. The table opens by default. Each qualified row shows its sequential rank, model, effort, harness, balanced score, interval, statistical group, and status. Letters group scores by paired comparisons against each group leader. Below-gate rows have no group or numeric rank. A short bar reinforces the score.

### Evidence Disclosure

Native `details` and `summary` toggle a companion row via `:has()`. An open row uses a tinted field and a minus sign. Long commands and hashes wrap inside the evidence area.

### Score Chart

- Dots mark balanced accuracy. Each horizontal line spans the 95% confidence interval.
- The focus scale begins at the nearest ten percentage points at or below the lowest confidence bound. A checkbox restores the full 0–100% range. Both views show the same values.
- The dashed comparison line uses the scored deployment report, even when the table shows a newer run of that model. The caption identifies the run date and links to the report.
- Blue marks qualified models. Orange marks models below the gate, with the failed metric beside the effort.
- Reduced motion disables the entrance and scale transitions.

### Status Marker

A hollow circle marks candidates. A filled circle marks deployment in green or a missed gate in orange. Each status includes a text label.

### Blocked Route List

- **Style:** Ruled rows expose name, exact model, provider, and reason as operational evidence rather than fake scores.
- **Responsive:** Columns collapse into one reading flow on mobile.

## Do's and Don'ts

### Do:

- **Do** lead with ranked, comparable results and show qualification status beside the score.
- **Do** preserve direct access to raw reports, hashes, route details, and blocked reasons.
- **Do** keep native keyboard behavior, visible focus, responsive table rows, and reduced-motion handling.
- **Do** source the brand artwork from the repository banner.

### Don't:

- **Don't** insert marketing cards, feature grids, or decorative claims before the leaderboard.
- **Don't** turn unavailable routes or invalid reports into zero scores.
- **Don't** use monospace as a general aesthetic font or orange as ambient decoration.
- **Don't** hide dense evidence behind runtime JavaScript or replace the semantic table with visual divs.

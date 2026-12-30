# Design Document — `@tetrascience-npm/tetrascience-react-ui`

## 1. Overview

`@tetrascience-npm/tetrascience-react-ui` is a React component library built on [shadcn/ui](https://ui.shadcn.com/) and Radix UI primitives, purpose-built for TetraScience product teams. It provides a consistent design language — tokens, base UI components, composed patterns, and scientific data visualizations — so engineers can build data-heavy laboratory/platform UIs without reinventing design decisions. Consumers get first-class dark mode support, accessible-by-default components, and a theming API that maps cleanly to their app's Tailwind setup.

---

## 2. Design Tokens & Theming

### Color Palette (CSS Variables — oklch color space)

| Token       | CSS Variable          | Light Value                   | Role                          |
| ----------- | --------------------- | ----------------------------- | ----------------------------- |
| Primary     | `--color-primary`     | `oklch(0.6945 0.1622 256.49)` | Brand blue — CTAs, links      |
| Secondary   | `--color-secondary`   | `oklch(0.4465 0.1784 269.18)` | Supporting actions            |
| Accent      | `--color-accent`      | `oklch(0.5187 0.182 305.25)`  | Highlights, badges            |
| Destructive | `--color-destructive` | `oklch(0.685 0.204 23.64)`    | Errors, delete actions        |
| Background  | `--color-background`  | `oklch(0.9665 0.0045 258.32)` | Page background               |
| Muted       | `--color-muted`       | —                             | Subtle fills, disabled states |

> Dark mode is handled via the `.dark` class on `<html>`. All variables are redefined under `.dark { }` in `src/index.tailwind.css` — no separate stylesheet needed.

### Typography

- **Font family**: Inter Tight (`@fontsource-variable/inter-tight`, face name `Inter Tight Variable`), variable weight 100–900. Inter Tight is the TetraScience brand typeface (Style Guide v1.0, May 2024) and the `--font-sans` of the TetraScience Design System, so product UI and brand surfaces set in the same face. The kit shipped Inter (the wider text cut) through 1.1.x; 1.2.0 switched (UXT-255). Inter Tight runs about 8–10% narrower at 11–14px, which is where column widths and truncation points move for consumers.
- Scale follows Tailwind defaults (`text-xs` → `text-4xl`), plus a kit-added `text-2xs` (10px) for dense UI
- No custom type scale — lean on Tailwind utilities directly

### Spacing & Radius

| Token       | CSS Variable                   | Value         |
| ----------- | ------------------------------ | ------------- |
| Base radius | `--radius`                     | `0.625rem`    |
| Small       | `--radius-sm`                  | base − offset |
| Large → 4XL | `--radius-lg` … `--radius-4xl` | base + offset |

Spacing uses Tailwind's default scale. No custom spacing tokens.

### Token → Tailwind Mapping

Tokens live in `src/index.tailwind.css` as CSS custom properties under `:root` / `.dark`, inside the `ts-ui-kit` cascade layer (see §9, _Document-level CSS_). Tailwind 4 reads them automatically via `@theme inline`. Override them in your app's CSS — your unlayered declaration wins regardless of import order:

```css
/* your-app/globals.css */
@import "@tetrascience-npm/tetrascience-react-ui/index.css";

:root {
  --color-primary: oklch(0.72 0.19 140); /* swap to green brand */
}
```

### Chart Color Palette

`src/utils/colors.ts` exports a `CHART_COLORS` array of 12 CVD-friendly categorical colors (backed by the `--chart-1` … `--chart-12` tokens), plus `CHART_SEQUENTIAL` / `CHART_DIVERGING` ramps and a `toPlotlyColorscale()` helper, used consistently across all chart components. Import via:

```ts
import {
  CHART_COLORS,
  CHART_SEQUENTIAL,
  CHART_DIVERGING,
  toPlotlyColorscale,
} from "@tetrascience-npm/tetrascience-react-ui";
```

---

## 3. Component Inventory

| Component                | Category           | Base (shadcn)              | Key Additions                                                                           | Status |
| ------------------------ | ------------------ | -------------------------- | --------------------------------------------------------------------------------------- | ------ |
| `Button`                 | Actions            | `button`                   | 8 size variants, icon-only mode                                                         | Stable |
| `ButtonGroup`            | Actions            | —                          | Segmented button container                                                              | Stable |
| `Toggle`                 | Actions            | `toggle`                   | Pressable on/off button                                                                 | Stable |
| `ToggleGroup`            | Actions            | `toggle-group`             | Exclusive/multi-select toggle set                                                       | Stable |
| `Calendar`               | Forms & Inputs     | `calendar`                 | —                                                                                       | Stable |
| `Checkbox`               | Forms & Inputs     | `checkbox`                 | —                                                                                       | Stable |
| `CodeEditor`             | Forms & Inputs     | —                          | Monaco editor, theme-aware                                                              | Stable |
| `Combobox`               | Forms & Inputs     | `command`                  | Searchable select                                                                       | Stable |
| `Field`                  | Forms & Inputs     | —                          | Label + input + error wrapper                                                           | Stable |
| `Input`                  | Forms & Inputs     | `input`                    | —                                                                                       | Stable |
| `InputGroup`             | Forms & Inputs     | —                          | Leading/trailing adornments                                                             | Stable |
| `Label`                  | Forms & Inputs     | `label`                    | —                                                                                       | Stable |
| `RadioGroup`             | Forms & Inputs     | `radio-group`              | —                                                                                       | Stable |
| `Select`                 | Forms & Inputs     | `select`                   | —                                                                                       | Stable |
| `Slider`                 | Forms & Inputs     | `slider`                   | —                                                                                       | Stable |
| `Switch`                 | Forms & Inputs     | `switch`                   | —                                                                                       | Stable |
| `Textarea`               | Forms & Inputs     | `textarea`                 | —                                                                                       | Stable |
| `Breadcrumb`             | Navigation & Menus | `breadcrumb`               | —                                                                                       | Stable |
| `Command`                | Navigation & Menus | `command`                  | Command palette / search                                                                | Stable |
| `ContextMenu`            | Navigation & Menus | `context-menu`             | —                                                                                       | Stable |
| `DropdownMenu`           | Navigation & Menus | `dropdown-menu`            | —                                                                                       | Stable |
| `Menubar`                | Navigation & Menus | `menubar`                  | —                                                                                       | Stable |
| `NavigationMenu`         | Navigation & Menus | `navigation-menu`          | —                                                                                       | Stable |
| `Sidebar`                | Navigation & Menus | `sidebar`                  | App-level sidebar pattern                                                               | Stable |
| `Tabs`                   | Navigation & Menus | `tabs`                     | —                                                                                       | Stable |
| `Accordion`              | Layout & Structure | `accordion`                | —                                                                                       | Stable |
| `AspectRatio`            | Layout & Structure | `aspect-ratio`             | —                                                                                       | Stable |
| `Card`                   | Layout & Structure | `card`                     | —                                                                                       | Stable |
| `Collapsible`            | Layout & Structure | `collapsible`              | —                                                                                       | Stable |
| `Resizable`              | Layout & Structure | `resizable`                | —                                                                                       | Stable |
| `ScrollArea`             | Layout & Structure | `scroll-area`              | —                                                                                       | Stable |
| `Separator`              | Layout & Structure | `separator`                | —                                                                                       | Stable |
| `AlertDialog`            | Overlays           | `alert-dialog`             | —                                                                                       | Stable |
| `Dialog`                 | Overlays           | `dialog`                   | —                                                                                       | Stable |
| `HoverCard`              | Overlays           | `hover-card`               | —                                                                                       | Stable |
| `Popover`                | Overlays           | `popover`                  | —                                                                                       | Stable |
| `Sheet`                  | Overlays           | `sheet`                    | —                                                                                       | Stable |
| `Tooltip`                | Overlays           | `tooltip`                  | —                                                                                       | Stable |
| `Alert`                  | Feedback & Status  | `alert`                    | —                                                                                       | Stable |
| `Banner`                 | Feedback & Status  | —                          | Full-width dismissible page-level banner                                                | Stable |
| `Progress`               | Feedback & Status  | `progress`                 | Determinate + indeterminate progress bar                                                | Stable |
| `Skeleton`               | Feedback & Status  | `skeleton`                 | —                                                                                       | Stable |
| `Sonner`                 | Feedback & Status  | `sonner`                   | Toast notifications                                                                     | Stable |
| `Spinner`                | Feedback & Status  | —                          | Loading indicator                                                                       | Stable |
| `Avatar`                 | Data Display       | `avatar`                   | —                                                                                       | Stable |
| `Badge`                  | Data Display       | `badge`                    | —                                                                                       | Stable |
| `Carousel`               | Data Display       | `carousel`                 | —                                                                                       | Stable |
| `CodeBlock`              | Data Display       | —                          | Read-only highlighted code, slim Shiki highlighter                                      | Stable |
| `DataTable`              | Data Display       | —                          | TanStack Table v9, tesseract-tables engine above 10,000 rows, pagination, column toggle | In Dev |
| `Item`                   | Data Display       | —                          | Generic list/menu item                                                                  | Stable |
| `Kbd`                    | Data Display       | —                          | Keyboard shortcut indicator                                                             | Stable |
| `Snippet`                | Data Display       | —                          | Copy-to-clipboard command box, built on InputGroup                                      | Stable |
| `Table`                  | Data Display       | `table`                    | —                                                                                       | Stable |
| `TetraScienceIcon`       | Data Display       | —                          | Brand icon component                                                                    | Stable |
| `Text`                   | Data Display       | —                          | Preset type scale, `as` + `variant` independent                                         | Beta   |
| `Tree`                   | Data Display       | —                          | WAI-ARIA tree view, roving focus, typeahead, `*`, guides                                | Beta   |
| `AppLayout`              | Composed           | —                          | Full app shell with sidebar                                                             | Stable |
| `AppHeader`              | Composed           | —                          | Top nav with avatar/actions                                                             | Stable |
| `Main`                   | Composed           | —                          | Main content area with navbar, sidebar, tab bar                                         | Stable |
| `Navbar`                 | Composed           | —                          | Secondary nav bar                                                                       | Stable |
| `ProcessFlow`            | Composed           | —                          | Controlled multi-step workflow visualizer                                               | Stable |
| `Sidebar` (composed)     | Composed           | —                          | App sidebar with navigation sections                                                    | Stable |
| `LaunchContent`          | Composed           | —                          | Launch/welcome content panel                                                            | Stable |
| `ProtocolConfiguration`  | Composed           | —                          | Protocol config form                                                                    | Stable |
| `ProtocolYamlCard`       | Composed           | —                          | YAML protocol display card                                                              | Stable |
| `AssistantModal`         | Composed           | `dialog`                   | AI assistant chat modal                                                                 | Beta   |
| `CodeScriptEditorButton` | Composed           | —                          | Button that opens code/script editor                                                    | Stable |
| `PythonEditorModal`      | Composed           | `dialog` + CodeEditor      | Python script editor                                                                    | Stable |
| `TdpSearch`              | Composed           | `command`                  | TetraScience data platform search                                                       | Stable |
| `TdpLink`                | Composed           | —                          | TDP-aware link component                                                                | Stable |
| `TopBar`                 | Composed           | —                          | Sticky 3-slot header (left/center/right)                                                | Stable |
| `UserMenu`               | Composed           | `avatar` + `dropdown-menu` | Avatar + account dropdown                                                               | Stable |
| `PageHeader`             | Composed           | —                          | Page title + subtitle + trailing action slot                                            | Beta   |
| `AppShellSimple`         | Composed           | —                          | Top bar + tri-state side nav; lighter than DataAppShell                                 | Beta   |
| `PlateMapEditor`         | Composed           | `card` + `table`           | Plate-map editing surface (form + grid + manifest)                                      | Stable |
| `PlateMapForm`           | Composed           | —                          | Card-agnostic well-metadata form panel                                                  | Stable |
| `PlateMapGrid`           | Composed           | —                          | Card-agnostic plate grid panel (toolbar + hover + grid)                                 | Stable |
| `PlateMapManifest`       | Composed           | `table`                    | Card-agnostic sample-manifest panel                                                     | Stable |
| `PlatePaintGrid`         | Composed           | —                          | Drag-to-select SVG well grid                                                            | Stable |
| `WellMetadataForm`       | Composed           | —                          | Staged-value field form driving Apply/Clear                                             | Stable |
| `WellManifestTable`      | Composed           | `table` + `data-table`     | Per-well table with filter, group-by, fill-down                                         | Stable |
| `WellLegend`             | Composed           | `card`                     | Colour-swatch legend for plate categories                                               | Stable |
| `PlateMapPlateSelector`  | Composed           | `select` + `tabs`          | Plate chooser (dropdown or tabs variant)                                                | Stable |
| `PlateMapActionsMenu`    | Composed           | `dropdown-menu`            | CSV/template import + export menu                                                       | Stable |
| `AreaPlot`               | Chart              | —                          | Plotly area chart                                                                       | Stable |
| `BarChart`               | Chart              | —                          | Plotly bar chart (grouped/stacked)                                                      | Stable |
| `LinePlot`               | Chart              | —                          | Plotly line chart                                                                       | Stable |
| `ScatterPlot`            | Chart              | —                          | Plotly scatter (marker symbols, stacked variant)                                        | Stable |
| `Histogram`              | Chart              | —                          | Plotly histogram                                                                        | Stable |
| `PieChart`               | Chart              | —                          | Plotly pie                                                                              | Stable |
| `BoxPlot`                | Chart              | —                          | Plotly box plot                                                                         | Stable |
| `Chromatogram`           | Chart              | —                          | HPLC chromatogram with peak detection                                                   | Stable |
| `StackedChromatogram`    | Chart              | —                          | Stacked/overlaid chromatogram runs                                                      | Stable |
| `Electropherogram`       | Chart              | —                          | Sequencing trace viewer (A/T/G/C base peaks)                                            | Stable |
| `PlateMap`               | Chart              | —                          | 96/384-well plate visualization + generic heatmap                                       | Stable |
| `ScatterPlotInteractive` | Chart              | —                          | Zoomable scatter with selection                                                         | Stable |

---

### 3.1 Where a new component goes

Two independent decisions. Getting them confused is how the kit ended up with a
two-story `Composed/` section and a clipboard widget filed under AI Elements.

**1. Source directory** — how the code is organised. See
[`CONTRIBUTING.md`](./CONTRIBUTING.md#component-patterns) for file layout.

| If it is…                                                | Directory                                      |
| -------------------------------------------------------- | ---------------------------------------------- |
| A thin wrapper over a Radix / Base UI primitive          | `src/components/ui/` (single `kebab-case.tsx`) |
| A composition of several primitives, or app-shell chrome | `src/components/composed/<PascalCase>/`        |
| A Plotly visualization                                   | `src/components/charts/<PascalCase>/`          |
| A chat / agent surface                                   | `src/components/ai/` (single `kebab-case.tsx`) |

**2. Storybook `title`** — how consumers _find_ it. This is a separate question,
and the directory does not decide it: `Snippet` lives in `ui/` and `Chat` lives
in `composed/`, but they are titled `Components/Data Display/Snippet` and
`AI Elements/Conversation/Chat` respectively. Title by **what a consumer is
shopping for**, not by where the file sits.

| Section               | Contains                                 | Sub-categories                                                                                                   |
| --------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `Foundations/`        | Tokens, type, spacing, elevation, icons  | — (flat)                                                                                                         |
| `Components/`         | Reusable primitives                      | Actions · Forms & Inputs · Navigation & Menus · Layout & Structure · Overlays · Feedback & Status · Data Display |
| `AI Elements/`        | Chat & agent UI                          | Conversation · Input · Agent Activity · Attribution · Status & Effects                                           |
| `Design Patterns/`    | Multi-primitive compositions, app shells | — (flat)                                                                                                         |
| `Data Viz/`           | Charts and scientific plots              | — (flat)                                                                                                         |
| `TetraData Platform/` | TDP-specific, not reusable outside TDP   | — (flat)                                                                                                         |

Rules:

- **A `Components/` or `AI Elements/` story must name a sub-category.**
  `Components/MyThing` is wrong; `Components/Data Display/MyThing` is right.
  There is no "Other" bucket — if nothing fits, that is a signal the taxonomy
  needs a new category, so raise it rather than inventing a section.
- **The sub-category must match this component's `Category` column above.**
  That column is the single source of truth; the two drifting apart is a real
  defect this table has had before.
- **Add a row to the §3 inventory** in the same PR. A component absent from the
  table is invisible to anyone planning work against the kit.
- **Never create a new top-level section** for one or two stories. `Composed/`
  was exactly that mistake.
- **Ordering is explicit, not alphabetical.** New sub-categories must be added
  to `storySort.order` in [`.storybook/preview.ts`](./.storybook/preview.ts) or
  they sort alphabetically and land in an arbitrary spot.

Renaming or re-nesting an existing story is safe for Zephyr — both
`scripts/zephyr/*` read only the **last** title segment (the component name) and
the source directory, never the category path. Changing the last segment is what
breaks the mapping. Story _IDs_ do change with the category path, so external
deep links do not survive a move.

## 4. Component API Conventions

### Prop Naming

All components follow shadcn conventions:

| Prop        | Type             | Purpose                              |
| ----------- | ---------------- | ------------------------------------ |
| `variant`   | string (CVA key) | Visual style variant                 |
| `size`      | string (CVA key) | Size variant (`xs` → `2xl`)          |
| `asChild`   | boolean          | Render as child element (Radix slot) |
| `className` | string           | Tailwind override classes            |

### Variant Definition (CVA)

```tsx
import { cva, type VariantProps } from "class-variance-authority";

const buttonVariants = cva("inline-flex items-center justify-center rounded-md font-medium transition-colors", {
  variants: {
    variant: {
      default: "bg-primary text-primary-foreground hover:bg-primary/90",
      outline: "border border-input bg-transparent hover:bg-accent",
      destructive: "bg-destructive text-white hover:bg-destructive/90",
      ghost: "hover:bg-accent hover:text-accent-foreground",
      link: "text-primary underline-offset-2 hover:underline",
    },
    size: {
      xs: "h-6 px-2 text-xs",
      sm: "h-8 px-3 text-sm",
      md: "h-9 px-4 text-sm", // default
      lg: "h-10 px-6 text-base",
      xl: "h-12 px-8 text-lg",
    },
  },
  defaultVariants: { variant: "default", size: "md" },
});

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}
```

### Composition Pattern

Compound components use Radix primitives directly (no wrapper abstraction). Named sub-components are re-exported alongside the root:

```tsx
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@tetrascience-npm/tetrascience-react-ui";
```

### Link Style

There is one style for text links: primary colour and no underline at rest
(`text-primary`), an underline with a 2px offset on hover
(`hover:underline underline-offset-2`), and a visible focus ring on keyboard
focus. `TDPLink` and the `link` variants of `Button` and `Badge` follow it. A link
inside a block of body text adds `className="underline"`, because colour alone does not
distinguish it from the surrounding text (WCAG 1.4.1).

### Accessibility Requirements

Every component must:

- Support full keyboard navigation (tab, arrow keys, enter/space, escape)
- Include correct ARIA roles via Radix primitives
- Maintain visible focus rings (never `outline: none` without a replacement)
- Work with screen readers (tested with VoiceOver + NVDA)
- Honor `prefers-reduced-motion` for any animations

Some components cannot supply their own accessible name and require one from
the consumer. `Progress` is the current example: it renders
`role="progressbar"`, which WCAG requires to be named, but the bar has no
inherent label — pass `aria-label` (or `aria-labelledby` pointing at a visible
caption) at every call site. Storybook's axe check (`a11y: { test: "error" }`)
fails the story if you don't.

---

## 5. Usage & Integration

### Installation

```bash
# Install the package
npm install @tetrascience-npm/tetrascience-react-ui

# Import styles in your app entry point
import "@tetrascience-npm/tetrascience-react-ui/index.css";
```

Requires React 18.2+ or 19+, Tailwind CSS 4+, and Tailwind's Vite plugin in the consumer app.

### Overriding Theme Tokens

```css
/* app/globals.css */
@import "@tetrascience-npm/tetrascience-react-ui/index.css";

:root {
  --color-primary: oklch(0.72 0.19 140); /* brand green */
  --radius: 0.375rem; /* tighter corners */
}
```

### Extending a Component

Wrap and extend — don't fork:

```tsx
import { Button, type ButtonProps } from "@tetrascience-npm/tetrascience-react-ui";

interface IconButtonProps extends ButtonProps {
  icon: React.ReactNode;
  label: string; // required for a11y when no visible text
}

export function IconButton({ icon, label, ...props }: IconButtonProps) {
  return (
    <Button size="sm" aria-label={label} {...props}>
      {icon}
    </Button>
  );
}
```

### End-to-End Example — A Protocol Configuration Form

```tsx
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
  Input,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@tetrascience-npm/tetrascience-react-ui";

export function ProtocolForm() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>New Protocol</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Field>
          <FieldLabel htmlFor="protocol-name">
            <FieldTitle>
              Protocol Name <span aria-hidden="true">*</span>
            </FieldTitle>
          </FieldLabel>
          <FieldContent>
            <Input id="protocol-name" placeholder="e.g. HPLC Analysis v2" required />
          </FieldContent>
        </Field>

        <Field>
          <FieldLabel htmlFor="instrument-type">
            <FieldTitle>Instrument Type</FieldTitle>
          </FieldLabel>
          <FieldContent>
            <Select>
              <SelectTrigger id="instrument-type">
                <SelectValue placeholder="Select instrument" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="hplc">HPLC</SelectItem>
                <SelectItem value="ms">Mass Spectrometer</SelectItem>
              </SelectContent>
            </Select>
          </FieldContent>
        </Field>

        <div className="flex gap-2 justify-end">
          <Button variant="outline">Cancel</Button>
          <Button>Save Protocol</Button>
        </div>
      </CardContent>
    </Card>
  );
}
```

---

## 6. Visual & Interaction Principles

- **Data-dense by default** — components are sized and spaced for information-heavy scientific dashboards, not marketing pages. Padding is conservative; readable at `text-sm`.
- **Consistent color semantics** — green = success, orange = caution, red = error, blue = action. Never repurpose semantic colors for decoration.
- **Motion is purposeful** — transitions only where they communicate state change (e.g., dialog open, toast appear). No decorative animations that slow down power users.
- **Dark mode is first-class** — every token is defined for both `:root` and `.dark`. Components are tested in both modes; chart palettes are contrast-checked in both.
- **The stylesheet makes no document-level claims** — every kit-authored rule is layered (`@layer ts-ui-kit`) and namespaced, so a host's own CSS always outranks it, and `index.scoped.css` confines it to `[data-ts-ui-root]` for code embedded in a page it does not own (SW-2596). `yarn check:css-leaks` enforces this on every build.
- **Accessibility is non-negotiable** — Radix primitives handle the hard parts (focus traps, ARIA, keyboard nav). Custom components must meet the same bar. WCAG AA contrast is the floor.

---

## 7. Key Design Decisions

- **shadcn/ui over a traditional component library** — shadcn ships source files, not a sealed black-box package. This gives teams the ability to read, debug, and fork individual components without fighting opaque internals. The `radix-nova` style preset was chosen over the default `new-york` for its tighter visual density.

- **Plotly.js for all charts** — Scientific data (chromatograms, plate maps, scatter overlays) requires zoom, pan, export-to-PNG, and custom hover templates out of the box. Plotly provides all of these; lighter libraries (Recharts, Victory) do not. A `usePlotlyTheme` hook synchronizes Plotly's layout colors with the active Tailwind theme.

- **oklch color space** — oklch produces perceptually uniform tints/shades, which means `primary/80` looks 20% lighter to the human eye — not just mathematically lighter. This makes token arithmetic predictable in both light and dark modes.

- **Separate server entry points** — Cloud SDK dependencies (AWS, Snowflake, Databricks) are large and Node-only. Splitting them into `./server/providers/*` sub-exports ensures zero client bundle impact when consumers only import UI components.

- **CVA for all variant logic** — `class-variance-authority` centralizes variant definitions in a single object, making it easy to audit all visual states, add new variants without touching JSX, and generate typed prop interfaces automatically.

# NETLAB DC Visual Design System

## Design intent

Premium industrial engineering: quiet surfaces, precise alignment, legible technical data, restrained status color, and original equipment artwork. The product should feel like a desktop instrument for building and diagnosing networks, not a marketing site or generic KPI dashboard.

## Product-wide visual parity

Professional quality is a release invariant for every major module, not a finish pass reserved for the topology canvas or 3D room. Main Menu, project management, device library, physical views, configuration, CLI, simulation, packet/event inspection, Monitoring/NOC, Data Center Management, Rack Elevation, 3D Data Center, and Settings all use the same visual language, interaction quality, typography, spacing, focus/error/empty states, and accessibility expectations.

Rack Elevation and 3D Data Center are NETLAB DC signature experiences. They receive extra equipment fidelity, physical interaction, cross-view navigation, rack/cabling detail, and inspection states. That additional investment is additive: it must not come from shipping another module as a placeholder. Each milestone owns both its functional behavior and a visually complete, reviewed presentation of that behavior.

## Color tokens

| Token | Value | Use |
|---|---|---|
| Background | `#080C13` | Application frame and inactive areas |
| Secondary | `#101722` | Navigation and secondary chrome |
| Workspace | `#111923` | Main canvas/background |
| Panel | `#18222F` | Inspectors, palette, device panels |
| Elevated | `#202C3A` | Menus, floating surfaces, active rows |
| Border | `#344255` | Dividers and control outlines |
| Blue | `#3D9EFF` | Primary action, selection, interactive focus |
| Cyan | `#22C3D6` | Secondary data highlight and topology accent |
| Green | `#35C77B` | Operational/up/success state |
| Amber | `#E7A43C` | Warning, transitional, attention state |
| Red | `#E45151` | Error, down, destructive state |
| Text primary | `#E8EEF5` | Main content |
| Text secondary | `#A7B4C4` | Labels and supporting content |
| Text muted | `#78889A` | Disabled and low-priority metadata |

Use semantic tokens rather than raw colors in components. Status indicators always include a label, icon shape, or accessible text; color is supplementary. Reserve bright blue for active focus/selection, not decoration.

## Typography

- **UI:** Inter, with a system sans-serif fallback. Geist is an acceptable alternative if selected consistently before implementation.
- **Technical/terminal:** IBM Plex Mono, with a system monospace fallback.
- **Display/title:** 24/32 px, semibold; used sparingly for menu/project titles.
- **Panel title:** 15/20 px, semibold.
- **Body/control:** 13/18 px regular.
- **Dense table:** 12/16 px; preserve readable row height and contrast.
- **Technical value:** 12/16 px mono; use tabular numbers for addresses, counters, ports, and timestamps.
- **Micro-label:** 11/14 px medium, uppercase only for short section labels.

Avoid low-contrast thin type, excessive uppercase, and oversized dashboard headlines inside the engineering workspace.

## Spacing and shape

Use a 4 px base scale: `4, 8, 12, 16, 20, 24, 32, 40`. Dense inspectors may use 8/12 px gaps; major regions use 16/24 px. Standard controls are 30-34 px high. The main toolbar is compact; content should not be padded like oversized cards.

Corner radii: 4 px for fields and compact controls, 6 px for panels, 8 px for dialogs. Avoid pill-shaped controls except small status chips where appropriate. Borders and subtle surface changes define hierarchy; shadows are reserved for floating overlays.

## Iconography and device artwork

Use one consistent, license-appropriate outline icon family with 16/20 px grid sizing. Pair unfamiliar actions with text or tooltips; do not use emoji.

Device silhouettes must be original and category-distinct:

- PC: monitor, stand, and compact tower or all-in-one silhouette.
- Laptop: open display/base with a distinct thin profile.
- Router: low-profile chassis with WAN/LAN indicators.
- L2/L3 switch: rack-width chassis, differentiated port groups and label.
- Firewall: appliance silhouette with security-zone cue.
- Server/storage: rack chassis with bays, drive/airflow marks, and status LEDs.
- Access point: ceiling/puck silhouette.
- Load balancer: appliance silhouette with traffic/cluster cue.
- Leaf/spine/border leaf: switch base artwork plus clear role badge, not a generic icon.

Port positions are explicit connection targets. Port IDs, occupancy, and link state have separate visual indicators. The model—not the SVG—determines capability and connection validity.

Rack artwork respects device height in U, chassis width, front/rear orientation, bezel/drive-bay/airflow detail appropriate to the modeled device, and visible identity/status. Patch panels expose numbered port groups; PDUs and cable managers have distinct physical silhouettes. 3D racks share this equipment language, show rack labels and equipment placement, and use restrained lighting/materials to establish a clear industrial data-center identity rather than decorative sci-fi styling.

## State and motion

- Hover: modest surface lift/border change; never changes topology state.
- Focus: visible 2 px blue outline with adequate offset.
- Selected: blue outline plus selected label/inspector; distinguish from hover.
- Error: red icon, text, and field-level explanation.
- Warning/transitional: amber indicator and explanatory text.
- Disabled: muted text and reduced emphasis, but still legible.
- Up/operational: green state mark plus label.
- Down: red or muted state mark plus label.

Motion is purposeful and brief (120-180 ms for hover/focus transitions). Packet animation may illustrate an existing event trace but must not be the only way to understand forwarding. Respect reduced-motion preferences.

## Responsive behavior

The initial product targets desktop, not mobile. At narrower desktop widths, palettes/inspectors collapse to tabs or temporary drawers, the canvas retains priority, and bottom panels become docked tabs. No controls may be clipped below the minimum supported window size. Define and test minimum window dimensions during implementation.

Data Center Management and signature views use the same minimum-window discipline: scene/canvas space remains useful, secondary inventory/inspection panels collapse first, and key selection, navigation, and status controls remain available.

## Dialogs and panels

Dialogs have explicit titles, concise consequence text, keyboard-safe focus, and clear primary/secondary actions. Destructive actions use red only for the destructive action and require confirmation where loss is consequential.

Docked panels share header height, resize handles, tab style, close affordance, and focus treatment. Floating device windows use one title bar and tab strip pattern, bounded minimum size, z-order/focus feedback, and predictable close behavior. Do not mix unrelated window systems.

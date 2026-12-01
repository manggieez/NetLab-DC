# Device Artwork Guidelines

## Asset contract

Use original SVG artwork with a viewBox, minimal path count, explicit semantic groups, and no embedded raster images or external fonts. Artwork is decorative/presentation; stable port IDs and device capabilities live in the domain model. The same model must not be inferred from SVG coordinates.

## Silhouette families

- **PC:** monitor and stand plus distinct tower or all-in-one body.
- **Laptop:** open display/base with keyboard plane.
- **Router:** compact appliance, WAN and LAN port groups.
- **Layer 2 switch:** rack-width chassis with a repeated, clearly grouped port field.
- **Layer 3 switch:** related chassis, but differentiated by model marking and capability label rather than misleading arbitrary shapes.
- **Firewall:** appliance chassis with a security-zone marker and distinct interface groups.
- **Server:** rack ears, faceplate, bay/vent pattern, and labeled management/network ports when shown.
- **Storage:** drive-array enclosure with recognizable drive-bay pattern.
- **Access point:** disc/puck or compact ceiling unit.
- **Load balancer:** appliance silhouette and cluster/traffic cue.
- **Leaf switch:** switch silhouette with explicit “LEAF” role tag.
- **Spine switch:** switch silhouette with explicit “SPINE” role tag.
- **Border leaf:** leaf base with explicit external/border role tag.

## Scale and states

Provide canvas, palette-thumbnail, and rack-elevation variants. Preserve the recognizable silhouette at small sizes by simplifying detail. State overlays (up, down, warning, selected) use consistent shape and labels; they do not recolor the entire drawing in a way that hides device identity.

Port targets have an invisible hit area at least 24 by 24 CSS px where layout permits, with visible focus/occupancy cues. Exact port IDs are attached by the application, not encoded as assumptions in artwork paths.

## Review checklist

- Is the device type recognizable without color?
- Are connection points visible and individually selectable?
- Does down/selected state remain distinguishable?
- Does the icon remain legible on dark panel and canvas surfaces?
- Does artwork imply a capability the model does not support?
- Are front/rear rack views consistent with the physical model?

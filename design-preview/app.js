/* Design-only navigation and mock interactions. No networking behavior is implemented. */
(function () {
  "use strict";

  const screens = [
    { id: "menu", label: "Main Menu", group: "START" },
    { id: "project", label: "New / Open Project", group: "START" },
    { id: "workspace", label: "Network Workspace", group: "TOPOLOGY" },
    { id: "palette", label: "Device Palette", group: "TOPOLOGY" },
    { id: "device", label: "Device Configuration", group: "DEVICE" },
    { id: "physical", label: "Physical Hardware", group: "DEVICE" },
    { id: "desktop", label: "PC Desktop", group: "DEVICE" },
    { id: "router", label: "Switch / Router Config", group: "DEVICE" },
    { id: "cli", label: "CLI Terminal", group: "DEVICE" },
    { id: "switch-cli", label: "Switch CLI", group: "DEVICE" },
    { id: "realtime", label: "Realtime Simulation", group: "SIMULATION" },
    { id: "events", label: "Simulation Events", group: "SIMULATION" },
    { id: "packet", label: "Packet Inspector", group: "SIMULATION" },
    { id: "dc-management", label: "Data Center Management", group: "DATA CENTER" },
    { id: "rack", label: "Rack Elevation", group: "DATA CENTER" },
    { id: "datacenter", label: "3D Data Center", group: "DATA CENTER" },
    { id: "monitor", label: "Monitoring", group: "OPERATIONS" },
    { id: "settings", label: "Settings", group: "OPERATIONS" }
  ];

  const icon = (name) => `<svg class="svg-icon" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
  const heading = (eyebrow, title, description, action = "") =>
    `<div class="page-heading"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1>${description ? `<p>${description}</p>` : ""}</div>${action}</div>`;
  const panel = (title, body, hint = "") =>
    `<section class="panel"><div class="panel-header"><h3>${title}</h3><span class="hint">${hint}</span></div><div class="panel-body">${body}</div></section>`;
  const btn = (label, action, primary = false, extra = "") =>
    `<button class="btn${primary ? " primary" : ""} ${extra}" data-action="${action}">${label}</button>`;

  const pcArt = (name) => `<svg class="device-illustration" viewBox="0 0 220 100" role="img" aria-label="${name} desktop computer illustration">
    <rect class="chassis" x="48" y="12" width="112" height="62" rx="4"/><rect class="detail" x="55" y="19" width="98" height="47" rx="2"/>
    <path class="detail" d="M92 75h25v8H92zM82 84h45v4H82z"/><rect class="chassis" x="169" y="22" width="31" height="65" rx="3"/>
    <circle class="led" cx="184" cy="31" r="2"/><path class="detail" d="M175 42h19v3h-19zm0 8h19v3h-19z"/><text class="label" x="106" y="48" text-anchor="middle">NETLAB PC</text>
  </svg>`;
  const switchArt = (name) => `<svg class="device-illustration" viewBox="0 0 280 90" role="img" aria-label="${name} Ethernet switch illustration">
    <rect class="chassis" x="15" y="20" width="250" height="52" rx="5"/><path class="detail" d="M28 29h32v33H28z"/><circle class="led" cx="37" cy="38" r="2"/><circle class="led" cx="46" cy="38" r="2"/>
    <g>${Array.from({ length: 12 }, (_, i) => `<rect class="port" x="${75 + (i % 6) * 27}" y="${31 + Math.floor(i / 6) * 18}" width="19" height="11" rx="1"/>`).join("")}</g>
    <text class="label" x="44" y="56" text-anchor="middle">PWR</text><text class="label" x="230" y="63" text-anchor="middle">${name}</text>
  </svg>`;
  const state = (text, tone = "green") => `<span class="state"><i class="status-dot ${tone}"></i><span class="state-text">${text}</span></span>`;
  const field = (label, value, id) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" class="input" value="${value}"></div>`;
  function deviceWindow(name, model, active, body, switchDevice = false) {
    const tabs = switchDevice ? ["Physical", "Config", "CLI"] : ["Physical", "Config", "Desktop", "CLI"];
    const targets = { Physical: "physical", Config: switchDevice ? "router" : "device", Desktop: "desktop", CLI: switchDevice ? "switch-cli" : "cli" };
    return `<div class="device-window"><div class="device-title"><span><strong>${name}</strong> <span class="muted">· ${model}</span></span>${state("Operational")}</div>
      <div class="device-tabs" role="tablist" aria-label="${name} device views">${tabs.map((tab) => `<button type="button" class="device-tab${tab === active ? " active" : ""}" role="tab" aria-selected="${tab === active}" data-action="device-tab" data-target="${targets[tab]}">${tab}</button>`).join("")}</div>
      <div class="device-content">${body}</div></div>`;
  }

  function workspace() {
    return `<div class="canvas-layout">
      <div class="toolbar canvas-toolbar">
        <button class="btn small-btn primary" data-action="tool-select">Select</button>
        <button class="btn small-btn" data-action="tool-cable">${icon("cable")} Cable</button>
        <button class="btn small-btn" data-action="tool-delete">Delete</button><span class="separator"></span>
        <button class="btn small-btn" data-action="undo">Undo</button><button class="btn small-btn" data-action="redo">Redo</button>
        <span class="separator"></span><button class="btn small-btn" data-action="mode">Realtime</button><button class="btn small-btn" data-action="mode">Simulation</button>
        <span style="margin-left:auto" class="muted mono">100%</span>
      </div>
      <aside class="panel palette-panel"><div class="panel-header"><h3>Devices</h3><span class="hint">3 placed</span></div>
        <div class="panel-body"><input class="input" placeholder="Search inventory"><div class="section-label" style="margin:12px 0 4px">End Devices</div>
          <div class="palette-item" data-action="select-pc"><span class="mini-device">PC</span><span><strong>PC</strong><small>1 Ethernet port</small></span></div>
          <div class="section-label" style="margin:12px 0 4px">Network</div>
          <div class="palette-item" data-action="select-switch"><span class="mini-device">SW</span><span><strong>Layer 2 Switch</strong><small>12 × 1 GbE</small></span></div>
          <div class="palette-item"><span class="mini-device">RTR</span><span><strong>Router</strong><small>Planned</small></span></div>
        </div>
      </aside>
      <section class="canvas-surface" aria-label="Topology canvas mockup">
        <svg class="topology-svg" viewBox="0 0 680 340" preserveAspectRatio="none">
          <path class="link" d="M150 154 C220 154 240 154 310 154"/><path class="link" d="M370 154 C440 154 460 154 530 154"/>
          <g transform="translate(95 126)"><rect class="node" width="110" height="56" rx="5"/><text x="55" y="23" text-anchor="middle">PC-A</text><text class="port-label" x="55" y="40" text-anchor="middle">Ethernet0 · 192.168.10.10</text><circle class="port-dot" cx="105" cy="28" r="4"/></g>
          <g transform="translate(285 126)"><rect class="node selected" width="110" height="56" rx="5"/><text x="55" y="23" text-anchor="middle">SW-1</text><text class="port-label" x="55" y="40" text-anchor="middle">L2 SWITCH · 2 / 12 CONNECTED</text><circle class="port-dot" cx="5" cy="28" r="4"/><circle class="port-dot" cx="105" cy="28" r="4"/></g>
          <g transform="translate(475 126)"><rect class="node" width="110" height="56" rx="5"/><text x="55" y="23" text-anchor="middle">PC-B</text><text class="port-label" x="55" y="40" text-anchor="middle">Ethernet0 · 192.168.10.20</text><circle class="port-dot" cx="5" cy="28" r="4"/></g>
          <text class="port-label" x="223" y="143" text-anchor="middle">eth0 — Gi0/1</text><text class="port-label" x="455" y="143" text-anchor="middle">Gi0/2 — eth0</text>
        </svg>
      </section>
      <aside class="panel inspector-panel"><div class="panel-header"><h3>Inspector</h3><span class="hint">SW-1</span></div><div class="panel-body">
        <div class="section-label">Device</div><div style="margin:8px 0 14px"><strong>SW-1</strong><div class="muted" style="font-size:10px">Layer 2 Switch · switch-l2-basic-v1</div></div>
        ${state("Operational")}<div class="section-label" style="margin:14px 0 7px">Interfaces</div>
        <div class="mono subtle" style="font-size:10px;line-height:2">Gi0/1&nbsp; ● Connected<br>Gi0/2&nbsp; ● Connected<br>Gi0/3&nbsp; ○ Available<br>Gi0/4&nbsp; ○ Available</div>
      </div></aside>
      <section class="panel bottom-dock"><div class="dock-tabs"><button class="dock-tab active" data-action="dock-events">Events</button><button class="dock-tab" data-action="dock-cli">CLI</button><button class="dock-tab" data-action="dock-packet">Packet Inspector</button><button class="dock-tab" data-action="dock-console">Console</button></div>
        <div class="dock-content"><span class="muted">08:41:12.004</span>&nbsp; <span style="color:#67bdff">ARP request</span>&nbsp; PC-A · Ethernet0 → SW-1 · Gi0/1 &nbsp; <span style="color:#35c77b">FORWARDED</span><br><span class="muted">08:41:12.006</span>&nbsp; MAC learned &nbsp; SW-1 · Gi0/1 &nbsp; 02:BF:0E:14:D9:4B</div>
      </section>
    </div>`;
  }

  const content = {
    menu: () => `<div class="page">
      <div class="menu-hero"><div><div class="eyebrow">NETWORK ENGINEERING STUDIO</div><h1>Design. Configure. Understand.</h1>
        <p>Build a topology, configure devices, then follow modeled traffic through every forwarding decision. A desktop engineering concept for repeatable network learning.</p>
        <div class="menu-actions">${btn("New Project", "new-project", true)}${btn("Open Project", "open-project")}</div>
      </div><div class="menu-project"><div class="section-label">RECENT PROJECTS</div>
        <div class="project-row"><span><strong>First Ping Network</strong><small>C:\\NetLab\\first-ping.netlab</small></span><span class="tag">LOCAL</span></div>
        <div class="project-row"><span><strong>Leaf-Spine Lab</strong><small>Yesterday · 16:42</small></span><span class="tag">DRAFT</span></div>
        <div class="project-row"><span><strong>Campus VLAN Study</strong><small>Nov 24 · 09:18</small></span><span class="tag">LOCAL</span></div>
      </div></div>
      <div class="callout" style="margin-top:14px">Design preview only. Recent projects and actions are illustrative; no files are opened and no network simulation runs.</div>
      <div class="screen-grid three" style="margin-top:14px"><div class="panel panel-body"><div class="section-label">TOPOLOGY</div><h3 style="margin-top:8px">Port-aware workspace</h3><p>Lay out devices and connect exact interfaces.</p></div><div class="panel panel-body"><div class="section-label">SIMULATION</div><h3 style="margin-top:8px">Inspectable events</h3><p>Follow frames, packets, and forwarding decisions.</p></div><div class="panel panel-body"><div class="section-label">DATA CENTER</div><h3 style="margin-top:8px">Logical meets physical</h3><p>One device model across topology and racks.</p></div></div>
    </div>`,
    project: () => `<div class="page">${heading("PROJECTS", "New or open project", "Local project files are versioned and portable.", btn("Create project", "new-project", true))}
      <div class="screen-grid two"><section class="panel"><div class="panel-header"><h3>Create a project</h3><span class="hint">LOCAL FILE</span></div><div class="panel-body">
        ${field("Project name", "First Ping Network", "project-name")}${field("Save location", "C:\\NetLab\\first-ping.netlab", "project-path")}
        <div class="field"><label>Starting point</label><select class="input"><option>Blank topology</option><option>First Ping scenario</option></select></div>${btn("Create project (mock)", "new-project", true)}
      </div></section><section class="panel"><div class="panel-header"><h3>Recent projects</h3><span class="hint">3 ITEMS</span></div><div class="panel-body"><div class="project-row"><span><strong>First Ping Network</strong><small>C:\\NetLab\\first-ping.netlab</small></span>${btn("Open", "open-project", false, "small-btn")}</div><div class="project-row"><span><strong>Leaf-Spine Lab</strong><small>C:\\Labs\\leaf-spine.netlab</small></span>${btn("Open", "open-project", false, "small-btn")}</div><div class="callout" style="margin-top:12px">Illustrative paths only. The preview does not read or write project files.</div></div></section></div></div>`,
    workspace: () => workspace(),
    palette: () => `<div class="page">${heading("TOPOLOGY / INVENTORY", "Device selection palette", "A searchable, categorized catalog with original device silhouettes.")}<div class="screen-grid two">
      <section class="panel"><div class="panel-header"><h3>Inventory</h3><span class="hint">SEARCH + FILTER</span></div><div class="panel-body"><input class="input" placeholder="Search device name or capability"><div class="section-label" style="margin:15px 0 5px">END DEVICES</div>
        <div class="palette-item"><span class="mini-device">PC</span><span><strong>PC</strong><small>1 × Ethernet · Client endpoint</small></span></div><div class="palette-item"><span class="mini-device">LAP</span><span><strong>Laptop</strong><small>Wireless / Ethernet · Planned</small></span></div>
        <div class="section-label" style="margin:15px 0 5px">NETWORK</div><div class="palette-item"><span class="mini-device">L2</span><span><strong>Layer 2 Switch</strong><small>12 × 1 GbE · Initial scenario</small></span></div><div class="palette-item"><span class="mini-device">RTR</span><span><strong>Router</strong><small>Planned device family</small></span></div>
        <div class="section-label" style="margin:15px 0 5px">DATA CENTER</div><div class="palette-item"><span class="mini-device">SRV</span><span><strong>Rack Server</strong><small>Planned device family</small></span></div>
      </div></section><section class="panel"><div class="panel-header"><h3>Selected catalog item</h3><span class="hint">ARTWORK CONCEPT</span></div><div class="panel-body">${switchArt("L2 SWITCH")}<h2>Layer 2 Switch</h2><p>Distinct equipment silhouette; capabilities are defined by the device model, not its illustration.</p><div class="callout blue" style="margin-top:14px">Drag/drop and click-to-place are planned workspace interactions. This preview does not create devices.</div></div></section></div></div>`,
    device: () => `<div class="page">${heading("DEVICE WINDOW / PC-A", "Device configuration", "GUI fields and CLI commands project the same canonical device configuration.")}${deviceWindow("PC-A", "pc-basic-v1", "Config", `<div class="screen-grid two"><div>${pcArt("PC-A")}<div class="section-label">HARDWARE SUMMARY</div><p>Ethernet0 · 1 GbE · Connected to SW-1 / Gi0/1</p><div class="field"><label>Interface MAC address</label><div class="mono">02:BF:0E:14:D9:4B</div></div></div><div><div class="section-label">IP CONFIGURATION</div>${field("IPv4 address", "192.168.10.10", "ip-a")}${field("Prefix length", "24", "prefix-a")}<div class="field"><label>Default gateway</label><input class="input" placeholder="Not configured"></div>${btn("Apply configuration (mock)", "apply-config", true)}</div></div><div class="callout" style="margin-top:14px">The form is design-only. Changes are not stored or synchronized in this preview.</div>`)}</div>`,
    physical: () => `<div class="page">${heading("DEVICE WINDOW / PHYSICAL", "Physical hardware view", "Chassis, exact ports, and connected peers are presented within the shared device window.")}${deviceWindow("SW-1", "switch-l2-basic-v1", "Physical", `<div class="screen-grid two"><section class="panel"><div class="panel-header"><h3>Front panel · 12 × 1 GbE</h3><span class="hint">SCHEMATIC ART</span></div><div class="panel-body">${switchArt("SW-1")}<div class="callout blue">Schematic equipment artwork; port identity and link state come from the project model.</div></div></section><section class="panel"><div class="panel-header"><h3>Physical port map</h3><span class="hint">2 / 12 CONNECTED</span></div><div class="panel-body"><table class="table"><thead><tr><th>PORT</th><th>MEDIA</th><th>LINK</th><th>PEER / CABLE</th></tr></thead><tbody><tr class="selected"><td class="mono">Gi0/1</td><td>1 GbE</td><td>${state("Up")}</td><td>PC-A / Ethernet0</td></tr><tr><td class="mono">Gi0/2</td><td>1 GbE</td><td>${state("Up")}</td><td>PC-B / Ethernet0</td></tr><tr><td class="mono">Gi0/3</td><td>1 GbE</td><td>${state("Available", "amber")}</td><td>—</td></tr><tr><td class="mono">Gi0/4</td><td>1 GbE</td><td>${state("Available", "amber")}</td><td>—</td></tr></tbody></table></div></section></div>`, true)}</div>`,
    desktop: () => `<div class="page">${heading("DEVICE WINDOW / DESKTOP", "PC desktop interface", "PC utilities are grouped in the shared device window; only modeled capabilities are represented.")}${deviceWindow("PC-A", "pc-basic-v1", "Desktop", `<div class="screen-grid two"><section class="panel"><div class="panel-header"><h3>Applications</h3><span class="hint">PC-A</span></div><div class="panel-body"><div class="palette-item"><span class="mini-device">IP</span><span><strong>IP Configuration</strong><small>IPv4 address and interface state</small></span>${btn("Open", "open-config", false, "small-btn")}</div><div class="palette-item"><span class="mini-device">CLI</span><span><strong>Terminal</strong><small>Scoped device command line</small></span>${btn("Open", "go-cli", false, "small-btn")}</div><div class="palette-item"><span class="mini-device">PING</span><span><strong>Network Utilities</strong><small>Ping is part of the first scenario</small></span>${btn("Open", "go-realtime", false, "small-btn")}</div></div></section><section class="panel"><div class="panel-header"><h3>Interface status</h3><span class="hint">ETHERNET0</span></div><div class="panel-body">${pcArt("PC-A")}<div class="metric-strip"><div class="metric"><span>LINK</span><strong>UP</strong></div><div class="metric"><span>IPv4</span><strong>192.168.10.10/24</strong></div><div class="metric"><span>MAC</span><strong>02:BF:0E:14:D9:4B</strong></div></div></div></section></div>`)}</div>`,
    router: () => `<div class="page">${heading("DEVICE WINDOW / CONFIG", "Switch configuration", "Interface controls and the physical port map refer to the same switch interfaces.")}${deviceWindow("SW-1", "switch-l2-basic-v1", "Config", `<div class="device-subtabs" aria-label="Switch configuration sections"><button class="device-subtab active" type="button">Interfaces</button><button class="device-subtab" type="button" disabled>VLAN · planned</button><button class="device-subtab" type="button" disabled>MAC table · planned</button></div><div class="callout">VLAN and MAC-table behavior is not implemented. Future sections remain visibly unavailable, not active mock controls.</div>${switchArt("SW-1")}<table class="table"><thead><tr><th>INTERFACE</th><th>ADMIN</th><th>LINK</th><th>MODE</th><th>MAC ADDRESS</th></tr></thead><tbody><tr class="selected"><td class="mono">Gi0/1</td><td>Enabled</td><td>${state("Up")}</td><td>Access</td><td class="mono">02:5C:94:81:BF:DE</td></tr><tr><td class="mono">Gi0/2</td><td>Enabled</td><td>${state("Up")}</td><td>Access</td><td class="mono">02:5C:8D:E2:AA:7B</td></tr><tr><td class="mono">Gi0/3</td><td>Enabled</td><td>${state("Down", "amber")}</td><td>Access</td><td class="mono">02:5C:8A:0F:DB:30</td></tr></tbody></table>`, true)}</div>`,
    cli: () => `<div class="page">${heading("DEVICE WINDOW / CLI", "Command line terminal", "A device-scoped command surface with visible prompt, history, and explicit error behavior.")}${deviceWindow("PC-A", "pc-basic-v1", "CLI", `<div class="screen-grid two"><section class="panel"><div class="panel-header"><h3>Terminal session</h3><span class="hint">DESIGN EXAMPLE</span></div><div class="panel-body"><div id="terminal-output" class="terminal"><div><span class="dim">NETLAB PC-A command environment · preview only</span></div><div><span class="prompt">PC-A&gt;</span> ip address 192.168.10.10 255.255.255.0</div><div>Address configured: 192.168.10.10/24</div><div><span class="prompt">PC-A&gt;</span> ping 192.168.10.20</div><div class="warning">Illustrative output — no packets were sent.</div><div><span class="prompt">PC-A&gt;</span> <span class="muted">_</span></div></div><form id="mock-cli-form" class="field"><label for="mock-command">Enter a preview command</label><input id="mock-command" class="input" placeholder="e.g. show ip interface"></form></div></section><section class="panel"><div class="panel-header"><h3>Command contract</h3><span class="hint">PLANNED</span></div><div class="panel-body"><div class="section-label">ONE CONFIGURATION PATH</div><p>CLI text parses to a typed command, then shares validation/application with GUI forms.</p><div class="callout blue" style="margin-top:12px">Example: <span class="mono">ip address 192.168.10.10 255.255.255.0</span> → SetInterfaceIPv4(...)</div><p>Unsupported commands return syntax guidance; failed commands do not change state.</p></div></section></div>`)}</div>`,
    realtime: () => `<div class="page">${heading("SIMULATION / REALTIME", "Realtime simulation", "Wall-clock playback controls advance deterministic simulated time.")}<div class="toolbar" style="margin-bottom:12px"><button class="btn primary" data-action="mock-run">${icon("play")} Run</button><button class="btn" data-action="mock-pause">${icon("pause")} Pause</button><button class="btn" data-action="mock-step">${icon("step")} Step</button><span class="separator"></span><span class="tag" id="mock-sim-state">PAUSED</span><span class="mono subtle" style="margin-left:auto">T+ 00:00:00.000</span><label class="muted">Rate <select class="input" style="display:inline-block;width:90px"><option>1×</option><option>2×</option><option>5×</option></select></label></div>
      <div class="screen-grid two"><div class="panel"><div class="panel-header"><h3>Topology</h3><span class="hint">SAMPLE STATE</span></div><div style="height:280px" class="canvas-surface"><svg class="topology-svg" viewBox="0 0 680 300" preserveAspectRatio="none"><path class="link" d="M150 140h160m90 0h160"/><g transform="translate(95 112)"><rect class="node" width="110" height="56" rx="5"/><text x="55" y="24" text-anchor="middle">PC-A</text><text class="port-label" x="55" y="41" text-anchor="middle">192.168.10.10</text></g><g transform="translate(285 112)"><rect class="node selected" width="110" height="56" rx="5"/><text x="55" y="24" text-anchor="middle">SW-1</text><text class="port-label" x="55" y="41" text-anchor="middle">L2 SWITCH</text></g><g transform="translate(475 112)"><rect class="node" width="110" height="56" rx="5"/><text x="55" y="24" text-anchor="middle">PC-B</text><text class="port-label" x="55" y="41" text-anchor="middle">192.168.10.20</text></g></svg></div></div><div class="panel"><div class="panel-header"><h3>Session</h3><span class="hint">MOCK VALUES</span></div><div class="panel-body"><div class="metric-strip"><div class="metric"><span>EVENTS</span><strong id="mock-event-count">18</strong></div><div class="metric"><span>SIM TIME</span><strong>12.400 ms</strong></div></div><div class="field"><label>Traffic generator</label><select class="input"><option>ICMP ping · PC-A → PC-B</option></select></div>${btn("Send ping (visual only)", "mock-ping", false)}<div class="callout" style="margin-top:14px">Controls change preview labels only. The design has no simulation engine and does not transmit packets.</div></div></div></div></div>`,
    events: () => `<div class="page">${heading("SIMULATION / TRACE", "Event list", "Chronological events link devices, interfaces, packets, and forwarding outcomes.")}<section class="panel"><div class="panel-header"><h3>Session events</h3><span class="hint">SAMPLE TRACE · 18 EVENTS</span></div><div class="panel-body"><div class="toolbar" style="margin-bottom:10px"><input class="input" style="max-width:230px" placeholder="Filter event or device"><select class="input" style="width:130px"><option>All outcomes</option><option>Forwarded</option><option>Dropped</option></select><button class="btn small-btn">Clear filters</button><span class="muted" style="margin-left:auto">T+ 0.000 — 12.400 ms</span></div><table class="table"><thead><tr><th>TIME</th><th>EVENT</th><th>DEVICE / INTERFACE</th><th>PACKET</th><th>OUTCOME</th></tr></thead><tbody><tr class="selected" data-action="open-packet"><td class="mono">0.120 ms</td><td>ARP request</td><td>PC-A · Ethernet0</td><td class="mono">PKT-001</td><td>${state("Flooded")}</td></tr><tr data-action="open-packet"><td class="mono">0.124 ms</td><td>MAC learned</td><td>SW-1 · Gi0/1</td><td class="mono">PKT-001</td><td>${state("Learned")}</td></tr><tr data-action="open-packet"><td class="mono">0.128 ms</td><td>Frame forwarded</td><td>SW-1 · Gi0/2</td><td class="mono">PKT-001</td><td>${state("Forwarded")}</td></tr><tr data-action="open-packet"><td class="mono">0.210 ms</td><td>ARP reply</td><td>PC-B · Ethernet0</td><td class="mono">PKT-002</td><td>${state("Received")}</td></tr><tr data-action="open-packet"><td class="mono">0.412 ms</td><td>ICMP echo request</td><td>PC-A · Ethernet0</td><td class="mono">PKT-003</td><td>${state("Forwarded")}</td></tr><tr data-action="open-packet"><td class="mono">0.560 ms</td><td>ICMP echo reply</td><td>PC-B · Ethernet0</td><td class="mono">PKT-004</td><td>${state("Received")}</td></tr></tbody></table><div class="callout" style="margin-top:10px">These rows are illustrative design data. Selecting a row opens the static packet inspector mockup.</div></div></section></div>`,
    packet: () => `<div class="page">
      ${heading("INSPECTION / PKT-003", "Packet inspector", "Typed trace fields and forwarding rationale; no fields are invented by the view.")}
      <div class="screen-grid two">
        <section class="panel"><div class="panel-header"><h3>Trace context</h3><span class="hint">ICMP ECHO REQUEST</span></div><div class="panel-body">
          <div class="metric-strip"><div class="metric"><span>TRACE ID</span><strong>PKT-003</strong></div><div class="metric"><span>EVENT</span><strong>EVT-015</strong></div><div class="metric"><span>SIM TIME</span><strong>0.412 ms</strong></div></div>
          <div class="layer-stack" style="margin-top:13px">
            <div class="layer-row"><div class="layer-name">Ethernet II</div><div class="layer-fields"><div><span>src MAC</span> 02:BF:0E:14:D9:4B</div><div><span>dst MAC</span> 02:28:DC:79:E8:C8</div><div><span>src interface</span> PC-A / Ethernet0</div><div><span>dst interface</span> PC-B / Ethernet0</div><div><span>type</span> 0x0800 IPv4</div><div><span>switch egress</span> SW-1 / Gi0/2</div></div></div>
            <div class="layer-row"><div class="layer-name">IPv4</div><div class="layer-fields"><div><span>src</span> 192.168.10.10</div><div><span>dst</span> 192.168.10.20</div><div><span>protocol</span> ICMP (1)</div><div><span>ttl</span> 64</div></div></div>
            <div class="layer-row"><div class="layer-name">ICMP</div><div class="layer-fields"><div><span>type</span> Echo request (8)</div><div><span>code</span> 0</div><div><span>identifier</span> 0x0001</div><div><span>sequence</span> 1</div></div></div>
          </div>
        </div></section>
        <section class="panel"><div class="panel-header"><h3>Forwarding decision</h3><span class="hint">SW-1</span></div><div class="panel-body">
          <div class="section-label">REASON</div><p>Destination MAC is present in the switch's learned table on Gi0/2. The frame is forwarded out that port, excluding ingress Gi0/1.</p>
          <div class="field"><label>Related events</label><div class="tag">EVT-014 · ingress</div> <div class="tag">EVT-015 · forward</div></div>${btn("Highlight on topology", "go-workspace")}
        </div></section>
      </div>
      <div class="callout" style="margin-top:12px">Sample field values only. A real inspector must be backed by typed simulation trace data.</div>
    </div>`,
    "dc-management": () => `<div class="page">
      ${heading("DATA CENTER / INVENTORY", "Data Center Management", "Equipment, placement, ports, and physical paths are organized around shared project identities.", `${btn("Rack elevation", "go-rack")}${btn("3D environment", "go-datacenter")}`)}
      <div class="callout blue" style="margin-bottom:12px">Inventory concept only · Sample assets are illustrative and are not project or live infrastructure data.</div>
      <div class="metric-strip dc-metrics"><div class="metric"><span>SITE</span><strong>North Campus</strong></div><div class="metric"><span>ROOMS</span><strong>2</strong></div><div class="metric"><span>RACKS</span><strong>8</strong></div><div class="metric"><span>INSTALLED</span><strong>42 devices</strong></div></div>
      <div class="dc-management-grid">
        <section class="panel"><div class="panel-header"><h3>Site hierarchy</h3><span class="hint">SITE NORTH</span></div><div class="panel-body"><div class="section-label">ROOM 01 · ROW A</div><button class="inventory-row selected" type="button" data-action="select-rack"><span class="mini-device">R1</span><span><strong>Rack R-01</strong><small>42U · 9U occupied</small></span><span class="state-text">●</span></button><button class="inventory-row" type="button" data-action="select-rack"><span class="mini-device">R2</span><span><strong>Rack R-02</strong><small>42U · 28U occupied</small></span><span class="state-text">●</span></button><button class="inventory-row" type="button" data-action="select-rack"><span class="mini-device">R3</span><span><strong>Rack R-03</strong><small>42U · unassigned</small></span><span class="state-text">○</span></button><div class="section-label" style="margin-top:16px">ROOM 02 · ROW B</div><button class="inventory-row" type="button" data-action="select-rack"><span class="mini-device">R4</span><span><strong>Rack R-04</strong><small>48U · 31U occupied</small></span><span class="state-text">●</span></button></div></section>
        <section class="panel"><div class="panel-header"><h3>Equipment inventory</h3><span class="hint">FILTER · SEARCH · SORT</span></div><div class="panel-body"><div class="toolbar inventory-toolbar"><input class="input" placeholder="Search device, model, or port"><select class="input" aria-label="Filter equipment"><option>All equipment</option><option>Network</option><option>Compute</option><option>Passive</option></select></div><table class="table"><thead><tr><th>DEVICE</th><th>ROLE / MODEL</th><th>RACK / U</th><th>STATE</th></tr></thead><tbody><tr class="selected" data-action="select-equipment"><td class="mono">TOR-01</td><td>ToR switch · L2</td><td>R-01 · U39</td><td>${state("Operational")}</td></tr><tr data-action="select-equipment"><td class="mono">SRV-01</td><td>Compute · 2U</td><td>R-01 · U35</td><td>${state("Standby", "amber")}</td></tr><tr data-action="select-equipment"><td class="mono">SRV-02</td><td>Compute · 2U</td><td>R-01 · U32</td><td>${state("Operational")}</td></tr><tr data-action="select-equipment"><td class="mono">PP-01</td><td>Patch panel · 24-port</td><td>R-01 · U40</td><td>${state("Passive")}</td></tr><tr data-action="select-equipment"><td class="mono">PDU-A</td><td>Power · 0U vertical</td><td>R-01 · Left rail</td><td>${state("Operational")}</td></tr></tbody></table><div class="inventory-actions">${btn("Locate in topology", "go-workspace")}${btn("Open selected rack", "go-rack")}</div></div></section>
        <section class="panel"><div class="panel-header"><h3>Selected equipment</h3><span class="hint">TOR-01</span></div><div class="panel-body">${switchArt("TOR-01")}<div class="section-label">PHYSICAL PLACEMENT</div><p>Rack R-01 · U39 · 1U · Front</p><div class="section-label" style="margin-top:14px">PORTS & CABLE PATHS</div><div class="cable-path-row"><span class="mono">Gi0/3</span><span>→ PP-01 · Rear 01</span><small>Cat6A · Segment 1</small></div><div class="cable-path-row"><span class="mono">PP-01 · Front 01</span><span>→ SRV-01 · NIC1</span><small>Cat6A · Segment 2</small></div><div class="callout" style="margin-top:12px">Physical path continuity is a planned model capability; preview rows are illustrative.</div><div class="inventory-actions">${btn("Inspect rack", "go-rack")}${btn("Open 3D view", "go-datacenter")}</div></div></section>
      </div>
    </div>`,
    rack: () => `<div class="page">
      ${heading("DATA CENTER / RACK R-01", "Rack elevation", "A signature physical view of the same device, port, and cable identities used by the logical topology.", `${btn("Manage inventory", "go-dc-management")}${btn("Open 3D environment", "go-datacenter")}`)}
      <div class="screen-grid rack-layout">
        <section class="panel"><div class="panel-header"><h3>Rack R-01 · 42U</h3><span class="hint"><button class="btn small-btn active" type="button" data-action="rack-view" data-view="front">Front</button> <button class="btn small-btn" type="button" data-action="rack-view" data-view="rear">Rear</button> <span id="rack-side-label">FRONT VIEW</span></span></div>
          <div class="panel-body"><div class="rack"><div class="rack-units">${Array.from({ length: 42 }, (_, i) => `<span>${42 - i}U</span>`).join("")}</div><div class="rack-slot-area">
            ${Array.from({ length: 42 }, (_, i) => `<div class="rack-slot" style="grid-row:${i + 1}"></div>`).join("")}
            <button type="button" class="rack-device patch-panel" style="grid-row:3 / span 1" data-action="select-rack-device" data-device="PP-01"><span>PP-01 · 24 PORT</span><span>1U</span></button>
            <button type="button" class="rack-device tor selected" style="grid-row:4 / span 1" data-action="select-rack-device" data-device="TOR-01"><span>TOR-01 · 12 × 1GbE</span><span>1U</span></button>
            <button type="button" class="rack-device server" style="grid-row:8 / span 2" data-action="select-rack-device" data-device="SRV-01"><span>SRV-01 · COMPUTE</span><span>2U</span></button>
            <button type="button" class="rack-device server" style="grid-row:11 / span 2" data-action="select-rack-device" data-device="SRV-02"><span>SRV-02 · COMPUTE</span><span>2U</span></button>
            <button type="button" class="rack-device storage" style="grid-row:15 / span 3" data-action="select-rack-device" data-device="STOR-01"><span>STOR-01 · STORAGE</span><span>3U</span></button>
            <div class="rack-pdu rack-pdu-left" aria-label="PDU-A, zero U, left rail">PDU-A · 0U</div>
            <div class="rack-pdu rack-pdu-right" aria-label="PDU-B, zero U, right rail">PDU-B · 0U</div>
          </div></div>
          <div class="rack-summary"><span><strong>9U</strong> installed</span><span><strong>33U</strong> available</span><span><strong>2 / 12</strong> ToR ports connected</span></div>
          <div class="rack-legend"><span><i class="legend-mark network"></i> Network</span><span><i class="legend-mark compute"></i> Compute</span><span><i class="legend-mark passive"></i> Passive / storage</span></div>
        </div></section>
        <section class="panel"><div class="panel-header"><h3>Selected equipment</h3><span class="hint" id="rack-device-heading">TOR-01 · ToR SWITCH</span></div><div class="panel-body">${switchArt("TOR-01")}<div class="section-label">PLACEMENT</div><p id="rack-placement">Rack R-01 · U39 · 1U · Front</p><div class="section-label" style="margin-top:14px">PHYSICAL CABLE PATHS</div><div class="cable-path-row"><span class="mono">Gi0/3</span><span>→ PP-01 · Rear 01</span><small>Cat6A · Segment 1</small></div><div class="cable-path-row"><span class="mono">PP-01 · Front 01</span><span>→ SRV-01 · NIC1</span><small>Cat6A · Segment 2</small></div><div class="section-label" style="margin-top:14px">LOGICAL LINKS</div><p>Active network links resolve from modeled port identities; patch-panel segments remain separately inspectable.</p><div class="inventory-actions">${btn("Locate in topology", "go-workspace")}${btn("Manage inventory", "go-dc-management")}</div><div class="callout" style="margin-top:12px">Illustrative design data only. Placement and cable controls do not modify a project in this preview.</div></div></section>
      </div>
    </div>`,
    datacenter: () => `<div class="page">
      ${heading("DATA CENTER / SITE NORTH", "3D data center", "A spatial view generated from the same canonical devices, racks, placement, and physical cable paths.", `${btn("Data Center Management", "go-dc-management")}${btn("Rack elevation", "go-rack")}`)}
      <div class="screen-grid scene-layout">
        <section class="room-scene" aria-label="Illustrative three-dimensional data center room">
          <div class="scene-ceiling"><div class="scene-lights"><i></i><i></i><i></i><i></i></div></div>
          <div class="scene-room-label"><span class="section-label">NORTH CAMPUS / ROOM 01</span><strong>ROW A · HOT AISLE</strong></div>
          <div class="scene-aisle-label">HOT AISLE</div><div class="room-floor"></div>
          <div class="room-row">
            <button type="button" class="room-rack" data-action="select-scene-rack" data-rack="R-01" aria-label="Select rack R-01"><span class="room-rack-label">R-01</span><span class="room-rack-door"><i class="rack-bay switch-bay"></i><i class="rack-bay server-bay"></i><i class="rack-bay server-bay"></i></span><span class="room-rack-state">9U / 42U</span></button>
            <button type="button" class="room-rack selected" data-action="select-scene-rack" data-rack="R-02" aria-label="Select rack R-02"><span class="room-rack-label">R-02</span><span class="room-rack-door"><i class="rack-bay switch-bay"></i><i class="rack-bay server-bay"></i><i class="rack-bay server-bay"></i><i class="rack-bay server-bay"></i></span><span class="room-rack-state">28U / 42U</span></button>
            <button type="button" class="room-rack" data-action="select-scene-rack" data-rack="R-03" aria-label="Select rack R-03"><span class="room-rack-label">R-03</span><span class="room-rack-door"><i class="rack-bay switch-bay"></i><i class="rack-bay server-bay"></i></span><span class="room-rack-state">16U / 42U</span></button>
            <button type="button" class="room-rack" data-action="select-scene-rack" data-rack="R-04" aria-label="Select rack R-04"><span class="room-rack-label">R-04</span><span class="room-rack-door"><i class="rack-bay switch-bay"></i><i class="rack-bay server-bay"></i><i class="rack-bay server-bay"></i></span><span class="room-rack-state">21U / 42U</span></button>
            <button type="button" class="room-rack" data-action="select-scene-rack" data-rack="R-05" aria-label="Select rack R-05"><span class="room-rack-label">R-05</span><span class="room-rack-door"><i class="rack-bay storage-bay"></i><i class="rack-bay server-bay"></i></span><span class="room-rack-state">14U / 42U</span></button>
          </div>
          <div class="scene-cable-path" aria-hidden="true"><i></i><i></i><i></i><span>FIBER TRUNK · ROW A</span></div>
          <div class="toolbar scene-toolbar"><button class="btn small-btn active" type="button" data-action="scene-tool" data-tool="orbit">Orbit</button><button class="btn small-btn" type="button" data-action="scene-tool" data-tool="pan">Pan</button><button class="btn small-btn" type="button" data-action="scene-tool" data-tool="zoom">Zoom</button><button class="btn small-btn" type="button" data-action="reset-scene">Reset view</button></div>
          <span class="tag scene-selection-label" id="scene-selection-label">ROW A · RACK R-02 SELECTED</span>
        </section>
        <section class="panel scene-inspector"><div class="panel-header"><h3>Room hierarchy</h3><span class="hint">SITE NORTH</span></div><div class="panel-body">
          <div class="section-label">ROOM 01 · ROW A</div>
          <button type="button" class="inventory-row" data-action="select-scene-rack" data-rack="R-01"><span class="mini-device">R1</span><span><strong>Rack R-01</strong><small>ToR · compute · patching</small></span></button>
          <button type="button" class="inventory-row selected" data-action="select-scene-rack" data-rack="R-02"><span class="mini-device">R2</span><span><strong>Rack R-02</strong><small>Leaf pair · 28U occupied</small></span></button>
          <button type="button" class="inventory-row" data-action="select-scene-rack" data-rack="R-03"><span class="mini-device">R3</span><span><strong>Rack R-03</strong><small>Compute · 16U occupied</small></span></button>
          <div class="scene-selected-detail"><div class="section-label">SELECTED RACK</div><strong id="scene-rack-name">R-02 · Leaf pair</strong><p>28U occupied · 14U available<br>2 ToR uplinks · 4 physical paths</p>${btn("Open rack elevation", "go-rack")}${btn("Manage inventory", "go-dc-management")}</div>
          <div class="callout" style="margin-top:12px">Scene objects are selection/navigation previews only. Production geometry must map to canonical project IDs.</div>
        </div></section>
      </div>
    </div>`,
    monitor: () => `<div class="page">${heading("OPERATIONS / MONITOR", "Network monitoring", "Monitoring views use actual modeled state and clearly label their source.")}<div class="callout" style="margin-bottom:12px">Sample session data · Not live telemetry · No network is running in this design preview.</div><div class="metric-strip"><div class="metric"><span>DEVICES IN PROJECT</span><strong>3</strong></div><div class="metric"><span>LINKS UP</span><strong>2 / 2</strong></div><div class="metric"><span>SIM EVENTS</span><strong>18</strong></div><div class="metric"><span>LAST SESSION</span><strong>12.4 ms</strong></div></div><div class="screen-grid two" style="margin-top:12px"><section class="panel"><div class="panel-header"><h3>Device state</h3><span class="hint">SESSION SNAPSHOT</span></div><div class="panel-body"><table class="table"><thead><tr><th>DEVICE</th><th>TYPE</th><th>STATE</th><th>EVENTS</th></tr></thead><tbody><tr><td>PC-A</td><td>Endpoint</td><td>${state("Operational")}</td><td>6</td></tr><tr><td>SW-1</td><td>L2 switch</td><td>${state("Operational")}</td><td>8</td></tr><tr><td>PC-B</td><td>Endpoint</td><td>${state("Operational")}</td><td>4</td></tr></tbody></table></div></section><section class="panel"><div class="panel-header"><h3>Event rate</h3><span class="hint">ILLUSTRATIVE</span></div><div class="panel-body"><div style="height:130px;display:flex;align-items:end;gap:8px;border-bottom:1px solid #344255;padding:10px 12px"><i style="height:24%;width:8%;background:#28628b"></i><i style="height:48%;width:8%;background:#327eaa"></i><i style="height:34%;width:8%;background:#3d9eff"></i><i style="height:80%;width:8%;background:#22c3d6"></i><i style="height:51%;width:8%;background:#3d9eff"></i><i style="height:92%;width:8%;background:#22c3d6"></i><i style="height:38%;width:8%;background:#327eaa"></i><i style="height:62%;width:8%;background:#3d9eff"></i></div><p>Simulated events / interval</p></div></section></div></div>`,
    settings: () => `<div class="page">${heading("APPLICATION / PREFERENCES", "Settings", "Desktop preferences are explicit and should not affect network semantics.")}<div class="screen-grid two"><section class="panel"><div class="panel-header"><h3>Appearance</h3><span class="hint">PREVIEW TOKENS</span></div><div class="panel-body"><div class="field"><label>Theme</label><select class="input"><option>Industrial dark</option><option>Light (planned)</option></select></div><div class="field"><label>UI density</label><select class="input"><option>Comfortable</option><option>Compact</option></select></div><div class="field"><label>Reduced motion</label><select class="input"><option>Follow system</option><option>On</option><option>Off</option></select></div></div></section><section class="panel"><div class="panel-header"><h3>Simulation</h3><span class="hint">DISPLAY ONLY</span></div><div class="panel-body"><div class="field"><label>Realtime playback rate</label><select class="input"><option>1× display rate</option><option>2× display rate</option><option>5× display rate</option></select></div><div class="field"><label>Default event panel</label><select class="input"><option>Events</option><option>CLI</option></select></div><div class="callout">Playback rate controls UI pacing, not the deterministic clock or protocol behavior.</div></div></section></div></div>`
  };

  content["switch-cli"] = () => `<div class="page">
    ${heading("DEVICE WINDOW / CLI", "Switch command line", "A device-scoped switch terminal with the same window and tab behavior as the PC CLI.")}
    ${deviceWindow("SW-1", "switch-l2-basic-v1", "CLI", `<div class="screen-grid two">
      <section class="panel"><div class="panel-header"><h3>Terminal session</h3><span class="hint">DESIGN EXAMPLE</span></div><div class="panel-body">
        <div id="terminal-output" class="terminal"><div><span class="dim">NETLAB SW-1 command environment · preview only</span></div><div><span class="prompt">SW-1&gt;</span> show interfaces status</div><div>Gi0/1   connected   1 GbE</div><div>Gi0/2   connected   1 GbE</div><div><span class="prompt">SW-1&gt;</span> show mac address-table</div><div class="dim">02:BF:0E:14:D9:4B   Gi0/1 · PC-A</div><div class="dim">02:28:DC:79:E8:C8   Gi0/2 · PC-B</div><div class="warning">Illustrative output — no switch command was executed.</div><div><span class="prompt">SW-1&gt;</span> <span class="muted">_</span></div></div>
        <form id="mock-cli-form" class="field" data-device="SW-1"><label for="mock-command">Enter a preview command</label><input id="mock-command" class="input" placeholder="e.g. show interfaces status"></form>
      </div></section>
      <section class="panel"><div class="panel-header"><h3>Command contract</h3><span class="hint">PLANNED</span></div><div class="panel-body"><div class="section-label">DEVICE-SCOPED GRAMMAR</div><p>Switch commands resolve to typed operations over canonical interface and learned-table state.</p><div class="callout blue" style="margin-top:12px"><span class="mono">show interfaces status</span><br>Read-only output; not implemented in the preview.</div><p>Command availability is model-specific. Unsupported syntax must produce guidance, not a successful-looking result.</p></div></section>
    </div>`, true)}
  </div>`;

  const nav = document.getElementById("screen-nav");
  const stage = document.getElementById("screen-stage");
  const title = document.getElementById("screen-title");
  const footer = document.getElementById("footer-view");
  const toast = document.getElementById("toast");
  let activeScreen = "menu";
  let toastTimer;

  function renderNav() {
    let group = "";
    nav.innerHTML = screens.map((screen, index) => {
      const groupHeading = screen.group !== group ? `<div class="nav-group">${screen.group}</div>` : "";
      group = screen.group;
      return `${groupHeading}<button class="nav-link${screen.id === activeScreen ? " active" : ""}" data-screen="${screen.id}" aria-current="${screen.id === activeScreen ? "page" : "false"}"><span class="nav-index">${String(index + 1).padStart(2, "0")}</span><span class="nav-label">${screen.label}</span></button>`;
    }).join("");
  }

  function go(id) {
    const screen = screens.find((item) => item.id === id);
    if (!screen || !content[id]) return;
    activeScreen = id;
    renderNav();
    title.textContent = screen.label;
    footer.textContent = screen.label.toUpperCase();
    stage.innerHTML = content[id]();
    stage.scrollTop = 0;
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  nav.addEventListener("click", (event) => {
    const button = event.target.closest("[data-screen]");
    if (button) go(button.dataset.screen);
  });

  document.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const action = target.dataset.action;
    if (action === "about") {
      showToast("NETLAB DC design preview — all displayed network values are illustrative.");
    } else if (action === "device-tab") {
      go(target.dataset.target);
    } else if (action === "go-rack") {
      go("rack");
    } else if (action === "go-datacenter") {
      go("datacenter");
    } else if (action === "go-dc-management") {
      go("dc-management");
    } else if (action === "go-cli") {
      go("cli");
    } else if (action === "go-workspace") {
      go("workspace");
    } else if (action === "go-realtime") {
      go("realtime");
    } else if (action === "open-packet") {
      go("packet");
    } else if (action === "open-config") {
      go("device");
    } else if (action === "rack-view") {
      const rack = document.querySelector(".rack");
      if (rack) {
        const rear = target.dataset.view === "rear";
        rack.classList.toggle("rear-view", rear);
        document.getElementById("rack-side-label").textContent = rear ? "REAR VIEW" : "FRONT VIEW";
        document.querySelectorAll("[data-action='rack-view']").forEach((button) => button.classList.toggle("active", button.dataset.view === target.dataset.view));
      }
    } else if (action === "select-rack-device") {
      const details = {
        "TOR-01": ["TOR SWITCH", "Rack R-01 · U39 · 1U · Front"],
        "PP-01": ["24-PORT PATCH PANEL", "Rack R-01 · U40 · 1U · Front"],
        "SRV-01": ["COMPUTE SERVER", "Rack R-01 · U35 · 2U · Front"],
        "SRV-02": ["COMPUTE SERVER", "Rack R-01 · U32 · 2U · Front"],
        "STOR-01": ["STORAGE ARRAY", "Rack R-01 · U28 · 3U · Front"]
      };
      const [role, placement] = details[target.dataset.device];
      document.querySelectorAll(".rack-device").forEach((device) => device.classList.toggle("selected", device === target));
      document.getElementById("rack-device-heading").textContent = `${target.dataset.device} · ${role}`;
      document.getElementById("rack-placement").textContent = placement;
    } else if (action === "select-scene-rack") {
      const rackId = target.dataset.rack;
      document.querySelectorAll("[data-action='select-scene-rack']").forEach((item) => item.classList.toggle("selected", item.dataset.rack === rackId));
      document.getElementById("scene-selection-label").textContent = `ROW A · RACK ${rackId} SELECTED`;
      document.getElementById("scene-rack-name").textContent = `${rackId} · ${rackId === "R-02" ? "Leaf pair" : rackId === "R-01" ? "ToR · compute · patching" : "Compute row"}`;
    } else if (action === "select-rack" || action === "select-equipment") {
      const selector = action === "select-rack" ? "[data-action='select-rack']" : "[data-action='select-equipment']";
      document.querySelectorAll(selector).forEach((item) => item.classList.toggle("selected", item === target));
      if (action === "select-equipment") {
        document.querySelector(".dc-management-grid .panel:last-child .panel-header h3").textContent = `Selected equipment · ${target.cells[0].textContent}`;
      }
    } else if (action === "scene-tool") {
      document.querySelectorAll("[data-action='scene-tool']").forEach((button) => button.classList.toggle("active", button === target));
      showToast(`${target.dataset.tool} camera control selected in the design preview.`);
    } else if (action === "reset-scene") {
      const orbit = document.querySelector("[data-action='scene-tool'][data-tool='orbit']");
      if (orbit) orbit.click();
      showToast("Scene view reset is illustrative; no 3D camera is running.");
    } else if (action === "mock-run") {
      document.getElementById("mock-sim-state").textContent = "RUNNING · MOCK";
      showToast("Preview label changed only; no simulation is running.");
    } else if (action === "mock-pause") {
      document.getElementById("mock-sim-state").textContent = "PAUSED · MOCK";
      showToast("Preview label changed only; no simulation state exists.");
    } else if (action === "mock-step" || action === "mock-ping") {
      const count = document.getElementById("mock-event-count");
      if (count) count.textContent = String(Number(count.textContent) + 1);
      showToast("Mock interaction only — no packets or events were generated.");
    } else if (action.startsWith("dock-")) {
      document.querySelectorAll(".dock-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.action === action));
      showToast("Dock tab interaction is illustrative.");
    } else if (action.startsWith("tool-") || action === "mode" || action === "undo" || action === "redo") {
      showToast("Workspace control shown for design review; no topology is modified.");
    } else {
      showToast("Design preview only — this action has no project or network effect.");
    }
  });

  document.addEventListener("submit", (event) => {
    if (event.target.id !== "mock-cli-form") return;
    event.preventDefault();
    const input = document.getElementById("mock-command");
    const output = document.getElementById("terminal-output");
    if (input.value.trim()) {
      const line = document.createElement("div");
      line.textContent = `${event.target.dataset.device || "PC-A"}> ${input.value.trim()}  — preview only; command not executed.`;
      output.appendChild(line);
      input.value = "";
      showToast("Command was not parsed or executed.");
    }
  });

  go("menu");
})();

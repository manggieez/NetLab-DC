import { useState } from "react";
import type { CableHealth } from "../../domain/network/cableStatus";
import type { NetworkConnection } from "../../domain/project/types";

const commonObjectives = [
  { id: "cable", label: "Inspect the cable and its connectors." },
  { id: "source-interface", label: "Inspect the source interface." },
  { id: "destination-interface", label: "Inspect the destination interface." },
  { id: "devices", label: "Verify that both devices are operational." },
  { id: "configuration", label: "Review relevant interface and network settings." },
];

const hints: Record<CableHealth, [string, string, string]> = {
  down: [
    "Start with the physical path and the two connected endpoints.",
    "Compare the operational state of the endpoints and their interfaces.",
    "At each end, inspect device operation first, then the state of its connected interface.",
  ],
  warning: [
    "Review the connection path and the settings each endpoint expects.",
    "Compare relevant configuration on both ends of the connection.",
    "Trace the intended destination through any applicable gateway or upstream device.",
  ],
  healthy: [
    "Review the connection path and identify the intended destination.",
    "Confirm that both endpoints are configured for that destination.",
    "Trace and test the path one segment at a time.",
  ],
};

export function TopologyTroubleshootingGuide({
  connectionId,
  health,
  media,
}: {
  connectionId: NetworkConnection["id"];
  health: CableHealth;
  media: NetworkConnection["media"];
}) {
  const [completedObjectives, setCompletedObjectives] = useState<string[]>([]);
  const [hintLevel, setHintLevel] = useState(1);
  const objectives = [
    ...commonObjectives,
    {
      id: "connectivity",
      label: media === "ethernet"
        ? "Test connectivity to the intended destination."
        : "Test the intended connection.",
    },
  ];

  function toggleObjective(objectiveId: string, checked: boolean) {
    setCompletedObjectives((current) => checked
      ? [...current, objectiveId]
      : current.filter((id) => id !== objectiveId));
  }

  return (
    <section className="topology-troubleshooting-guide" aria-label="Guided troubleshooting">
      <div className="topology-troubleshooting-objectives">
        <h3>Suggested checks</h3>
        <ul>
          {objectives.map((objective) => (
            <li key={`${connectionId}-${objective.id}`}>
              <label>
                <input
                  type="checkbox"
                  checked={completedObjectives.includes(objective.id)}
                  onChange={(event) => toggleObjective(objective.id, event.currentTarget.checked)}
                />
                <span>{objective.label}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
      <div className="topology-troubleshooting-hint" aria-live="polite">
        <strong>Level {hintLevel} hint</strong>
        <p>{hints[health][hintLevel - 1]}</p>
        <button
          className="button button-quiet"
          type="button"
          disabled={hintLevel === 3}
          onClick={() => setHintLevel((current) => Math.min(current + 1, 3))}
        >
          Get another hint
        </button>
      </div>
    </section>
  );
}

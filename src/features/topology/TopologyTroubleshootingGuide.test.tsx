// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TopologyTroubleshootingGuide } from "./TopologyTroubleshootingGuide";

describe("guided connection troubleshooting", () => {
  it("offers progressive hints without auto-completing investigation objectives", () => {
    render(
      <TopologyTroubleshootingGuide
        connectionId="connection-1"
        health="down"
        media="ethernet"
      />,
    );

    const cableObjective = screen.getByRole("checkbox", {
      name: "Inspect the cable and its connectors.",
    }) as HTMLInputElement;
    expect(cableObjective.checked).toBe(false);
    expect(screen.getByText("Level 1 hint")).toBeTruthy();
    const hintText = document.querySelector(".topology-troubleshooting-hint p");
    const firstHint = hintText?.textContent;
    expect(firstHint).toContain("physical path");

    const hintButton = screen.getByRole("button", { name: "Get another hint" });
    fireEvent.click(hintButton);
    expect(screen.getByText("Level 2 hint")).toBeTruthy();
    expect(hintText?.textContent).not.toBe(firstHint);
    fireEvent.click(hintButton);
    expect(screen.getByText("Level 3 hint")).toBeTruthy();
    expect(hintText?.textContent).toContain("At each end");
    expect((hintButton as HTMLButtonElement).disabled).toBe(true);

    const guide = screen.getByRole("region", { name: "Guided troubleshooting" });
    expect(guide.textContent).not.toMatch(/powered off|administratively disabled|physical link is down/i);
  });
});

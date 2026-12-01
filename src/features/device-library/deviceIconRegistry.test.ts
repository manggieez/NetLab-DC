import { describe, expect, it } from "vitest";
import { deviceModelCatalog } from "../../domain/network/deviceCatalog";
import { deviceIconRegistry, getDeviceIcon } from "./deviceIconRegistry";

describe("device palette icon registry", () => {
  it("maps every catalog model to a distinct device icon", () => {
    const modelIds = deviceModelCatalog.map((model) => model.modelId);
    const icons = modelIds.map(getDeviceIcon);

    expect(Object.keys(deviceIconRegistry).sort()).toEqual([...modelIds].sort());
    expect(new Set(icons).size).toBe(modelIds.length);
  });

  it("uses separate icons for Layer 2 and Layer 3 switches", () => {
    expect(getDeviceIcon("switch-l2-basic-v1"))
      .not.toBe(getDeviceIcon("switch-l3-basic-v1"));
  });

  it("reports missing mappings rather than rendering a generic fallback", () => {
    expect(() => getDeviceIcon("unregistered-device"))
      .toThrow('No device palette icon is registered for "unregistered-device".');
  });
});

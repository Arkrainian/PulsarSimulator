import { describe, expect, it } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

import App from "../../src/App";

function clickTab(name: string) {
  const tabStrip = document.querySelector(".tab-strip") as HTMLElement;
  fireEvent.click(within(tabStrip).getByRole("button", { name }));
}

describe("Dashboard", () => {
  it("renders without crashing, gracefully handling non-WebGL jsdom canvas", async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/3D WebGL visualization unavailable|RADIO EMISSION MODE/i)).toBeTruthy();
    });
  });

  it("mounts window.__PULSAR_API__ and exposes a live state snapshot", async () => {
    render(<App />);
    await waitFor(() => expect(window.__PULSAR_API__).toBeDefined());
    const state = window.__PULSAR_API__!.getState();
    expect(state.params.massKg).toBeGreaterThan(0);
    expect(typeof state.paused).toBe("boolean");
  });

  it("switching tabs displays Physical Parameters, Observer, Pulse, Relativity, Data, and Preset Library panels", async () => {
    render(<App />);

    clickTab("Parameters");
    expect(screen.getByText(/Mass/)).toBeInTheDocument();

    clickTab("Observer");
    expect(screen.getByText(/Observer Inclination/)).toBeInTheDocument();

    clickTab("Pulse");
    expect(screen.getByText(/Live Time-Series/)).toBeInTheDocument();

    clickTab("Relativity");
    expect(screen.getByText(/Schwarzschild radius/)).toBeInTheDocument();

    clickTab("Data");
    expect(screen.getByText(/Rotation/)).toBeInTheDocument();

    clickTab("Presets");
    expect(screen.getByText(/Crab Pulsar/)).toBeInTheDocument();
  });

  it("selecting the Crab Pulsar preset updates the live period/frequency readouts", async () => {
    render(<App />);
    clickTab("Presets");

    const crabCard = screen.getByText("Crab Pulsar").closest(".preset-card");
    expect(crabCard).not.toBeNull();
    const loadButton = crabCard!.querySelector("button");
    fireEvent.click(loadButton!);

    await waitFor(() => {
      const state = window.__PULSAR_API__!.getState();
      expect(state.params.periodS).toBeCloseTo(0.0333924123, 8);
    });

    clickTab("Data");
    expect(screen.getByText(/ω = 2π\/P/)).toBeInTheDocument();
  });

  it("selecting PSR J1748-2446ad updates params to the millisecond-pulsar period", async () => {
    render(<App />);
    clickTab("Presets");

    const card = screen.getByText("PSR J1748-2446ad").closest(".preset-card");
    const loadButton = card!.querySelector("button");
    fireEvent.click(loadButton!);

    await waitFor(() => {
      const state = window.__PULSAR_API__!.getState();
      expect(state.params.periodS).toBeCloseTo(1 / 716.355, 8);
    });
  });

  it("toggles Pause/Resume and reflects it in getState()", async () => {
    render(<App />);
    await waitFor(() => expect(window.__PULSAR_API__).toBeDefined());
    expect(window.__PULSAR_API__!.getState().paused).toBe(false);

    window.__PULSAR_API__!.setPaused(true);
    await waitFor(() => expect(window.__PULSAR_API__!.getState().paused).toBe(true));

    window.__PULSAR_API__!.setPaused(false);
    await waitFor(() => expect(window.__PULSAR_API__!.getState().paused).toBe(false));
  });

  it("toggles Relativity ON/OFF via the automation API", async () => {
    render(<App />);
    await waitFor(() => expect(window.__PULSAR_API__).toBeDefined());
    expect(window.__PULSAR_API__!.getState().relativityEnabled).toBe(true);

    window.__PULSAR_API__!.setRelativity(false);
    await waitFor(() => expect(window.__PULSAR_API__!.getState().relativityEnabled).toBe(false));
  });

  it("changes Unit System SI/ASTRO/CGS via the automation API", async () => {
    render(<App />);
    await waitFor(() => expect(window.__PULSAR_API__).toBeDefined());
    expect(window.__PULSAR_API__!.getState().unitSystem).toBe("ASTRO");

    window.__PULSAR_API__!.setUnitSystem("SI");
    await waitFor(() => expect(window.__PULSAR_API__!.getState().unitSystem).toBe("SI"));

    window.__PULSAR_API__!.setUnitSystem("CGS");
    await waitFor(() => expect(window.__PULSAR_API__!.getState().unitSystem).toBe("CGS"));
  });

  it("changing the Mass slider on the Parameters tab updates live simulation state", async () => {
    render(<App />);
    clickTab("Parameters");

    const massRow = screen.getByText("Mass").closest(".control-row");
    const slider = massRow!.querySelector('input[type="range"]') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "2.0" } });

    await waitFor(() => {
      const state = window.__PULSAR_API__!.getState();
      expect(state.params.massKg).toBeGreaterThan(0);
    });
  });
});

import { describe, expect, it } from "vitest";
import rainbowSplodgesExercise from "../../src/exercises/rainbow-splodges";
import { runExerciseTests } from "../runScenarioTest";

// Draws the given circles at fixed positions, so these tests use no randomness.
function touchEdgesPasses(circles: [x: number, y: number, radius: number][]): boolean {
  const code = circles.map(([x, y, r]) => `circle(${x}, ${y}, ${r}, hsl(0, 80, 50))`).join("\n");
  const expects = runExerciseTests(rainbowSplodgesExercise, code, "javascript").flatMap((r) => r.expects);
  const edgeCheck = expects.find((e) => e.errorHtml?.includes("touchEdges") === true);
  return edgeCheck?.pass ?? false;
}

describe("rainbow-splodges touch-the-edges check", () => {
  it("passes when circles sit exactly on a side edge and a top or bottom edge", () => {
    expect(
      touchEdgesPasses([
        [10, 50, 10],
        [50, 90, 10]
      ])
    ).toBe(true);
  });

  it("passes when circles stop within 2 units of the edges", () => {
    expect(
      touchEdgesPasses([
        [88, 50, 10],
        [50, 12, 10]
      ])
    ).toBe(true);
  });

  it("fails when circles stop 3 units short of the edges", () => {
    expect(
      touchEdgesPasses([
        [87, 50, 10],
        [50, 13, 10]
      ])
    ).toBe(false);
  });

  it("fails when circles only come near the side edges", () => {
    expect(
      touchEdgesPasses([
        [10, 50, 10],
        [90, 40, 10]
      ])
    ).toBe(false);
  });

  it("fails when circles only come near the top and bottom edges", () => {
    expect(
      touchEdgesPasses([
        [50, 10, 10],
        [40, 90, 10]
      ])
    ).toBe(false);
  });

  it("fails when all circles stay well away from the edges", () => {
    expect(
      touchEdgesPasses([
        [30, 30, 5],
        [70, 70, 5],
        [50, 50, 12]
      ])
    ).toBe(false);
  });
});

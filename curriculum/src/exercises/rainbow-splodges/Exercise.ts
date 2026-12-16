import { DrawExercise, hexToHsl } from "../../exercise-categories/draw";
import { Circle } from "../../exercise-categories/draw/shapes";
import metadata from "./metadata.json";

// A circle counts as touching an edge if it comes within this distance of it
// (out of a 100 wide canvas). With random positions, requiring an exact touch
// failed correct solutions about 1.9% of the time.
export const EDGE_TOUCH_TOLERANCE = 2;

export class RainbowSplodgesExercise extends DrawExercise {
  protected get slug() {
    return metadata.slug;
  }

  public get availableFunctions() {
    const { circle, hsl } = this.getAllAvailableFunctions();
    return [circle, hsl];
  }

  private get circles(): Circle[] {
    return this.shapes.filter((s): s is Circle => s instanceof Circle);
  }

  public checkAllRadiiInRange(min: number, max: number): boolean {
    return this.circles.length > 0 && this.circles.every((c) => c.radius >= min && c.radius < max);
  }

  public checkAllCirclesInsideBox(): boolean {
    return (
      this.circles.length > 0 &&
      this.circles.every(
        (c) => c.cx - c.radius >= 0 && c.cx + c.radius <= 100 && c.cy - c.radius >= 0 && c.cy + c.radius <= 100
      )
    );
  }

  public checkCirclesTouchEdges(): boolean {
    const near = (low: number, high: number) => low <= EDGE_TOUCH_TOLERANCE || high >= 100 - EDGE_TOUCH_TOLERANCE;

    return (
      this.circles.some((c) => near(c.cx - c.radius, c.cx + c.radius)) &&
      this.circles.some((c) => near(c.cy - c.radius, c.cy + c.radius))
    );
  }

  public checkSaturationAndLightnessInRange(min: number, max: number): boolean {
    if (this.circles.length === 0) return false;
    return this.circles.every((c) => {
      const { s, l } = hexToHsl(c.fillColor);
      return s >= min - 1 && s <= max + 1 && l >= min - 1 && l <= max + 1;
    });
  }
}

export default RainbowSplodgesExercise;

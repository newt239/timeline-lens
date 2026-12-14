import { Bounds, Canvas } from "leaflet";

import type { Point } from "leaflet";

type Drawn = { bounds: Bounds; origin: Point; zoom: number };

const baseUpdate = (Canvas.prototype as unknown as { _update: (this: Canvas) => void })._update;

class LazyCanvas extends Canvas {
  private drawn: Drawn | undefined;

  _update() {
    const map = this._map;
    const zoom = map.getZoom();
    const origin = map.getPixelOrigin();
    const view = new Bounds(
      map.containerPointToLayerPoint([0, 0]),
      map.containerPointToLayerPoint(map.getSize()),
    );
    if (
      this.drawn?.zoom === zoom &&
      this.drawn.origin.equals(origin) &&
      this.drawn.bounds.contains(view)
    ) {
      return;
    }
    baseUpdate.call(this);
    const { _bounds: bounds, _zoom: drawnZoom } = this as unknown as {
      _bounds?: Bounds;
      _zoom?: number;
    };
    this.drawn = bounds && drawnZoom === zoom ? { bounds, origin, zoom } : undefined;
  }
}

export const lazyCanvas = (pane: string) => new LazyCanvas({ padding: 1, pane });

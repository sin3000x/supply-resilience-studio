import type { Mode } from '../types'
import type { CompareRole, Leg, Route, RouteMode } from './types'

export const GRAPH_MAX_ZOOM = 200;
export const ROUTE_MAX_ZOOM = 200;
export const DETOUR_OFFSET_PX = 4;

export const GRAPH_ZOOM_INPUT = {
  wheelSensitivity: 0.0035,
  pinchWheelSensitivity: 0.008,
  maxWheelStep: 0.42,
  pinchExponent: 1.25,
  buttonFactor: 1.8,
  doubleClickFactor: 2,
};

export function getLegStrokeStyle(route: Pick<Route<RouteMode>, 'mode'> & { compareRole?: CompareRole }, leg: Pick<Leg, 'mode' | 'detourEstimated'>, tokens: { baseline: string; modes: Record<Mode, string> }) {
  if (route?.compareRole === 'baseline-affected') {
    return { color: tokens.baseline, dash: [8, 5] };
  }
  const mode = leg.mode;
  const color = tokens.modes[mode] || tokens.modes.sea;
  if (leg?.detourEstimated) return { color, dash: [1.5, 4.5] };
  const dash = mode === 'air' ? [6, 4] : mode === 'rail' ? [3, 3.5] : [];
  return { color, dash };
}

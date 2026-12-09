import type { Leg, Route } from './types'

export function airspaceStates(
  avoidIds: string[] | undefined,
  route?: Pick<Route, 'waypoints'> & { legs: Pick<Leg, 'mode' | 'passages'>[] },
  isAirspace = (id: string): boolean | undefined => /^AS_/.test(id) ||
    route?.waypoints?.some((wp) => wp.id === id && wp.type === 'airspace'),
) {
  const states = new Map<string, "avoided" | "crossed">();
  for (const id of avoidIds ?? []) {
    if (isAirspace(id)) states.set(id, 'avoided');
  }
  for (const leg of route?.legs ?? []) {
    if (leg.mode !== 'air') continue;
    for (const id of leg.passages ?? []) {
      if (isAirspace(id) && !states.has(id)) states.set(id, 'crossed');
    }
  }
  for (const { id } of route?.waypoints ?? []) {
    if (isAirspace(id) && !states.has(id)) states.set(id, 'crossed');
  }
  return states;
}

import type { Circuit, Point, Shape, State } from '../data/model';
export function contains(shape: Shape | null, point: Point): boolean;
export function drawMap(
  canvas: HTMLCanvasElement, features: Circuit[], status: (code: string) => State,
  selected: string | null, marker: Point | null, zoom: boolean,
): ((x: number, y: number) => Circuit | undefined) | null;
export function drawSolar(canvas: HTMLCanvasElement, days: Array<Array<number | null>>): void;

/**
 * @file shapes.ts
 * @description Drift line drawings of the basic shapes a slide editor inserts, so a shape menu shows each shape beside its name: rectangle, rounded rectangle, ellipse, triangle, right triangle, diamond, parallelogram, trapezoid, pentagon, hexagon, octagon, five-point star, the four block arrows and the chevron. Each is one frosted outline that lifts on hover, like the set's other closed shapes.
 * Used by: line.ts.
 */
import { C24, part, rr, type LineDef, type LineKit } from './kit.ts';

/** One frosted shape that lifts on hover. */
const shape = (d: string) => (h: LineKit) => part('lift', h.g(d));

export const SHAPES = {
  shaperect: { name: 'Rectangle', draw: shape('M4 6.5h16v11H4Z') },
  shaperoundrect: { name: 'Rounded rectangle', draw: shape(rr(4, 6.5, 16, 11, 3.6)) },
  shapeellipse: { name: 'Ellipse', draw: (h) => part('lift', h.g('M12 6.2c4.4 0 8 2.6 8 5.8s-3.6 5.8-8 5.8-8-2.6-8-5.8 3.6-5.8 8-5.8Z')) },
  shapetriangle: { name: 'Triangle', draw: shape('M12 4.2 20.6 19.5H3.4Z') },
  shaperighttriangle: { name: 'Right triangle', draw: shape('M4.5 4.5v15h15Z') },
  shapediamond: { name: 'Diamond', draw: shape('M12 3.2 20.8 12 12 20.8 3.2 12Z') },
  shapeparallelogram: { name: 'Parallelogram', draw: shape('M8.2 6.5h12.6l-5 11H3.2Z') },
  shapetrapezoid: { name: 'Trapezoid', draw: shape('M8 6.5h8l4.8 11H3.2Z') },
  shapepentagon: { name: 'Pentagon', draw: shape('M12 3.5l8.6 6.2-3.3 10.2H6.7L3.4 9.7Z') },
  shapehexagon: { name: 'Hexagon', draw: shape('M7.4 4.5h9.2l4.6 7.5-4.6 7.5H7.4L2.8 12Z') },
  shapeoctagon: { name: 'Octagon', draw: shape('M8.7 3.5h6.6l5.2 5.2v6.6l-5.2 5.2H8.7l-5.2-5.2V8.7Z') },
  shapestar: { name: 'Five-point star', draw: shape('M12 3.2l2.6 5.6 6.1.7-4.5 4.2 1.2 6.1L12 16.8l-5.4 3 1.2-6.1-4.5-4.2 6.1-.7Z') },
  shapearrowright: { name: 'Right arrow', draw: (h) => part('go', h.g('M3.2 9.2h10V5l7.6 7-7.6 7v-4.2h-10Z')) },
  shapearrowleft: { name: 'Left arrow', draw: (h) => part('go-l', h.g('M20.8 9.2h-10V5L3.2 12l7.6 7v-4.2h10Z')) },
  shapearrowup: { name: 'Up arrow', draw: (h) => part('go-u', h.g('M9.2 20.8v-10H5L12 3.2l7 7.6h-4.2v10Z')) },
  shapearrowdown: { name: 'Down arrow', draw: (h) => part('go-d', h.g('M9.2 3.2v10H5l7 7.6 7-7.6h-4.2v-10Z')) },
  shapechevron: { name: 'Chevron', draw: (h) => part('go', h.g('M3.5 5.5h11.2l5.8 6.5-5.8 6.5H3.5L9.3 12Z')) },
  shapecircle: { name: 'Circle', draw: (h) => part('lift', h.g(C24(12, 12, 8))) },
} satisfies Record<string, LineDef>;

/**
 * @file document.ts
 * @description Drift line drawings of document editing (the office editors' tool rows): link, comment, text colour, print, superscript and subscript, page and section breaks, header, footer, page number, watermark, text direction, justify, the three vertical alignments, cell overflow and clip, paste and paste as text, inserting and deleting rows and columns, merging and splitting cells, corner radius, border width, no fill, the six picture wrappings, alt text, position, page setup, suggesting, rotate left, row height, line spacing, more and fewer decimals, the ten cell borders and clearing them, page count and no-wrap. Same recipe as the rest of the set: pages and cells are frosted shapes that occlude, marks are open strokes, and the parts that move reuse the set's gestures (`r1` to `r3`, `go`, `go-l`, `grow`, `lean`, `lift`).
 * Used by: line.ts.
 */
import { dim, dot, ink, part, rr, solid, type LineDef, type LineKit } from './kit.ts';

/** A page: the frosted sheet every page drawing starts from. */
const page = (h: LineKit, cls = '') => h.g(rr(5, 3, 14, 18, 2.6), cls);
/** A cell grid of 2 by 2 drawn faint, the canvas of the border drawings. */
const faintGrid = () => dim('M4 4h16v16H4ZM12 4v16M4 12h16', 1.1, 0.32);
/** A border drawing: the faint grid and the chosen edges in full ink. */
const border = (d: string) => (h: LineKit) => faintGrid() + (d ? part('grow', h.i(d, h.sw + 0.2)) : '');
/** Text lines around a picture, for the wrapping drawings. */
const textRows = (h: LineKit, rows: string) => h.i(rows, h.sw * 0.9, 'r2');
/** The picture of the wrapping drawings: a small frosted frame with hills. */
const picture = (h: LineKit, x: number, y: number, w: number, hh: number) => part('lift', h.g(rr(x, y, w, hh, 1.6)) + `<path d="M${x + 1} ${y + hh - 1} ${x + w * 0.4} ${y + hh * 0.45} ${x + w - 1} ${y + hh - 1}Z" fill="${h.soft}"/>`);
/** The vertical alignment drawings: a frame edge and an arrow pointing at it. */
const valign = (edge: string, arrow: string) => (h: LineKit) => h.i(edge, h.sw + 0.2) + part('go', h.i(arrow));
/** The row and column drawings: a frosted band and a mark beside it. */
const band = (h: LineKit, d: string, mark: string, cls = 'grow') => h.g(d) + part(cls, h.i(mark));

export const DOCUMENT = {
  link: { name: 'Link', draw: (h) => part('lk1', h.i('M10.5 8.5H7a3.5 3.5 0 0 0 0 7h3.5')) + part('lk2', h.i('M13.5 8.5H17a3.5 3.5 0 0 1 0 7h-3.5')) + part('grow', h.i('M8.6 12h6.8', h.sw * 0.95)) },
  comment: { name: 'Comment', draw: (h) => part('lift', h.g('M5.5 4h13A2.5 2.5 0 0 1 21 6.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 3.6V17H5.5A2.5 2.5 0 0 1 3 14.5v-8A2.5 2.5 0 0 1 5.5 4Z')) + h.i('M7.5 9h9', h.sw * 0.9, 'r1') + h.i('M7.5 12.4h5.5', h.sw * 0.9, 'r2') },
  textcolor: { name: 'Text colour', draw: (h) => part('lean', h.i('M6.5 15.5 12 3.5l5.5 12M8.4 11.4h7.2')) + `<path class="r3" d="${rr(4, 18.2, 16, 3, 1.5)}" fill="${h.mid}"/>` },
  print: { name: 'Print', draw: (h) => h.g('M7 9V4.5A1.5 1.5 0 0 1 8.5 3h7A1.5 1.5 0 0 1 17 4.5V9') + h.g(rr(3, 9, 18, 8.5, 2.4)) + part('dn', h.g(rr(7, 13.5, 10, 7.5, 1.4)) + h.i('M9.5 16.5h5M9.5 18.6h3.4', h.sw * 0.8)) + dot(17.6, 12, 0.9) },
  superscript: { name: 'Superscript', draw: (h) => h.i('M4 8.5l7 10M11 8.5l-7 10') + part('lift', h.i('M14.6 5.6a1.8 1.8 0 0 1 3.6 0c0 1.6-3.6 2.3-3.6 4.2h3.8', h.sw * 0.9)) },
  subscript: { name: 'Subscript', draw: (h) => h.i('M4 5.5l7 10M11 5.5l-7 10') + part('dn', h.i('M14.6 15.6a1.8 1.8 0 0 1 3.6 0c0 1.6-3.6 2.3-3.6 4.2h3.8', h.sw * 0.9)) },
  pagebreak: { name: 'Page break', draw: (h) => part('go-l', h.g('M6 2.8h12v5.4a1.6 1.6 0 0 1-1.6 1.6H7.6A1.6 1.6 0 0 1 6 8.2Z')) + part('go', h.g('M7.6 14.2h8.8a1.6 1.6 0 0 1 1.6 1.6v5.4H6v-5.4a1.6 1.6 0 0 1 1.6-1.6Z')) + dim('M3 12h2M7.6 12h2.4M14 12h2.4M19 12h2', h.sw, 0.7) },
  sectionbreak: { name: 'Section break', draw: (h) => part('go-l', h.g('M6 2.8h12v5.4a1.6 1.6 0 0 1-1.6 1.6H7.6A1.6 1.6 0 0 1 6 8.2Z')) + part('go', h.g('M7.6 14.2h8.8a1.6 1.6 0 0 1 1.6 1.6v5.4H6v-5.4a1.6 1.6 0 0 1 1.6-1.6Z')) + h.i('M3 11h18M3 13h18', 1.1) },
  header: { name: 'Header', draw: (h) => page(h) + `<path class="r1" d="M5 5.6A2.6 2.6 0 0 1 7.6 3h8.8A2.6 2.6 0 0 1 19 5.6V8H5Z" fill="${h.mid}"/>` + h.i('M8 12h8M8 15h6', h.sw * 0.85, 'r2') },
  footer: { name: 'Footer', draw: (h) => page(h) + `<path class="r3" d="M5 16h14v2.4A2.6 2.6 0 0 1 16.4 21H7.6A2.6 2.6 0 0 1 5 18.4Z" fill="${h.mid}"/>` + h.i('M8 7h8M8 10h6', h.sw * 0.85, 'r1') },
  pagenumber: { name: 'Page number', draw: (h) => page(h) + part('grow', h.i('M10.4 10.2 12.4 8.8V16M10.4 16h4', h.sw)) },
  pagecount: { name: 'Page count', draw: (h) => page(h) + part('grow', h.i('M8.2 9.4 9.7 8.4v5.2M12.8 9.2a1.5 1.5 0 0 1 3 0c0 1.4-3 1.9-3 3.9h3.2', h.sw * 0.9)) + h.i('M8.5 17h7', h.sw * 0.8, 'r3') },
  watermark: { name: 'Watermark', draw: (h) => page(h) + dim('M8 17 16.5 8.5', 2.6, 0.32) + h.i('M8 6.5h5', h.sw * 0.85, 'r1') },
  ltr: { name: 'Left to right', draw: (h) => h.i('M10 4v9M14 4v9M16.5 4H9a2.6 2.6 0 0 0 0 5.2h1') + part('go', h.i('M4 18.5h15M16 16l3 2.5-3 2.5')) },
  rtl: { name: 'Right to left', draw: (h) => h.i('M10 4v9M14 4v9M16.5 4H9a2.6 2.6 0 0 0 0 5.2h1') + part('go-l', h.i('M5 18.5h15M8 16l-3 2.5L8 21')) },
  justify: { name: 'Justify', draw: (h) => ['M4 5.5h16', 'M4 9.9h16', 'M4 14.3h16', 'M4 18.7h16'].map((d, i) => h.i(d, h.sw, ['r1', 'r2', 'r3', 'r3'][i])).join('') },
  valigntop: { name: 'Align top', draw: valign('M4 4h16', 'M12 20V8.5M8 12.5l4-4 4 4') },
  valignmiddle: { name: 'Align middle', draw: (h) => h.i('M4 12h16', h.sw + 0.2) + part('dn', h.i('M12 3v5.4M9.4 5.8 12 8.4l2.6-2.6')) + part('lift', h.i('M12 21v-5.4M9.4 18.2 12 15.6l2.6 2.6')) },
  valignbottom: { name: 'Align bottom', draw: valign('M4 20h16', 'M12 4v11.5M8 11.5l4 4 4-4') },
  overflow: { name: 'Overflow', draw: (h) => h.i('M4 5v14', h.sw + 0.2) + part('go', h.i('M4 12h15M16 9l3 3-3 3')) },
  clip: { name: 'Clip', draw: (h) => h.i('M4 5v14M20 5v14', h.sw + 0.2) + part('grow', h.i('M8 12h8')) },
  paste: { name: 'Paste', draw: (h) => h.g('M6 5.5h12A1.5 1.5 0 0 1 19.5 7v12.5A1.5 1.5 0 0 1 18 21H6a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 6 5.5Z') + part('dn', solid(rr(8.3, 3, 7.4, 4.2, 1.6))) + h.i('M8.5 12h7M8.5 15.5h5', h.sw * 0.85, 'r2') },
  pasteplain: { name: 'Paste as text', draw: (h) => h.g('M6 5.5h12A1.5 1.5 0 0 1 19.5 7v12.5A1.5 1.5 0 0 1 18 21H6a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 6 5.5Z') + part('dn', solid(rr(8.3, 3, 7.4, 4.2, 1.6))) + part('lean', h.i('M9 11.5h6M12 11.5v6', h.sw * 0.95)) },
  rowbelow: { name: 'Insert row below', draw: (h) => band(h, rr(4, 4.5, 16, 7.5, 2), 'M12 15v6M9 18h6') },
  colleft: { name: 'Insert column left', draw: (h) => band(h, rr(12, 4, 7.5, 16, 2), 'M3 12h6M6 9v6') },
  colright: { name: 'Insert column right', draw: (h) => band(h, rr(4.5, 4, 7.5, 16, 2), 'M15 12h6M18 9v6') },
  rowdelete: { name: 'Delete row', draw: (h) => band(h, rr(4, 4.5, 16, 7, 2), 'M9.2 15.2l5.6 5.6M14.8 15.2l-5.6 5.6', 'twist') },
  coldelete: { name: 'Delete column', draw: (h) => band(h, rr(4.5, 4, 7, 16, 2), 'M15.2 9.2l5.6 5.6M20.8 9.2l-5.6 5.6', 'twist') },
  mergecells: { name: 'Merge cells', draw: (h) => h.g(rr(3.5, 5, 17, 14, 2.4)) + part('go', h.i('M5.5 12h4M7.6 9.8 9.8 12l-2.2 2.2')) + part('go-l', h.i('M18.5 12h-4M16.4 9.8 14.2 12l2.2 2.2')) },
  splitcells: { name: 'Split cells', draw: (h) => h.g(rr(3.5, 5, 17, 14, 2.4)) + h.i('M12 5v14', h.sw * 0.9) + part('go-l', h.i('M9.4 9.8 7.2 12l2.2 2.2')) + part('go', h.i('M14.6 9.8 16.8 12l-2.2 2.2')) },
  nowrap: { name: 'No wrap', draw: (h) => h.i('M20 4.5v15', h.sw + 0.2) + part('go', h.i('M3.5 12h13M13.6 9l3 3-3 3')) + h.i('M3.5 7h7M3.5 17h5', h.sw * 0.85, 'r2') },
  radius: { name: 'Corner radius', draw: (h) => dim('M4 20V12M12 4h8', h.sw, 0.4) + part('grow', h.i('M4 20v-4a12 12 0 0 1 12-12h4', h.sw + 0.2)) },
  borderwidth: { name: 'Border width', draw: (h) => h.i('M4 6h16', 1, 'r1') + h.i('M4 11h16', 2, 'r2') + h.i('M4 17.5h16', 3.2, 'r3') },
  nofill: { name: 'No fill', draw: (h) => h.g(rr(4, 4, 16, 16, 3)) + part('twist', h.i('M5.5 18.5 18.5 5.5')) },
  wrapinline: { name: 'In line with text', draw: (h) => textRows(h, 'M3 5.5h18M3 18.5h18M3 12h3M18 12h3') + picture(h, 8, 8.5, 8, 7) },
  wrapleft: { name: 'Square, picture left', draw: (h) => textRows(h, 'M3 4h18M3 20h18M14 8.5h7M14 12h7M14 15.5h7') + picture(h, 3, 7.5, 8.5, 9) },
  wrapright: { name: 'Square, picture right', draw: (h) => textRows(h, 'M3 4h18M3 20h18M3 8.5h7M3 12h7M3 15.5h7') + picture(h, 12.5, 7.5, 8.5, 9) },
  wraptopbottom: { name: 'Top and bottom', draw: (h) => textRows(h, 'M3 4h18M3 20h18') + picture(h, 6.5, 7.5, 11, 9) },
  wrapbehind: { name: 'Behind text', draw: (h) => picture(h, 6, 4.5, 12, 15) + h.i('M3 8.5h18M3 12h18M3 15.5h18', h.sw * 0.9, 'r2') },
  wrapfront: { name: 'In front of text', draw: (h) => h.i('M3 8.5h3M18 8.5h3M3 12h3M18 12h3M3 15.5h3M18 15.5h3', h.sw * 0.9, 'r2') + picture(h, 6.5, 4.5, 11, 15) },
  alttext: { name: 'Alt text', draw: (h) => h.g(rr(3, 4.5, 18, 15, 2.6)) + part('lean', h.i('M7 15.5 9 9l2 6.5M7.7 13.4h2.6')) + h.i('M14 9v6.5', h.sw, 'r2') + h.i('M17 10.5v5', h.sw * 0.9, 'r3') },
  position: { name: 'Position', draw: (h) => h.g(rr(3, 4.5, 18, 15, 2.6)) + part('grow', h.i('M12 8.5v7M8.5 12h7M10.4 10.1 12 8.5l1.6 1.6M10.4 13.9 12 15.5l1.6-1.6')) },
  pagesetup: { name: 'Page setup', draw: (h) => page(h) + h.i('M5 7.5h14M9 3v18', h.sw * 0.8) + part('grow', h.i('M12 11.5h4.5M12 14.5h3', h.sw * 0.85)) },
  suggest: { name: 'Suggesting', draw: (h) => part('pen', h.g('M14.6 4.4a2 2 0 0 1 2.8 0l1.2 1.2a2 2 0 0 1 0 2.8L9 18l-4.6 1.1L5.5 14.5Z')) + part('grow', h.i('M18 15v6M15 18h6')) },
  rotateleft: { name: 'Rotate left', draw: (h) => part('go-l', h.i('M4.5 11a7.6 7.6 0 1 1 2.2 5.4') + h.i('M4.5 5v6h6')) },
  rowheight: { name: 'Row height', draw: (h) => h.i('M4 4.5h16M4 19.5h16', h.sw * 0.9) + part('grow', h.i('M12 7.5v9M9.4 10 12 7.5l2.6 2.5M9.4 14 12 16.5l2.6-2.5')) },
  linespacing: { name: 'Line spacing', draw: (h) => h.i('M11 6h9', h.sw, 'r1') + h.i('M11 12h9', h.sw, 'r2') + h.i('M11 18h9', h.sw, 'r3') + part('grow', h.i('M5.5 4v16M3 6.5 5.5 4 8 6.5M3 17.5 5.5 20 8 17.5')) },
  decimalmore: { name: 'More decimals', draw: (h) => dot(4.6, 17, 1.3) + h.i('M9.6 13a2.4 3.4 0 1 0 4.8 0 2.4 3.4 0 1 0-4.8 0', h.sw * 0.9) + part('go', h.i('M16 19.5h5M19 17.5l2 2-2 2')) },
  decimalless: { name: 'Fewer decimals', draw: (h) => dot(4.6, 17, 1.3) + h.i('M9.6 13a2.4 3.4 0 1 0 4.8 0 2.4 3.4 0 1 0-4.8 0', h.sw * 0.9) + part('go-l', h.i('M21 19.5h-5M18 17.5l-2 2 2 2')) },
  borderall: { name: 'All borders', draw: border('M4 4h16v16H4ZM12 4v16M4 12h16') },
  borderouter: { name: 'Outer borders', draw: border('M4 4h16v16H4Z') },
  borderinner: { name: 'Inner borders', draw: border('M12 4v16M4 12h16') },
  borderh: { name: 'Horizontal borders', draw: border('M4 12h16') },
  borderv: { name: 'Vertical borders', draw: border('M12 4v16') },
  bordernone: { name: 'No borders', draw: (h) => faintGrid() + ink(h, 'M6 18 18 6', h.sw - 0.2) },
  bordertop: { name: 'Top border', draw: border('M4 4h16') },
  borderbottom: { name: 'Bottom border', draw: border('M4 20h16') },
  borderleft: { name: 'Left border', draw: border('M4 4v16') },
  borderright: { name: 'Right border', draw: border('M20 4v16') },
  borderclear: { name: 'Clear borders', draw: (h) => faintGrid() + part('twist', h.g('M13.2 19.5 20 12.7a1.6 1.6 0 0 0 0-2.3l-3.4-3.4a1.6 1.6 0 0 0-2.3 0l-7.6 7.6a1.6 1.6 0 0 0 0 2.3l2.8 2.6Z') + h.i('M10.6 10.7l5.6 5.6', h.sw * 0.85)) },
} satisfies Record<string, LineDef>;

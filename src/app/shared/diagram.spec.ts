import { DiagramData, toDrawing } from './diagram';

const data: DiagramData = {
  w: 200,
  h: 100,
  boxes: [
    { x: 0, y: 0, w: 200, h: 100, t: 'VNet', top: true },
    { x: 20, y: 40, w: 60, h: 40, t: ['VM\nsmall', 'VM\nchoti'], c: 'ok' },
  ],
  lines: [{ p: [80, 60, 180, 60], both: true, dash: true }],
  labels: [{ x: 130, y: 50, t: ['async', 'baad mein'] }],
};

describe('toDrawing', () => {
  it('takes the texts in the chosen language, one entry per line', () => {
    const d = toDrawing(data, 1);
    expect(d.box).toBe('0 0 200 100');
    expect(d.boxes[1].lines.map((l) => l.text)).toEqual(['VM', 'choti']);
    expect(d.text).toBe('VNet; VM choti; baad mein');
  });

  it('puts the text at the top of a box around others and in the middle of the rest', () => {
    const [around, vm] = toDrawing(data, 0).boxes;
    expect(around.lines[0].y).toBe(19);
    expect(vm.cx).toBe(50);
    expect(vm.lines.map((l) => l.y)).toEqual([56, 73]);
  });

  it('draws an arrowhead at the end, and at the start of a line in both directions', () => {
    const [line] = toDrawing(data, 0).lines;
    expect(line.points).toBe('80 60 180 60');
    expect(line.heads).toEqual(['180,60 170,65 170,55', '80,60 90,55 90,65']);
  });
});

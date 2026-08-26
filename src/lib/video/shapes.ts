export type Tool = "arrow" | "circle" | "line" | "freehand";
export type Shape = { type: Tool; color: string; points: [number, number][] };
export type Size = { width: number; height: number };

export const DRAW_COLORS = ["#f04c4c", "#ffd166", "#4cc9f0", "#ffffff"];

// Punkter längs en shapes geometri, använt för att träffa-testa suddgummit.
// Inte en exakt kontur – bara tillräckligt tätt för att kännas rätt att sudda.
export function shapeSamplePoints(shape: Shape): [number, number][] {
  if (shape.type === "freehand") return shape.points;

  const p0 = shape.points[0];
  const p1 = shape.points[shape.points.length - 1];

  if (shape.type === "circle") {
    const r = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const pts: [number, number][] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      pts.push([p0[0] + r * Math.cos(a), p0[1] + r * Math.sin(a)]);
    }
    return pts;
  }

  const pts: [number, number][] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    pts.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]);
  }
  return pts;
}

export function hitTestErase(point: [number, number], shape: Shape, threshold = 0.03): boolean {
  return shapeSamplePoints(shape).some(([x, y]) => Math.hypot(x - point[0], y - point[1]) < threshold);
}

// Ritar en shape på en 2D canvas-kontext – används av den narrerade
// inspelningen där video + ritningar bakas in i samma videoström.
export function drawShapeOnCanvas(ctx: CanvasRenderingContext2D, shape: Shape, size: Size) {
  const px = (p: [number, number]): [number, number] => [p[0] * size.width, p[1] * size.height];

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = shape.color;
  ctx.fillStyle = shape.color;

  if (shape.type === "freehand") {
    ctx.beginPath();
    shape.points.forEach((p, i) => {
      const [x, y] = px(p);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    return;
  }

  const [x1, y1] = px(shape.points[0]);
  const [x2, y2] = px(shape.points[shape.points.length - 1]);

  if (shape.type === "line") {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    return;
  }

  if (shape.type === "circle") {
    const r = Math.hypot(x2 - x1, y2 - y1);
    ctx.beginPath();
    ctx.arc(x1, y1, r, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }

  // arrow
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  const angle = Math.atan2(y2 - y1, x2 - x1);
  const headLength = 16;
  const headAngle = Math.PI / 7;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLength * Math.cos(angle - headAngle), y2 - headLength * Math.sin(angle - headAngle));
  ctx.lineTo(x2 - headLength * Math.cos(angle + headAngle), y2 - headLength * Math.sin(angle + headAngle));
  ctx.closePath();
  ctx.fill();
}

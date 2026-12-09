// Fit the generated world into the studio map independently of the race camera.
import { contestantById } from '../config/presets.js';
import { courseBounds } from '../core/Game.js';

export function drawCourseOverview(canvas, level) {
  const ctx = canvas.getContext('2d');
  const { x, y, w, h } = courseBounds(level);
  const scale = Math.min((canvas.width - 28) / w, (canvas.height - 28) / h);
  ctx.resetTransform();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.translate((canvas.width - w * scale) / 2, (canvas.height - h * scale) / 2);
  ctx.scale(scale, scale);
  ctx.translate(-x, -y);
  const rect = (r) => ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = '#455951';
  level.route.forEach(rect);
  ctx.fillStyle = '#d4ddcf';
  level.walls.forEach(rect);
  for (const b of level.bumpers) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const bar of level.barriers) {
    ctx.fillStyle = contestantById(bar.color)?.color ?? '#99a6a0';
    rect(bar);
  }
  ctx.fillStyle = '#d2f586';
  rect(level.finish);
  for (const racer of level.spawns) {
    ctx.fillStyle = contestantById(racer.id).color;
    ctx.fillRect(racer.x - 6, racer.y - 6, 12, 12);
  }
}

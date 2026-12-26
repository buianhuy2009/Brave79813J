// Pure immutable scene model, chronological Undo/Redo reducer, legacy migration,
// and zero-taint Canvas 2D PNG exporter for the VEX IQ Level Up Strategy Board.

export const FIELD_WIDTH = 1024;
export const FIELD_HEIGHT = 792;
export const ROBOT_SIZE = 72;
export const MAX_HISTORY = 50;
export const ROUTINES_STORAGE_KEY = 'vexiq_levelup_strategy_routines_v1';

export const ROBOT_COLORS = {
  1: '#D97757', // Terracotta
  2: '#3B6EA5', // Slate blue
};

export const STRATEGY_COLORS = [
  { id: 'terra', hex: '#D97757', label: 'Terracotta', labelVi: 'Đất nung' },
  { id: 'ink', hex: '#191817', label: 'Ink', labelVi: 'Mực đen' },
  { id: 'cobalt', hex: '#2563EB', label: 'Cobalt', labelVi: 'Xanh dương' },
  { id: 'amber', hex: '#D97706', label: 'Amber', labelVi: 'Hổ phách' },
  { id: 'forest', hex: '#15803D', label: 'Forest', labelVi: 'Xanh lá' },
];

export const STROKE_SIZES = [
  { id: 's', label: 'S', width: 4, fontSize: 16 },
  { id: 'm', label: 'M', width: 7, fontSize: 20 },
  { id: 'l', label: 'L', width: 11, fontSize: 26 },
];

let idCounter = 0;

export function generateItemId(prefix = 'item') {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

export function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function clampPoint(x, y) {
  return {
    x: clamp(x, 0, FIELD_WIDTH),
    y: clamp(y, 0, FIELD_HEIGHT),
  };
}

export function normalizeAngle(angle) {
  if (!Number.isFinite(angle)) return 0;
  const mod = angle % 360;
  return mod < 0 ? mod + 360 : mod;
}

export function snapAngle(angle, step = 15) {
  const snapped = Math.round(angle / step) * step;
  const normalized = normalizeAngle(snapped);
  return normalized === 360 ? 0 : normalized;
}

export function getSizePresetById(id) {
  return STROKE_SIZES.find((s) => s.id === id) || STROKE_SIZES[1];
}

export function getSizePresetForItem(item) {
  if (!item) return STROKE_SIZES[1];
  if (item.type === 'text') {
    const fs = item.fontSize || 20;
    return STROKE_SIZES.reduce((best, cur) =>
      Math.abs(cur.fontSize - fs) < Math.abs(best.fontSize - fs) ? cur : best
    );
  }
  const w = item.width || 7;
  return STROKE_SIZES.reduce((best, cur) =>
    Math.abs(cur.width - w) < Math.abs(best.width - w) ? cur : best
  );
}

export function createInitialScene() {
  return { items: [] };
}

export function createHistoryState(scene = createInitialScene()) {
  return {
    past: [],
    present: scene && Array.isArray(scene.items) ? scene : createInitialScene(),
    future: [],
  };
}

export function historyReducer(state, action) {
  switch (action.type) {
    case 'COMMIT': {
      const nextScene = action.scene;
      if (!nextScene || nextScene === state.present) return state;
      const past = [...state.past, state.present].slice(-MAX_HISTORY);
      return { past, present: nextScene, future: [] };
    }
    case 'PREVIEW': {
      if (!action.scene) return state;
      return { ...state, present: action.scene };
    }
    case 'COMMIT_FROM_BASELINE': {
      const baseline = action.baseline ?? state.present;
      const nextScene = action.scene;
      if (!nextScene) return state;
      const past = [...state.past, baseline].slice(-MAX_HISTORY);
      return { past, present: nextScene, future: [] };
    }
    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const past = state.past.slice(0, -1);
      const future = [state.present, ...state.future].slice(0, MAX_HISTORY);
      return { past, present: previous, future };
    }
    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const future = state.future.slice(1);
      const past = [...state.past, state.present].slice(-MAX_HISTORY);
      return { past, present: next, future };
    }
    case 'LOAD':
    case 'RESET': {
      const nextScene = action.scene || createInitialScene();
      return { past: [], present: nextScene, future: [] };
    }
    default:
      return state;
  }
}

export function simplifyPoints(points, minDist = 3) {
  if (!Array.isArray(points) || points.length <= 2) {
    return Array.isArray(points) ? points.map((p) => clampPoint(p.x, p.y)) : [];
  }
  const result = [clampPoint(points[0].x, points[0].y)];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = result[result.length - 1];
    const curr = clampPoint(points[i].x, points[i].y);
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= minDist) {
      result.push(curr);
    }
  }
  const last = clampPoint(points[points.length - 1].x, points[points.length - 1].y);
  const prev = result[result.length - 1];
  if (Math.hypot(last.x - prev.x, last.y - prev.y) > 0 || result.length === 1) {
    result.push(last);
  }
  return result;
}

export function pointsToSvgPath(points) {
  if (!Array.isArray(points) || points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.1).toFixed(1)} ${p.y.toFixed(1)}`;
  }
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  if (points.length === 2) {
    d += ` L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
    return d;
  }
  // Smooth quadratic midpoint curves
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export function addRobotSlot(scene, slot, { x, y, angle, color } = {}) {
  const safeSlot = slot === 2 ? 2 : 1;
  const pos = clampPoint(x ?? FIELD_WIDTH / 2, y ?? FIELD_HEIGHT / 2);
  const existing = scene.items.find((i) => i.type === 'robot' && i.slot === safeSlot);

  if (existing) {
    const updated = {
      ...existing,
      x: pos.x,
      y: pos.y,
      angle: angle !== undefined ? normalizeAngle(angle) : existing.angle,
      color: color !== undefined ? color : existing.color,
    };
    return {
      scene: {
        items: scene.items.map((i) => (i.id === existing.id ? updated : i)),
      },
      addedId: existing.id,
      replaced: true,
    };
  }

  const id = generateItemId(`r${safeSlot}`);
  const robot = {
    id,
    type: 'robot',
    slot: safeSlot,
    label: `R${safeSlot}`,
    x: pos.x,
    y: pos.y,
    angle: normalizeAngle(angle ?? 0),
    color: color || ROBOT_COLORS[safeSlot],
  };
  return {
    scene: { items: [...scene.items, robot] },
    addedId: id,
    replaced: false,
  };
}

export function addRobot(scene, pos = {}) {
  const hasR1 = scene.items.some((i) => i.type === 'robot' && i.slot === 1);
  const hasR2 = scene.items.some((i) => i.type === 'robot' && i.slot === 2);
  if (!hasR1) return addRobotSlot(scene, 1, pos);
  if (!hasR2) return addRobotSlot(scene, 2, pos);
  return addRobotSlot(scene, 1, pos);
}

export function addArrow(scene, { x1, y1, x2, y2, color = '#D97757', width = 7, dashed = false }) {
  const start = clampPoint(x1, y1);
  const end = clampPoint(x2, y2);
  const id = generateItemId('arrow');
  const arrow = {
    id,
    type: 'arrow',
    x1: start.x,
    y1: start.y,
    x2: end.x,
    y2: end.y,
    color,
    width,
    dashed: Boolean(dashed),
  };
  return { scene: { items: [...scene.items, arrow] }, addedId: id };
}

export function addPath(scene, { points, color = '#D97757', width = 7 }) {
  const cleanPoints = simplifyPoints(points, 3);
  if (cleanPoints.length < 2) return { scene, addedId: null };
  const id = generateItemId('path');
  const path = {
    id,
    type: 'path',
    points: cleanPoints,
    color,
    width,
  };
  return { scene: { items: [...scene.items, path] }, addedId: id };
}

export function addWaypoint(scene, { x, y, color = '#D97757' }) {
  const pos = clampPoint(x, y);
  const id = generateItemId('wp');
  const wp = {
    id,
    type: 'waypoint',
    x: pos.x,
    y: pos.y,
    color,
  };
  return { scene: { items: [...scene.items, wp] }, addedId: id };
}

export function addText(scene, { x, y, text, color = '#D97757', fontSize = 20 }) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (!trimmed) return { scene, addedId: null };
  const pos = clampPoint(x, y);
  const id = generateItemId('txt');
  const item = {
    id,
    type: 'text',
    x: pos.x,
    y: pos.y,
    text: trimmed,
    color,
    fontSize,
  };
  return { scene: { items: [...scene.items, item] }, addedId: id };
}

export function updateItem(scene, id, patch) {
  if (!id || !patch) return scene;
  let changed = false;
  const items = scene.items.map((item) => {
    if (item.id !== id) return item;
    changed = true;
    const next = { ...item, ...patch, id: item.id, type: item.type };
    if (next.type === 'robot') {
      const p = clampPoint(next.x, next.y);
      next.x = p.x;
      next.y = p.y;
      next.angle = normalizeAngle(next.angle);
    } else if (next.type === 'waypoint' || next.type === 'text') {
      const p = clampPoint(next.x, next.y);
      next.x = p.x;
      next.y = p.y;
    } else if (next.type === 'arrow') {
      const p1 = clampPoint(next.x1, next.y1);
      const p2 = clampPoint(next.x2, next.y2);
      next.x1 = p1.x;
      next.y1 = p1.y;
      next.x2 = p2.x;
      next.y2 = p2.y;
    }
    return next;
  });
  return changed ? { items } : scene;
}

export function moveItem(scene, id, dx, dy) {
  if (!id || (dx === 0 && dy === 0)) return scene;
  let changed = false;
  const items = scene.items.map((item) => {
    if (item.id !== id) return item;
    changed = true;
    if (item.type === 'robot' || item.type === 'waypoint' || item.type === 'text') {
      const p = clampPoint(item.x + dx, item.y + dy);
      return { ...item, x: p.x, y: p.y };
    }
    if (item.type === 'arrow') {
      // Clamp whole-arrow delta so the arrow never distorts against field walls
      const minX = Math.min(item.x1, item.x2);
      const maxX = Math.max(item.x1, item.x2);
      const minY = Math.min(item.y1, item.y2);
      const maxY = Math.max(item.y1, item.y2);
      const cdx = clamp(dx, -minX, FIELD_WIDTH - maxX);
      const cdy = clamp(dy, -minY, FIELD_HEIGHT - maxY);
      return {
        ...item,
        x1: item.x1 + cdx,
        y1: item.y1 + cdy,
        x2: item.x2 + cdx,
        y2: item.y2 + cdy,
      };
    }
    if (item.type === 'path' && Array.isArray(item.points) && item.points.length > 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of item.points) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const cdx = clamp(dx, -minX, FIELD_WIDTH - maxX);
      const cdy = clamp(dy, -minY, FIELD_HEIGHT - maxY);
      return {
        ...item,
        points: item.points.map((p) => ({ x: p.x + cdx, y: p.y + cdy })),
      };
    }
    return item;
  });
  return changed ? { items } : scene;
}

export function deleteItems(scene, ids) {
  const idSet =
    ids instanceof Set ? ids : Array.isArray(ids) ? new Set(ids) : new Set([ids]);
  if (idSet.size === 0) return scene;
  const items = scene.items.filter((item) => !idSet.has(item.id));
  return items.length === scene.items.length ? scene : { items };
}

export function commitTextEdit(scene, id, text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (!trimmed) return deleteItems(scene, [id]);
  return updateItem(scene, id, { text: trimmed });
}

export function getWaypointNumberMap(scene) {
  const map = new Map();
  let num = 1;
  for (const item of scene?.items || []) {
    if (item.type === 'waypoint') {
      map.set(item.id, num);
      num += 1;
    }
  }
  return map;
}

export function estimateTextMetrics(text, fontSize = 20) {
  const str = String(text || '');
  let emWidth = 0;
  for (const ch of str) {
    if ('WMmw@%QGO'.includes(ch)) emWidth += 0.78;
    else if ('ilI1.,:;!|\'` '.includes(ch)) emWidth += 0.34;
    else if (ch >= 'A' && ch <= 'Z') emWidth += 0.65;
    else if (ch.charCodeAt(0) > 127) emWidth += 0.62;
    else emWidth += 0.56;
  }
  const padX = Math.round(fontSize * 0.65);
  const padY = Math.round(fontSize * 0.32);
  const dotSpace = Math.round(fontSize * 0.65);
  const textWidth = Math.max(fontSize * 1.4, emWidth * fontSize);
  const width = Math.ceil(textWidth + padX * 2 + dotSpace);
  const height = Math.ceil(fontSize * 1.25 + padY * 2);
  return { width, height, padX, padY, dotSpace };
}

export function getRobotRotateHandlePos(robot) {
  const rad = ((robot.angle || 0) - 90) * (Math.PI / 180);
  const dist = ROBOT_SIZE / 2 + 28;
  return {
    x: robot.x + Math.cos(rad) * dist,
    y: robot.y + Math.sin(rad) * dist,
  };
}

export function getArrowGeometry(arrow) {
  const dx = arrow.x2 - arrow.x1;
  const dy = arrow.y2 - arrow.y1;
  const len = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const headLen = Math.min(Math.max(16, (arrow.width || 7) * 3.1), Math.max(14, len * 0.6));
  const headSpread = Math.PI / 6;
  const tipX = arrow.x2;
  const tipY = arrow.y2;
  const leftX = tipX - headLen * Math.cos(angle - headSpread);
  const leftY = tipY - headLen * Math.sin(angle - headSpread);
  const rightX = tipX - headLen * Math.cos(angle + headSpread);
  const rightY = tipY - headLen * Math.sin(angle + headSpread);
  // Shorten shaft slightly so stroke ends neatly inside the arrowhead base
  const shaftPull = len > headLen ? headLen * 0.55 : len * 0.3;
  const shaftEndX = len > 1 ? tipX - shaftPull * Math.cos(angle) : tipX;
  const shaftEndY = len > 1 ? tipY - shaftPull * Math.sin(angle) : tipY;
  return {
    shaftEndX,
    shaftEndY,
    headPoints: `${tipX.toFixed(1)},${tipY.toFixed(1)} ${leftX.toFixed(1)},${leftY.toFixed(1)} ${rightX.toFixed(1)},${rightY.toFixed(1)}`,
    tip: { x: tipX, y: tipY },
    left: { x: leftX, y: leftY },
    right: { x: rightX, y: rightY },
  };
}

export function normalizeRoutine(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      id: generateItemId('routine'),
      name: 'Untitled Routine',
      timestamp: new Date().toISOString(),
      scene: createInitialScene(),
    };
  }

  const id = raw.id || generateItemId('routine');
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Untitled Routine';
  const timestamp = raw.timestamp || new Date().toISOString();

  // Already v2
  if (raw.scene && Array.isArray(raw.scene.items)) {
    return {
      id,
      name,
      timestamp,
      scene: {
        items: raw.scene.items.map((item) => ({
          ...item,
          id: item.id || generateItemId(item.type || 'item'),
        })),
      },
    };
  }

  // Legacy v1 migration: { paths, waypoints, textBoxes, robotStamp }
  const items = [];

  if (Array.isArray(raw.paths)) {
    for (const p of raw.paths) {
      if (!p) continue;
      if (p.type === 'freehand' && Array.isArray(p.points) && p.points.length >= 2) {
        items.push({
          id: p.id || generateItemId('path'),
          type: 'path',
          points: simplifyPoints(p.points, 3),
          color: p.color || '#D97757',
          width: Number(p.size || p.width) || 4,
        });
      } else if (p.type === 'arrow' && p.start && p.end) {
        const s = clampPoint(p.start.x, p.start.y);
        const e = clampPoint(p.end.x, p.end.y);
        items.push({
          id: p.id || generateItemId('arrow'),
          type: 'arrow',
          x1: s.x,
          y1: s.y,
          x2: e.x,
          y2: e.y,
          color: p.color || '#D97757',
          width: Number(p.size || p.width) || 6,
          dashed: Boolean(p.dashed),
        });
      }
    }
  }

  if (Array.isArray(raw.waypoints)) {
    for (const wp of raw.waypoints) {
      if (!wp) continue;
      const pos = clampPoint(wp.x, wp.y);
      items.push({
        id: wp.id || generateItemId('wp'),
        type: 'waypoint',
        x: pos.x,
        y: pos.y,
        color: wp.color || '#D97757',
      });
    }
  }

  if (Array.isArray(raw.textBoxes)) {
    for (const tb of raw.textBoxes) {
      if (!tb || !tb.text || !String(tb.text).trim()) continue;
      const pos = clampPoint(tb.x, tb.y);
      items.push({
        id: tb.id || generateItemId('txt'),
        type: 'text',
        x: pos.x,
        y: pos.y,
        text: String(tb.text).trim(),
        color: tb.color || '#191817',
        fontSize: Math.max(16, Number(tb.size || tb.fontSize) || 18),
      });
    }
  }

  if (raw.robotStamp && typeof raw.robotStamp === 'object') {
    const pos = clampPoint(raw.robotStamp.x, raw.robotStamp.y);
    items.push({
      id: raw.robotStamp.id || generateItemId('r1'),
      type: 'robot',
      slot: 1,
      label: 'R1',
      x: pos.x,
      y: pos.y,
      angle: normalizeAngle(raw.robotStamp.angle || 0),
      color: raw.robotStamp.color || ROBOT_COLORS[1],
    });
  }

  return { id, name, timestamp, scene: { items } };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawFallbackField(ctx) {
  ctx.fillStyle = '#EAE6DC';
  ctx.fillRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);
  ctx.strokeStyle = '#CFC9BC';
  ctx.lineWidth = 2;
  const tileW = FIELD_WIDTH / 8;
  const tileH = FIELD_HEIGHT / 6;
  for (let c = 0; c <= 8; c++) {
    ctx.beginPath();
    ctx.moveTo(c * tileW, 0);
    ctx.lineTo(c * tileW, FIELD_HEIGHT);
    ctx.stroke();
  }
  for (let r = 0; r <= 6; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * tileH);
    ctx.lineTo(FIELD_WIDTH, r * tileH);
    ctx.stroke();
  }
  ctx.strokeStyle = '#6B665E';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, FIELD_WIDTH - 6, FIELD_HEIGHT - 6);
}

export function renderSceneToCanvas(ctx, scene, fieldImg = null) {
  ctx.clearRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);

  if (fieldImg) {
    try {
      ctx.drawImage(fieldImg, 0, 0, FIELD_WIDTH, FIELD_HEIGHT);
    } catch {
      drawFallbackField(ctx);
    }
  } else {
    drawFallbackField(ctx);
  }

  const wpNums = getWaypointNumberMap(scene);

  for (const item of scene.items || []) {
    if (item.type === 'path' && item.points?.length >= 2) {
      ctx.save();
      ctx.strokeStyle = item.color || '#D97757';
      ctx.lineWidth = item.width || 7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(item.points[0].x, item.points[0].y);
      if (item.points.length === 2) {
        ctx.lineTo(item.points[1].x, item.points[1].y);
      } else {
        for (let i = 1; i < item.points.length - 1; i++) {
          const midX = (item.points[i].x + item.points[i + 1].x) / 2;
          const midY = (item.points[i].y + item.points[i + 1].y) / 2;
          ctx.quadraticCurveTo(item.points[i].x, item.points[i].y, midX, midY);
        }
        const last = item.points[item.points.length - 1];
        ctx.lineTo(last.x, last.y);
      }
      ctx.stroke();
      ctx.restore();
    } else if (item.type === 'arrow') {
      const geo = getArrowGeometry(item);
      ctx.save();
      ctx.strokeStyle = item.color || '#D97757';
      ctx.fillStyle = item.color || '#D97757';
      ctx.lineWidth = item.width || 7;
      ctx.lineCap = 'round';
      if (item.dashed) {
        ctx.setLineDash([item.width * 2.2, item.width * 1.6]);
      }
      ctx.beginPath();
      ctx.moveTo(item.x1, item.y1);
      ctx.lineTo(geo.shaftEndX, geo.shaftEndY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(geo.tip.x, geo.tip.y);
      ctx.lineTo(geo.left.x, geo.left.y);
      ctx.lineTo(geo.right.x, geo.right.y);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (item.type === 'robot') {
      const half = ROBOT_SIZE / 2;
      const color = item.color || ROBOT_COLORS[item.slot] || '#D97757';
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.rotate(((item.angle || 0) * Math.PI) / 180);

      // Soft shadow
      ctx.shadowColor = 'rgba(25, 24, 23, 0.35)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;

      // Chassis fill + outline
      drawRoundedRect(ctx, -half, -half, ROBOT_SIZE, ROBOT_SIZE, 12);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.88;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      // Omni wheels
      ctx.fillStyle = '#191817';
      drawRoundedRect(ctx, -half - 4, -half + 10, 6, 18, 2);
      ctx.fill();
      drawRoundedRect(ctx, -half - 4, half - 28, 6, 18, 2);
      ctx.fill();
      drawRoundedRect(ctx, half - 2, -half + 10, 6, 18, 2);
      ctx.fill();
      drawRoundedRect(ctx, half - 2, half - 28, 6, 18, 2);
      ctx.fill();

      // Heading triangle (pointing up)
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(0, -half + 9);
      ctx.lineTo(12, -2);
      ctx.lineTo(-12, -2);
      ctx.closePath();
      ctx.fill();

      // Robot label
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 18px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.label || `R${item.slot || 1}`, 0, 16);
      ctx.restore();
    } else if (item.type === 'waypoint') {
      const num = wpNums.get(item.id) || 1;
      ctx.save();
      ctx.shadowColor = 'rgba(25, 24, 23, 0.35)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.beginPath();
      ctx.arc(item.x, item.y, 18, 0, Math.PI * 2);
      ctx.fillStyle = item.color || '#D97757';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 16px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(num), item.x, item.y + 0.5);
      ctx.restore();
    } else if (item.type === 'text') {
      const fontSize = item.fontSize || 20;
      const color = item.color || '#D97757';
      const padX = Math.round(fontSize * 0.65);
      const padY = Math.round(fontSize * 0.32);
      const dotRadius = Math.max(4, Math.round(fontSize * 0.22));
      const dotGap = Math.round(fontSize * 0.42);
      ctx.save();
      ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
      const measuredW = ctx.measureText(item.text).width;
      const pillW = measuredW + padX * 2 + dotRadius * 2 + dotGap;
      const pillH = fontSize * 1.25 + padY * 2;
      const x = item.x - pillW / 2;
      const y = item.y - pillH / 2;

      ctx.shadowColor = 'rgba(25, 24, 23, 0.25)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      drawRoundedRect(ctx, x, y, pillW, pillH, 10);
      ctx.fillStyle = 'rgba(250, 249, 245, 0.96)';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Colored indicator dot
      ctx.beginPath();
      ctx.arc(x + padX + dotRadius, item.y, dotRadius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      // Crisp dark ink text
      ctx.fillStyle = '#191817';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.text, x + padX + dotRadius * 2 + dotGap, item.y + 0.5);
      ctx.restore();
    }
  }
}

export function exportStrategyToPng(scene, fieldImg = null, filename = 'VEXIQ_LevelUp_Strategy.png') {
  const canvas = document.createElement('canvas');
  canvas.width = FIELD_WIDTH;
  canvas.height = FIELD_HEIGHT;
  const ctx = canvas.getContext('2d');
  renderSceneToCanvas(ctx, scene, fieldImg);
  const dataUrl = canvas.toDataURL('image/png');
  if (filename) {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]+/g, '_');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = safeName.endsWith('.png') ? safeName : `${safeName}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  return dataUrl;
}

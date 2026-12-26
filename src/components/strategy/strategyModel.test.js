import { describe, it, expect } from 'vitest';
import {
  FIELD_WIDTH,
  FIELD_HEIGHT,
  ROBOT_SIZE,
  MAX_HISTORY,
  STRATEGY_COLORS,
  STROKE_SIZES,
  createInitialScene,
  createHistoryState,
  historyReducer,
  addRobot,
  addRobotSlot,
  addArrow,
  addPath,
  addWaypoint,
  addText,
  updateItem,
  moveItem,
  deleteItems,
  commitTextEdit,
  getWaypointNumberMap,
  simplifyPoints,
  normalizeRoutine,
  normalizeAngle,
  snapAngle,
} from './strategyModel';

describe('strategyModel', () => {
  it('exposes official field constants and 5 warm/high-contrast colors', () => {
    expect(FIELD_WIDTH).toBe(1024);
    expect(FIELD_HEIGHT).toBe(792);
    expect(ROBOT_SIZE).toBe(72);
    expect(STRATEGY_COLORS).toHaveLength(5);
    expect(STRATEGY_COLORS.map((c) => c.hex)).toEqual([
      '#D97757',
      '#191817',
      '#2563EB',
      '#D97706',
      '#15803D',
    ]);
    expect(STROKE_SIZES.map((s) => s.id)).toEqual(['s', 'm', 'l']);
  });

  it('supports chronological Undo/Redo across mixed object types', () => {
    let history = createHistoryState(createInitialScene());

    // 1. Draw path
    const step1 = addPath(history.present, {
      points: [
        { x: 100, y: 100 },
        { x: 150, y: 120 },
        { x: 200, y: 160 },
      ],
      color: '#D97757',
      width: 4,
    });
    history = historyReducer(history, { type: 'COMMIT', scene: step1.scene });

    // 2. Drop waypoint
    const step2 = addWaypoint(history.present, { x: 250, y: 200, color: '#2563EB' });
    history = historyReducer(history, { type: 'COMMIT', scene: step2.scene });

    // 3. Place robot
    const step3 = addRobot(history.present, { x: 300, y: 300 });
    history = historyReducer(history, { type: 'COMMIT', scene: step3.scene });

    // 4. Add text
    const step4 = addText(history.present, {
      x: 400,
      y: 220,
      text: 'Grab yellow',
      color: '#D97706',
      fontSize: 20,
    });
    history = historyReducer(history, { type: 'COMMIT', scene: step4.scene });

    expect(history.present.items.map((i) => i.type)).toEqual([
      'path',
      'waypoint',
      'robot',
      'text',
    ]);

    // Undo removes text
    history = historyReducer(history, { type: 'UNDO' });
    expect(history.present.items.map((i) => i.type)).toEqual([
      'path',
      'waypoint',
      'robot',
    ]);

    // Undo removes robot
    history = historyReducer(history, { type: 'UNDO' });
    expect(history.present.items.map((i) => i.type)).toEqual(['path', 'waypoint']);

    // Undo removes waypoint
    history = historyReducer(history, { type: 'UNDO' });
    expect(history.present.items.map((i) => i.type)).toEqual(['path']);

    // Redo brings waypoint back
    history = historyReducer(history, { type: 'REDO' });
    expect(history.present.items.map((i) => i.type)).toEqual(['path', 'waypoint']);

    // New commit clears future redo stack
    const branch = addArrow(history.present, {
      x1: 10,
      y1: 10,
      x2: 90,
      y2: 90,
      color: '#15803D',
      width: 7,
    });
    history = historyReducer(history, { type: 'COMMIT', scene: branch.scene });
    expect(history.future).toHaveLength(0);
    expect(history.present.items.map((i) => i.type)).toEqual([
      'path',
      'waypoint',
      'arrow',
    ]);
  });

  it('caps undo history at MAX_HISTORY', () => {
    let history = createHistoryState(createInitialScene());
    for (let i = 0; i < MAX_HISTORY + 15; i++) {
      const next = addWaypoint(history.present, { x: i * 5, y: 50, color: '#D97757' });
      history = historyReducer(history, { type: 'COMMIT', scene: next.scene });
    }
    expect(history.past).toHaveLength(MAX_HISTORY);
  });

  it('places 2 robots (R1 terracotta then R2 slate-blue), rotates, and moves them', () => {
    let scene = createInitialScene();

    const r1Res = addRobot(scene, { x: 200, y: 400 });
    scene = r1Res.scene;
    const r2Res = addRobot(scene, { x: 600, y: 400 });
    scene = r2Res.scene;

    const robots = scene.items.filter((i) => i.type === 'robot');
    expect(robots).toHaveLength(2);
    expect(robots[0]).toMatchObject({ slot: 1, label: 'R1', color: '#D97757', x: 200, y: 400, angle: 0 });
    expect(robots[1]).toMatchObject({ slot: 2, label: 'R2', color: '#3B6EA5', x: 600, y: 400, angle: 0 });

    // Third addRobot repositions R1 cleanly instead of creating R3
    const r3Res = addRobot(scene, { x: 250, y: 420 });
    scene = r3Res.scene;
    expect(scene.items.filter((i) => i.type === 'robot')).toHaveLength(2);
    expect(scene.items.find((i) => i.id === r1Res.addedId)).toMatchObject({ x: 250, y: 420 });

    // Explicit slot placement updates slot 2
    const slot2Res = addRobotSlot(scene, 2, { x: 700, y: 500, angle: 90 });
    scene = slot2Res.scene;
    expect(scene.items.find((i) => i.id === r2Res.addedId)).toMatchObject({
      x: 700,
      y: 500,
      angle: 90,
    });

    // Rotation normalization & snapping
    scene = updateItem(scene, r1Res.addedId, { angle: normalizeAngle(-45) });
    expect(scene.items.find((i) => i.id === r1Res.addedId).angle).toBe(315);
    expect(snapAngle(47, 15)).toBe(45);
    expect(snapAngle(355, 15)).toBe(0);

    // Move clamped to field bounds
    scene = moveItem(scene, r1Res.addedId, -500, 1000);
    expect(scene.items.find((i) => i.id === r1Res.addedId)).toMatchObject({
      x: 0,
      y: FIELD_HEIGHT,
    });
  });

  it('updates arrow endpoints and translates whole arrow without distorting', () => {
    let scene = createInitialScene();
    const { scene: s1, addedId } = addArrow(scene, {
      x1: 100,
      y1: 200,
      x2: 300,
      y2: 200,
      color: '#2563EB',
      width: 7,
    });
    scene = s1;

    // Reshape endpoints
    scene = updateItem(scene, addedId, { x1: 120, y1: 180, x2: 400, y2: 320, dashed: true });
    expect(scene.items[0]).toMatchObject({
      x1: 120,
      y1: 180,
      x2: 400,
      y2: 320,
      dashed: true,
    });

    // Whole-arrow translation near right wall preserves vector length
    scene = moveItem(scene, addedId, 800, 50);
    const arrow = scene.items[0];
    expect(arrow.x2).toBe(FIELD_WIDTH);
    expect(arrow.x2 - arrow.x1).toBe(280);
    expect(arrow.y1).toBe(230);
    expect(arrow.y2).toBe(370);
  });

  it('automatically renumbers waypoints when a middle waypoint is deleted', () => {
    let scene = createInitialScene();
    const w1 = addWaypoint(scene, { x: 100, y: 100, color: '#D97757' });
    const w2 = addWaypoint(w1.scene, { x: 200, y: 200, color: '#D97757' });
    const w3 = addWaypoint(w2.scene, { x: 300, y: 300, color: '#D97757' });
    scene = w3.scene;

    let nums = getWaypointNumberMap(scene);
    expect(nums.get(w1.addedId)).toBe(1);
    expect(nums.get(w2.addedId)).toBe(2);
    expect(nums.get(w3.addedId)).toBe(3);

    // Delete middle waypoint #2
    scene = deleteItems(scene, [w2.addedId]);
    nums = getWaypointNumberMap(scene);
    expect(nums.get(w1.addedId)).toBe(1);
    expect(nums.has(w2.addedId)).toBe(false);
    expect(nums.get(w3.addedId)).toBe(2);
  });

  it('batches multi-item eraser swipe into a single Undo step via COMMIT_FROM_BASELINE', () => {
    let scene = createInitialScene();
    const a = addWaypoint(scene, { x: 50, y: 50, color: '#D97757' });
    const b = addWaypoint(a.scene, { x: 150, y: 50, color: '#2563EB' });
    const c = addWaypoint(b.scene, { x: 250, y: 50, color: '#15803D' });
    const d = addText(c.scene, { x: 400, y: 400, text: 'Keep me', color: '#191817', fontSize: 20 });

    let history = createHistoryState(d.scene);
    const baseline = history.present;

    // Live previews during eraser swipe
    let working = deleteItems(baseline, [a.addedId]);
    history = historyReducer(history, { type: 'PREVIEW', scene: working });
    working = deleteItems(working, [b.addedId]);
    history = historyReducer(history, { type: 'PREVIEW', scene: working });
    working = deleteItems(working, [c.addedId]);
    history = historyReducer(history, { type: 'PREVIEW', scene: working });

    // Commit swipe once on pointerUp
    history = historyReducer(history, {
      type: 'COMMIT_FROM_BASELINE',
      baseline,
      scene: working,
    });

    expect(history.present.items).toHaveLength(1);
    expect(history.present.items[0].id).toBe(d.addedId);
    expect(history.past).toHaveLength(1);

    // ONE Undo restores all 3 erased items
    history = historyReducer(history, { type: 'UNDO' });
    expect(history.present.items).toHaveLength(4);
  });

  it('updates text via commitTextEdit and deletes when committed empty or whitespace', () => {
    let scene = createInitialScene();
    const res = addText(scene, {
      x: 200,
      y: 200,
      text: 'Initial',
      color: '#D97757',
      fontSize: 20,
    });
    scene = res.scene;

    // Updating with trimmed text
    scene = commitTextEdit(scene, res.addedId, '  Score L4  ');
    expect(scene.items[0].text).toBe('Score L4');

    // Committing empty/whitespace deletes item cleanly
    scene = commitTextEdit(scene, res.addedId, '   ');
    expect(scene.items).toHaveLength(0);
  });

  it('simplifies dense freehand points while keeping start and end', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 10, y: 0 },
      { x: 11, y: 0 },
      { x: 12, y: 0 },
    ];
    const simplified = simplifyPoints(pts, 3);
    expect(simplified).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 12, y: 0 },
    ]);
  });

  it('migrates legacy v1 routines into unified v2 scene.items format', () => {
    const legacy = {
      id: 'legacy_1',
      name: 'Old Auto',
      timestamp: '2026-10-01T00:00:00.000Z',
      paths: [
        {
          type: 'freehand',
          color: '#06b6d4',
          size: 4,
          points: [
            { x: 10, y: 20 },
            { x: 50, y: 60 },
          ],
        },
        {
          type: 'arrow',
          color: '#eab308',
          size: 6,
          start: { x: 100, y: 100 },
          end: { x: 200, y: 200 },
        },
      ],
      waypoints: [{ id: 'wp_1', num: 1, x: 300, y: 300, color: '#ef4444' }],
      textBoxes: [{ id: 'tb_1', text: 'Push cone', x: 400, y: 150, color: '#ffffff', size: 14 }],
      robotStamp: { x: 512, y: 600, angle: 90 },
    };

    const migrated = normalizeRoutine(legacy);
    expect(migrated.id).toBe('legacy_1');
    expect(migrated.name).toBe('Old Auto');
    expect(migrated.timestamp).toBe('2026-10-01T00:00:00.000Z');
    expect(migrated.scene.items.map((i) => i.type)).toEqual([
      'path',
      'arrow',
      'waypoint',
      'text',
      'robot',
    ]);
    expect(migrated.scene.items[1]).toMatchObject({ x1: 100, y1: 100, x2: 200, y2: 200, dashed: false });
    expect(migrated.scene.items[3]).toMatchObject({ text: 'Push cone' });
    expect(migrated.scene.items[4]).toMatchObject({ slot: 1, label: 'R1', x: 512, y: 600, angle: 90 });

    // Also passes through v2 routines cleanly
    const v2 = normalizeRoutine(migrated);
    expect(v2.scene.items).toHaveLength(5);
  });
});

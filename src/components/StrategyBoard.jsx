import React, { useState, useRef, useEffect, useReducer, useCallback, useMemo } from 'react';
import {
  MousePointer2,
  PenTool,
  MoveRight,
  MapPin,
  Type,
  Bot,
  Eraser,
  Undo2,
  Redo2,
  Trash2,
  Download,
  Maximize2,
  Minimize2,
  FolderOpen,
  Plus,
  Save,
  RotateCcw,
  RotateCw,
  Check,
  X,
  Pencil,
  Minus,
  MoreHorizontal,
} from 'lucide-react';
import {
  FIELD_WIDTH,
  FIELD_HEIGHT,
  ROBOT_SIZE,
  ROBOT_COLORS,
  ROUTINES_STORAGE_KEY,
  STRATEGY_COLORS,
  STROKE_SIZES,
  clamp,
  clampPoint,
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
  getSizePresetForItem,
  estimateTextMetrics,
  getRobotRotateHandlePos,
  getArrowGeometry,
  pointsToSvgPath,
  normalizeAngle,
  snapAngle,
  normalizeRoutine,
  exportStrategyToPng,
} from './strategy/strategyModel';

const TOOLS = [
  { id: 'select', key: 'V', label: 'Select', labelVi: 'Chọn', Icon: MousePointer2 },
  { id: 'pen', key: 'P', label: 'Pen', labelVi: 'Bút', Icon: PenTool },
  { id: 'arrow', key: 'A', label: 'Arrow', labelVi: 'Mũi tên', Icon: MoveRight },
  { id: 'waypoint', key: 'W', label: 'Pin', labelVi: 'Mốc', Icon: MapPin },
  { id: 'text', key: 'T', label: 'Text', labelVi: 'Chữ', Icon: Type },
  { id: 'robot', key: 'R', label: 'Robot', labelVi: 'Robot', Icon: Bot },
  { id: 'eraser', key: 'E', label: 'Erase', labelVi: 'Tẩy', Icon: Eraser },
];

function distToSegment(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function findTopItemAt(scene, pt) {
  const items = scene?.items || [];
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item.type === 'text') {
      const m = estimateTextMetrics(item.text, item.fontSize || 20);
      if (
        Math.abs(pt.x - item.x) <= m.width / 2 + 8 &&
        Math.abs(pt.y - item.y) <= m.height / 2 + 8
      ) {
        return item;
      }
    } else if (item.type === 'waypoint') {
      if (Math.hypot(pt.x - item.x, pt.y - item.y) <= 22) {
        return item;
      }
    } else if (item.type === 'robot') {
      const rad = (-(item.angle || 0) * Math.PI) / 180;
      const dx = pt.x - item.x;
      const dy = pt.y - item.y;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      const half = ROBOT_SIZE / 2 + 8;
      if (Math.abs(lx) <= half && Math.abs(ly) <= half) {
        return item;
      }
    } else if (item.type === 'arrow') {
      const tol = Math.max(15, (item.width || 7) + 8);
      if (distToSegment(pt, { x: item.x1, y: item.y1 }, { x: item.x2, y: item.y2 }) <= tol) {
        return item;
      }
    } else if (item.type === 'path' && Array.isArray(item.points) && item.points.length >= 2) {
      const tol = Math.max(15, (item.width || 7) + 8);
      for (let j = 0; j < item.points.length - 1; j++) {
        if (distToSegment(pt, item.points[j], item.points[j + 1]) <= tol) {
          return item;
        }
      }
    }
  }
  return null;
}

function loadSavedRoutines() {
  try {
    const raw = localStorage.getItem(ROUTINES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeRoutine);
  } catch {
    return [];
  }
}

function persistRoutines(routines) {
  try {
    localStorage.setItem(ROUTINES_STORAGE_KEY, JSON.stringify(routines));
  } catch {
    // Ignore storage quota errors
  }
}

export default function StrategyBoard({ lang = 'en' }) {
  const isVi = lang === 'vi';

  const [history, dispatch] = useReducer(historyReducer, undefined, () =>
    createHistoryState(createInitialScene())
  );
  const scene = history.present;

  const [activeTool, setActiveTool] = useState('select');
  const [selectedColor, setSelectedColor] = useState(STRATEGY_COLORS[0].hex);
  const [selectedSizeId, setSelectedSizeId] = useState('m');
  const [selectedId, setSelectedId] = useState(null);
  const [hoveredEraseId, setHoveredEraseId] = useState(null);

  // Live preview state during active drag/draw gestures
  const [draftPath, setDraftPath] = useState(null);
  const [draftArrow, setDraftArrow] = useState(null);

  // Inline HTML text editor overlay
  const [editingText, setEditingText] = useState(null);
  const textInputRef = useRef(null);
  const textCommitLockRef = useRef(false);
  const [layoutTick, setLayoutTick] = useState(0);

  // Routines / Plans popover
  const [routineName, setRoutineName] = useState(isVi ? 'Chiến thuật 1' : 'Auto Routine 1');
  const [savedRoutines, setSavedRoutines] = useState(() => loadSavedRoutines());
  const [plansOpen, setPlansOpen] = useState(false);
  const plansRef = useRef(null);

  // Fullscreen & toast feedback
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(null);
  const [fieldImgError, setFieldImgError] = useState(false);

  const containerRef = useRef(null);
  const stageRef = useRef(null);
  const svgRef = useRef(null);
  const fieldImgRef = useRef(null);
  const interactionRef = useRef(null);
  const lastClickRef = useRef({ id: null, time: 0 });
  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  const activeSize = useMemo(
    () => STROKE_SIZES.find((s) => s.id === selectedSizeId) || STROKE_SIZES[1],
    [selectedSizeId]
  );

  const waypointNums = useMemo(() => getWaypointNumberMap(scene), [scene]);

  const selectedItem = useMemo(
    () => scene.items.find((i) => i.id === selectedId) || null,
    [scene.items, selectedId]
  );

  const hasR1 = useMemo(
    () => scene.items.some((i) => i.type === 'robot' && i.slot === 1),
    [scene.items]
  );
  const hasR2 = useMemo(
    () => scene.items.some((i) => i.type === 'robot' && i.slot === 2),
    [scene.items]
  );

  // Preload field image for zero-taint Canvas 2D PNG export
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      fieldImgRef.current = img;
      setFieldImgError(false);
    };
    img.onerror = () => {
      setFieldImgError(true);
    };
    img.src = '/assets/field_levelup.jpg';
  }, []);

  // Re-measure overlay position when window or stage resizes
  useEffect(() => {
    if (!editingText) return;
    const handleResize = () => setLayoutTick((n) => n + 1);
    window.addEventListener('resize', handleResize);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined' && stageRef.current) {
      ro = new ResizeObserver(handleResize);
      ro.observe(stageRef.current);
    }
    return () => {
      window.removeEventListener('resize', handleResize);
      if (ro) ro.disconnect();
    };
  }, [editingText]);

  // Auto-focus inline text input when opened
  useEffect(() => {
    if (!editingText) return;
    textCommitLockRef.current = false;
    const raf = requestAnimationFrame(() => {
      if (textInputRef.current) {
        textInputRef.current.focus();
        textInputRef.current.select();
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [editingText?.key]);

  // Clear selection if selected item disappeared (e.g. after undo/delete)
  useEffect(() => {
    if (selectedId && !scene.items.some((i) => i.id === selectedId)) {
      setSelectedId(null);
    }
  }, [scene.items, selectedId]);

  // Close plans popover on outside click
  useEffect(() => {
    if (!plansOpen) return;
    const onPointerDown = (e) => {
      if (plansRef.current && !plansRef.current.contains(e.target)) {
        setPlansOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [plansOpen]);

  // Clear hover highlight when switching away from eraser; clear selection on drawing tools
  useEffect(() => {
    if (activeTool !== 'eraser') setHoveredEraseId(null);
    if (
      activeTool === 'pen' ||
      activeTool === 'arrow' ||
      activeTool === 'waypoint' ||
      activeTool === 'eraser'
    ) {
      setSelectedId(null);
    }
  }, [activeTool]);

  const showToast = useCallback((msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2200);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  // Fullscreen management
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      setLayoutTick((n) => n + 1);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const exitFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setIsFullscreen(false);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!isFullscreen) {
      if (containerRef.current?.requestFullscreen) {
        containerRef.current.requestFullscreen().catch(() => setIsFullscreen(true));
      } else {
        setIsFullscreen(true);
      }
    } else {
      exitFullscreen();
    }
  }, [isFullscreen, exitFullscreen]);

  // Accurate SVG coordinate conversion using getScreenCTM() with aspect-fitted fallback
  const getSvgCoords = useCallback((clientX, clientY) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM?.();
    if (ctm && typeof svg.createSVGPoint === 'function') {
      try {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const local = pt.matrixTransform(ctm.inverse());
        return clampPoint(local.x, local.y);
      } catch {
        // Fallback below
      }
    }
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    const scale = Math.min(rect.width / FIELD_WIDTH, rect.height / FIELD_HEIGHT);
    const renderW = FIELD_WIDTH * scale;
    const renderH = FIELD_HEIGHT * scale;
    const offsetX = rect.left + (rect.width - renderW) / 2;
    const offsetY = rect.top + (rect.height - renderH) / 2;
    return clampPoint((clientX - offsetX) / scale, (clientY - offsetY) / scale);
  }, []);

  const svgToStagePx = useCallback((svgX, svgY) => {
    const svg = svgRef.current;
    const stage = stageRef.current;
    if (!svg || !stage) return { left: 0, top: 0, scale: 1, stageW: 1024, stageH: 792 };
    const stageRect = stage.getBoundingClientRect();
    const ctm = svg.getScreenCTM?.();
    if (ctm && typeof svg.createSVGPoint === 'function') {
      try {
        const pt = svg.createSVGPoint();
        pt.x = svgX;
        pt.y = svgY;
        const screenPt = pt.matrixTransform(ctm);
        return {
          left: screenPt.x - stageRect.left,
          top: screenPt.y - stageRect.top,
          scale: Math.hypot(ctm.a, ctm.b) || 1,
          stageW: stageRect.width,
          stageH: stageRect.height,
        };
      } catch {
        // Fallback below
      }
    }
    const rect = svg.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD_WIDTH, rect.height / FIELD_HEIGHT) || 1;
    const renderW = FIELD_WIDTH * scale;
    const renderH = FIELD_HEIGHT * scale;
    const offsetX = rect.left + (rect.width - renderW) / 2;
    const offsetY = rect.top + (rect.height - renderH) / 2;
    return {
      left: offsetX - stageRect.left + svgX * scale,
      top: offsetY - stageRect.top + svgY * scale,
      scale,
      stageW: stageRect.width,
      stageH: stageRect.height,
    };
  }, []);

  // Inline Text Editing actions
  const openNewTextEditor = useCallback(
    (pos) => {
      setEditingText({
        key: `new_${Date.now()}`,
        mode: 'new',
        x: clamp(pos.x, 40, FIELD_WIDTH - 40),
        y: clamp(pos.y, 28, FIELD_HEIGHT - 28),
        value: '',
        color: selectedColor,
        fontSize: activeSize.fontSize,
      });
    },
    [selectedColor, activeSize.fontSize]
  );

  const openEditTextEditor = useCallback((item) => {
    if (!item || item.type !== 'text') return;
    setSelectedId(item.id);
    setEditingText({
      key: `edit_${item.id}_${Date.now()}`,
      mode: 'edit',
      id: item.id,
      x: item.x,
      y: item.y,
      value: item.text,
      color: item.color,
      fontSize: item.fontSize || 20,
    });
  }, []);

  const commitInlineText = useCallback(() => {
    if (textCommitLockRef.current || !editingText) return;
    textCommitLockRef.current = true;
    const draft = editingText;
    setEditingText(null);

    if (draft.mode === 'new') {
      const trimmed = draft.value.trim();
      if (!trimmed) return;
      const res = addText(sceneRef.current, {
        x: draft.x,
        y: draft.y,
        text: trimmed,
        color: draft.color,
        fontSize: draft.fontSize,
      });
      if (res.addedId) {
        dispatch({ type: 'COMMIT', scene: res.scene });
        setSelectedId(res.addedId);
      }
    } else if (draft.mode === 'edit' && draft.id) {
      const current = sceneRef.current.items.find((i) => i.id === draft.id);
      if (!current) return;
      const trimmed = draft.value.trim();
      if (trimmed === current.text) return;
      const next = commitTextEdit(sceneRef.current, draft.id, draft.value);
      dispatch({ type: 'COMMIT', scene: next });
      if (!trimmed) setSelectedId(null);
    }
  }, [editingText]);

  const cancelInlineText = useCallback(() => {
    textCommitLockRef.current = true;
    setEditingText(null);
  }, []);

  // Delete / Undo / Redo / Clear
  const handleUndo = useCallback(() => {
    dispatch({ type: 'UNDO' });
  }, []);

  const handleRedo = useCallback(() => {
    dispatch({ type: 'REDO' });
  }, []);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    const next = deleteItems(sceneRef.current, [selectedId]);
    if (next !== sceneRef.current) {
      dispatch({ type: 'COMMIT', scene: next });
      setSelectedId(null);
    }
  }, [selectedId]);

  const handleClear = useCallback(() => {
    if (sceneRef.current.items.length === 0) return;
    dispatch({ type: 'COMMIT', scene: createInitialScene() });
    setSelectedId(null);
    showToast(isVi ? 'Đã xóa bảng — bấm Ctrl+Z để hoàn tác' : 'Board cleared — Ctrl+Z to undo');
  }, [isVi, showToast]);

  const handleRotateSelectedRobot = useCallback(
    (delta) => {
      if (!selectedItem || selectedItem.type !== 'robot') return;
      const nextAngle = normalizeAngle((selectedItem.angle || 0) + delta);
      const next = updateItem(sceneRef.current, selectedItem.id, { angle: nextAngle });
      dispatch({ type: 'COMMIT', scene: next });
    },
    [selectedItem]
  );

  // Quick-add or focus R1 / R2
  const handleQuickRobotSlot = useCallback((slot) => {
    const existing = sceneRef.current.items.find((i) => i.type === 'robot' && i.slot === slot);
    if (existing) {
      setSelectedId(existing.id);
      setActiveTool('select');
      return;
    }
    const defaultPos =
      slot === 1
        ? { x: Math.round(FIELD_WIDTH * 0.25), y: Math.round(FIELD_HEIGHT * 0.72) }
        : { x: Math.round(FIELD_WIDTH * 0.75), y: Math.round(FIELD_HEIGHT * 0.72) };
    const res = addRobotSlot(sceneRef.current, slot, defaultPos);
    dispatch({ type: 'COMMIT', scene: res.scene });
    setSelectedId(res.addedId);
    setActiveTool('select');
  }, []);

  // Keyboard shortcuts (strictly ignored when typing inside input/textarea/select)
  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === 'v') setActiveTool('select');
      else if (k === 'p') setActiveTool('pen');
      else if (k === 'a') setActiveTool('arrow');
      else if (k === 'w') setActiveTool('waypoint');
      else if (k === 't') setActiveTool('text');
      else if (k === 'r') {
        if (activeTool === 'robot' && selectedItem?.type === 'robot') {
          handleRotateSelectedRobot(45);
        } else {
          setActiveTool('robot');
        }
      } else if (k === 'e') setActiveTool('eraser');
      else if (k === 'f') toggleFullscreen();
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId) {
          e.preventDefault();
          handleDeleteSelected();
        }
      } else if (e.key === 'Escape') {
        if (plansOpen) setPlansOpen(false);
        else if (editingText) cancelInlineText();
        else if (selectedId) setSelectedId(null);
        else if (isFullscreen) exitFullscreen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeTool,
    selectedItem,
    selectedId,
    plansOpen,
    editingText,
    isFullscreen,
    handleUndo,
    handleRedo,
    handleDeleteSelected,
    handleRotateSelectedRobot,
    cancelInlineText,
    toggleFullscreen,
    exitFullscreen,
  ]);

  // SVG Pointer Handlers (unified mouse + touch + stylus via Pointer Events)
  const handlePointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;

    // If user clicks canvas while inline text input is open, commit it first
    if (editingText) {
      commitInlineText();
      return;
    }

    const svg = svgRef.current;
    const pt = getSvgCoords(e.clientX, e.clientY);

    if (activeTool === 'pen') {
      svg?.setPointerCapture?.(e.pointerId);
      interactionRef.current = {
        mode: 'draw-path',
        points: [pt],
        color: selectedColor,
        width: activeSize.width,
      };
      setDraftPath({ points: [pt], color: selectedColor, width: activeSize.width });
      return;
    }

    if (activeTool === 'arrow') {
      svg?.setPointerCapture?.(e.pointerId);
      interactionRef.current = {
        mode: 'draw-arrow',
        start: pt,
        current: pt,
        color: selectedColor,
        width: activeSize.width,
      };
      setDraftArrow({
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        color: selectedColor,
        width: activeSize.width,
        dashed: false,
      });
      return;
    }

    if (activeTool === 'waypoint') {
      const res = addWaypoint(sceneRef.current, { x: pt.x, y: pt.y, color: selectedColor });
      dispatch({ type: 'COMMIT', scene: res.scene });
      setSelectedId(res.addedId);
      return;
    }

    if (activeTool === 'text') {
      const hit = findTopItemAt(sceneRef.current, pt);
      if (hit && hit.type === 'text') {
        openEditTextEditor(hit);
      } else {
        openNewTextEditor(pt);
      }
      return;
    }

    if (activeTool === 'robot') {
      const hit = findTopItemAt(sceneRef.current, pt);
      if (hit && hit.type === 'robot') {
        svg?.setPointerCapture?.(e.pointerId);
        setSelectedId(hit.id);
        interactionRef.current = {
          mode: 'drag-move',
          id: hit.id,
          lastSvg: pt,
          baseline: sceneRef.current,
          workingScene: sceneRef.current,
          hasMoved: false,
        };
        return;
      }
      const res = addRobot(sceneRef.current, pt);
      dispatch({ type: 'COMMIT', scene: res.scene });
      setSelectedId(res.addedId);
      return;
    }

    if (activeTool === 'eraser') {
      svg?.setPointerCapture?.(e.pointerId);
      const baseline = sceneRef.current;
      const hit = findTopItemAt(baseline, pt);
      const erasedIds = new Set();
      let workingScene = baseline;
      if (hit) {
        erasedIds.add(hit.id);
        workingScene = deleteItems(workingScene, [hit.id]);
        dispatch({ type: 'PREVIEW', scene: workingScene });
      }
      setHoveredEraseId(null);
      interactionRef.current = {
        mode: 'erase',
        baseline,
        workingScene,
        erasedIds,
      };
      return;
    }

    // SELECT tool (default)
    if (selectedItem?.type === 'robot') {
      const handle = getRobotRotateHandlePos(selectedItem);
      if (Math.hypot(pt.x - handle.x, pt.y - handle.y) <= 18) {
        svg?.setPointerCapture?.(e.pointerId);
        interactionRef.current = {
          mode: 'drag-robot-rotate',
          id: selectedItem.id,
          center: { x: selectedItem.x, y: selectedItem.y },
          baseline: sceneRef.current,
          workingScene: sceneRef.current,
          hasMoved: false,
        };
        return;
      }
    }

    if (selectedItem?.type === 'arrow') {
      if (Math.hypot(pt.x - selectedItem.x1, pt.y - selectedItem.y1) <= 18) {
        svg?.setPointerCapture?.(e.pointerId);
        interactionRef.current = {
          mode: 'drag-arrow-end',
          id: selectedItem.id,
          end: 'start',
          baseline: sceneRef.current,
          workingScene: sceneRef.current,
          hasMoved: false,
        };
        return;
      }
      if (Math.hypot(pt.x - selectedItem.x2, pt.y - selectedItem.y2) <= 18) {
        svg?.setPointerCapture?.(e.pointerId);
        interactionRef.current = {
          mode: 'drag-arrow-end',
          id: selectedItem.id,
          end: 'end',
          baseline: sceneRef.current,
          workingScene: sceneRef.current,
          hasMoved: false,
        };
        return;
      }
    }

    const hit = findTopItemAt(sceneRef.current, pt);
    if (!hit) {
      setSelectedId(null);
      lastClickRef.current = { id: null, time: 0 };
      return;
    }

    // Detect double-click / double-tap on text item to edit inline
    const now = Date.now();
    if (
      hit.type === 'text' &&
      lastClickRef.current.id === hit.id &&
      now - lastClickRef.current.time < 340
    ) {
      lastClickRef.current = { id: null, time: 0 };
      openEditTextEditor(hit);
      return;
    }
    lastClickRef.current = { id: hit.id, time: now };

    setSelectedId(hit.id);
    svg?.setPointerCapture?.(e.pointerId);
    interactionRef.current = {
      mode: 'drag-move',
      id: hit.id,
      lastSvg: pt,
      baseline: sceneRef.current,
      workingScene: sceneRef.current,
      hasMoved: false,
    };
  };

  const handlePointerMove = (e) => {
    const pt = getSvgCoords(e.clientX, e.clientY);
    const inter = interactionRef.current;

    if (!inter) {
      if (activeTool === 'eraser') {
        const hit = findTopItemAt(sceneRef.current, pt);
        setHoveredEraseId(hit ? hit.id : null);
      }
      return;
    }

    if (inter.mode === 'draw-path') {
      const last = inter.points[inter.points.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2.5) {
        inter.points.push(pt);
        setDraftPath({
          points: [...inter.points],
          color: inter.color,
          width: inter.width,
        });
      }
    } else if (inter.mode === 'draw-arrow') {
      inter.current = pt;
      setDraftArrow({
        x1: inter.start.x,
        y1: inter.start.y,
        x2: pt.x,
        y2: pt.y,
        color: inter.color,
        width: inter.width,
        dashed: false,
      });
    } else if (inter.mode === 'drag-move') {
      const dx = pt.x - inter.lastSvg.x;
      const dy = pt.y - inter.lastSvg.y;
      if (dx === 0 && dy === 0) return;
      inter.lastSvg = pt;
      inter.hasMoved = true;
      inter.workingScene = moveItem(inter.workingScene, inter.id, dx, dy);
      dispatch({ type: 'PREVIEW', scene: inter.workingScene });
    } else if (inter.mode === 'drag-arrow-end') {
      inter.hasMoved = true;
      const patch = inter.end === 'start' ? { x1: pt.x, y1: pt.y } : { x2: pt.x, y2: pt.y };
      inter.workingScene = updateItem(inter.workingScene, inter.id, patch);
      dispatch({ type: 'PREVIEW', scene: inter.workingScene });
    } else if (inter.mode === 'drag-robot-rotate') {
      inter.hasMoved = true;
      const rawDeg =
        (Math.atan2(pt.y - inter.center.y, pt.x - inter.center.x) * 180) / Math.PI + 90;
      const angle = e.shiftKey ? normalizeAngle(rawDeg) : snapAngle(rawDeg, 15);
      inter.workingScene = updateItem(inter.workingScene, inter.id, { angle });
      dispatch({ type: 'PREVIEW', scene: inter.workingScene });
    } else if (inter.mode === 'erase') {
      const hit = findTopItemAt(inter.workingScene, pt);
      if (hit && !inter.erasedIds.has(hit.id)) {
        inter.erasedIds.add(hit.id);
        inter.workingScene = deleteItems(inter.workingScene, [hit.id]);
        dispatch({ type: 'PREVIEW', scene: inter.workingScene });
      }
    }
  };

  const handlePointerUp = (e) => {
    const inter = interactionRef.current;
    if (!inter) return;
    interactionRef.current = null;
    try {
      svgRef.current?.releasePointerCapture?.(e.pointerId);
    } catch {
      // Ignore if not captured
    }

    if (inter.mode === 'draw-path') {
      setDraftPath(null);
      if (inter.points.length >= 2) {
        const res = addPath(sceneRef.current, {
          points: inter.points,
          color: inter.color,
          width: inter.width,
        });
        if (res.addedId) dispatch({ type: 'COMMIT', scene: res.scene });
      }
    } else if (inter.mode === 'draw-arrow') {
      setDraftArrow(null);
      const dist = Math.hypot(inter.current.x - inter.start.x, inter.current.y - inter.start.y);
      if (dist >= 14) {
        const res = addArrow(sceneRef.current, {
          x1: inter.start.x,
          y1: inter.start.y,
          x2: inter.current.x,
          y2: inter.current.y,
          color: inter.color,
          width: inter.width,
          dashed: false,
        });
        dispatch({ type: 'COMMIT', scene: res.scene });
      }
    } else if (
      inter.mode === 'drag-move' ||
      inter.mode === 'drag-arrow-end' ||
      inter.mode === 'drag-robot-rotate'
    ) {
      if (inter.hasMoved) {
        dispatch({
          type: 'COMMIT_FROM_BASELINE',
          baseline: inter.baseline,
          scene: inter.workingScene,
        });
      }
    } else if (inter.mode === 'erase') {
      if (inter.erasedIds.size > 0) {
        dispatch({
          type: 'COMMIT_FROM_BASELINE',
          baseline: inter.baseline,
          scene: inter.workingScene,
        });
      }
    }
  };

  // Contextual selection bar mutations
  const handleSelectedColor = (hex) => {
    setSelectedColor(hex);
    if (!selectedItem) return;
    const next = updateItem(sceneRef.current, selectedItem.id, { color: hex });
    dispatch({ type: 'COMMIT', scene: next });
  };

  const handleSizeClick = (preset) => {
    setSelectedSizeId(preset.id);
    if (!selectedItem) return;
    if (selectedItem.type === 'text') {
      const next = updateItem(sceneRef.current, selectedItem.id, { fontSize: preset.fontSize });
      dispatch({ type: 'COMMIT', scene: next });
    } else if (selectedItem.type === 'path' || selectedItem.type === 'arrow') {
      const next = updateItem(sceneRef.current, selectedItem.id, { width: preset.width });
      dispatch({ type: 'COMMIT', scene: next });
    }
  };

  const handleToggleArrowDashed = () => {
    if (!selectedItem || selectedItem.type !== 'arrow') return;
    const next = updateItem(sceneRef.current, selectedItem.id, { dashed: !selectedItem.dashed });
    dispatch({ type: 'COMMIT', scene: next });
  };

  // Saved Plans CRUD
  const handleSaveRoutine = () => {
    const cleanName = routineName.trim() || 'Untitled Routine';
    const entry = {
      id: `routine_${Date.now()}`,
      name: cleanName,
      timestamp: new Date().toISOString(),
      scene,
    };
    const updated = [entry, ...savedRoutines.filter((r) => r.name !== cleanName)];
    setSavedRoutines(updated);
    persistRoutines(updated);
    showToast(isVi ? `Đã lưu "${cleanName}"` : `Saved "${cleanName}"`);
  };

  const handleLoadRoutine = (routine) => {
    const normalized = normalizeRoutine(routine);
    setRoutineName(normalized.name);
    dispatch({ type: 'LOAD', scene: normalized.scene });
    setSelectedId(null);
    setEditingText(null);
    setPlansOpen(false);
    showToast(isVi ? `Đã mở "${normalized.name}"` : `Loaded "${normalized.name}"`);
  };

  const handleDeleteRoutine = (id, e) => {
    e.stopPropagation();
    const updated = savedRoutines.filter((r) => r.id !== id);
    setSavedRoutines(updated);
    persistRoutines(updated);
  };

  const handleNewPlan = () => {
    setRoutineName(
      isVi ? `Chiến thuật ${savedRoutines.length + 1}` : `Auto Routine ${savedRoutines.length + 1}`
    );
    dispatch({ type: 'LOAD', scene: createInitialScene() });
    setSelectedId(null);
    setEditingText(null);
    setPlansOpen(false);
    showToast(isVi ? 'Đã tạo bảng mới' : 'Started new plan');
  };

  // Zero-taint PNG export via pure Canvas 2D
  const handleExportPng = () => {
    const cleanName = (routineName.trim() || 'Strategy').replace(/\s+/g, '_');
    try {
      exportStrategyToPng(scene, fieldImgRef.current, `VEXIQ_LevelUp_${cleanName}.png`);
      showToast(isVi ? 'Đã xuất ảnh PNG' : 'Exported PNG');
    } catch {
      showToast(isVi ? 'Không thể xuất ảnh PNG' : 'Could not export PNG');
    }
  };

  // Inline editor screen position
  const inlineEditorStyle = useMemo(() => {
    if (!editingText) return null;
    // Trigger recompute on resize/fullscreen
    void layoutTick;
    const pos = svgToStagePx(editingText.x, editingText.y);
    const left = clamp(pos.left, 90, Math.max(90, pos.stageW - 90));
    const top = clamp(pos.top, 26, Math.max(26, pos.stageH - 26));
    const scaledFont = clamp((editingText.fontSize || 20) * pos.scale, 13, 24);
    return { left, top, fontSize: scaledFont };
  }, [editingText, layoutTick, svgToStagePx]);

  const svgCursorClass = useMemo(() => {
    if (activeTool === 'select') return 'cursor-default';
    if (activeTool === 'text') return 'cursor-text';
    if (activeTool === 'eraser') return 'cursor-cell';
    return 'cursor-crosshair';
  }, [activeTool]);

  const selectedSizeIdForBar = selectedItem
    ? getSizePresetForItem(selectedItem).id
    : selectedSizeId;

  const selectedTypeLabel = useMemo(() => {
    if (!selectedItem) return '';
    if (selectedItem.type === 'robot') return selectedItem.label || `R${selectedItem.slot}`;
    if (selectedItem.type === 'waypoint') {
      const n = waypointNums.get(selectedItem.id) || 1;
      return `${isVi ? 'Mốc' : 'Pin'} #${n}`;
    }
    if (selectedItem.type === 'arrow') return isVi ? 'Mũi tên' : 'Arrow';
    if (selectedItem.type === 'path') return isVi ? 'Đường' : 'Path';
    if (selectedItem.type === 'text') return isVi ? 'Chữ' : 'Text';
    return '';
  }, [selectedItem, waypointNums, isVi]);

  const toolHint = useMemo(() => {
    switch (activeTool) {
      case 'select':
        return isVi
          ? 'Kéo để di chuyển • Nháy đúp chữ để sửa • Kéo núm tròn để xoay Robot'
          : 'Drag to move • Double-click text to edit • Drag handle to rotate robot';
      case 'pen':
        return isVi ? 'Kéo tự do để vẽ đường chạy' : 'Drag to draw freehand path';
      case 'arrow':
        return isVi ? 'Kéo để vẽ mũi tên chỉ hướng' : 'Drag to draw directional arrow';
      case 'waypoint':
        return isVi ? 'Nhấp để đặt điểm mốc tự đánh số' : 'Click to drop auto-numbered pin';
      case 'text':
        return isVi ? 'Nhấp vào sân để gõ ghi chú trực tiếp' : 'Click field to type inline note';
      case 'robot':
        return isVi ? 'Nhấp để đặt R1 / R2 (R xoay +45°)' : 'Click to place R1 / R2 (R rotates +45°)';
      case 'eraser':
        return isVi ? 'Nhấp hoặc kéo qua vật thể để xóa' : 'Click or drag across items to erase';
      default:
        return '';
    }
  }, [activeTool, isVi]);

  return (
    <div
      ref={containerRef}
      className={`flex flex-col min-h-0 select-none ${
        isFullscreen
          ? 'fixed inset-0 z-50 bg-warm-bg p-2 sm:p-3 overflow-hidden'
          : 'h-[calc(100vh-4.5rem)] max-w-[1440px] mx-auto px-2 sm:px-4 py-2 overflow-hidden'
      }`}
    >
      {/* Single Clean Warm Toolbar */}
      <div className="flex-shrink-0 mb-2 flex items-center gap-1.5 sm:gap-2 px-2 py-1.5 bg-warm-surface border border-warm-border rounded-2xl shadow-sm overflow-x-auto no-scrollbar">
        {/* Tools */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-warm-subtle border border-warm-border shrink-0">
          {TOOLS.map(({ id, key, label, labelVi, Icon }) => {
            const active = activeTool === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTool(id)}
                title={`${isVi ? labelVi : label} (${key})`}
                aria-pressed={active}
                className={`flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-terra text-white shadow-sm'
                    : 'text-warm-muted hover:text-warm-ink hover:bg-warm-surface/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden lg:inline">{isVi ? labelVi : label}</span>
              </button>
            );
          })}
        </div>

        <div className="w-px h-5 bg-warm-border shrink-0" />

        {/* 5 Color Swatches */}
        <div className="flex items-center gap-1.5 shrink-0 px-0.5">
          {STRATEGY_COLORS.map((c) => {
            const active =
              (selectedItem?.color || selectedColor).toLowerCase() === c.hex.toLowerCase();
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => handleSelectedColor(c.hex)}
                title={isVi ? c.labelVi : c.label}
                aria-label={isVi ? c.labelVi : c.label}
                style={{ backgroundColor: c.hex }}
                className={`w-5 h-5 rounded-full transition-transform ${
                  active
                    ? 'ring-2 ring-offset-2 ring-offset-warm-surface ring-warm-ink scale-110'
                    : 'ring-1 ring-black/15 hover:scale-105'
                }`}
              />
            );
          })}
        </div>

        {/* S / M / L Size Toggle */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-warm-subtle border border-warm-border shrink-0">
          {STROKE_SIZES.map((preset) => {
            const active = selectedSizeIdForBar === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSizeClick(preset)}
                className={`w-6 h-6 rounded-md text-[11px] font-mono font-semibold transition-colors ${
                  active
                    ? 'bg-warm-surface text-warm-ink shadow-sm border border-warm-border'
                    : 'text-warm-muted hover:text-warm-ink'
                }`}
                title={`${isVi ? 'Cỡ' : 'Size'} ${preset.label}`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="w-px h-5 bg-warm-border shrink-0" />

        {/* History + Clear */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={history.past.length === 0}
            title={isVi ? 'Hoàn tác (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
            className="p-1.5 rounded-lg text-warm-ink hover:bg-warm-subtle disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={history.future.length === 0}
            title={isVi ? 'Làm lại (Ctrl+Shift+Z)' : 'Redo (Ctrl+Shift+Z)'}
            className="p-1.5 rounded-lg text-warm-ink hover:bg-warm-subtle disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={scene.items.length === 0}
            title={isVi ? 'Xóa bảng' : 'Clear Board'}
            className="p-1.5 rounded-lg text-status-danger hover:bg-warm-subtle disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-w-[4px]" />

        {/* Plans Dropdown, Export PNG, Fullscreen */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div ref={plansRef} className="relative">
            <button
              type="button"
              onClick={() => setPlansOpen((o) => !o)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                plansOpen
                  ? 'bg-terra-soft border-terra-border text-terra-text'
                  : 'bg-warm-subtle border-warm-border text-warm-ink hover:border-terra-border'
              }`}
              title={isVi ? 'Quản lý bản vẽ chiến thuật' : 'Saved Strategy Plans'}
            >
              <FolderOpen className="w-3.5 h-3.5 text-terra-text" />
              <span className="max-w-[92px] sm:max-w-[130px] truncate">{routineName}</span>
            </button>

            {plansOpen && (
              <div className="absolute right-0 mt-2 w-72 bg-warm-surface border border-warm-border rounded-2xl shadow-xl p-3 z-40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-serif font-semibold text-warm-ink">
                    {isVi ? 'Bản vẽ chiến thuật' : 'Strategy Plans'}
                  </span>
                  <button
                    type="button"
                    onClick={handleNewPlan}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-warm-subtle hover:bg-terra-soft text-warm-ink hover:text-terra-text text-[11px] font-medium transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{isVi ? 'Tạo mới' : 'New'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={routineName}
                    onChange={(e) => setRoutineName(e.target.value)}
                    placeholder={isVi ? 'Tên bản vẽ...' : 'Plan name...'}
                    className="flex-1 min-w-0 bg-warm-bg border border-warm-border rounded-lg px-2.5 py-1.5 text-xs text-warm-ink placeholder:text-warm-muted focus:outline-none focus:border-terra"
                  />
                  <button
                    type="button"
                    onClick={handleSaveRoutine}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-terra hover:bg-terra-hover text-white text-xs font-medium transition-colors shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isVi ? 'Lưu' : 'Save'}</span>
                  </button>
                </div>

                <div className="border-t border-warm-border pt-2 max-h-52 overflow-y-auto space-y-1">
                  {savedRoutines.length === 0 ? (
                    <p className="text-[11px] text-warm-muted text-center py-3">
                      {isVi ? 'Chưa có bản vẽ nào được lưu.' : 'No saved plans yet.'}
                    </p>
                  ) : (
                    savedRoutines.map((r) => (
                      <div
                        key={r.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleLoadRoutine(r)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') handleLoadRoutine(r);
                        }}
                        className="group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-warm-subtle cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-warm-ink truncate">{r.name}</div>
                          <div className="text-[10px] font-mono text-warm-muted">
                            {r.scene?.items?.length || 0} {isVi ? 'vật thể' : 'items'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteRoutine(r.id, e)}
                          title={isVi ? 'Xóa bản vẽ' : 'Delete plan'}
                          className="p-1 rounded text-warm-muted hover:text-status-danger opacity-70 group-hover:opacity-100 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportPng}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-terra hover:bg-terra-hover text-white text-xs font-medium shadow-sm transition-colors whitespace-nowrap"
            title={isVi ? 'Xuất ảnh PNG' : 'Export PNG'}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">PNG</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded-xl bg-warm-subtle border border-warm-border text-warm-ink hover:border-terra-border transition-colors"
            title={
              isFullscreen
                ? isVi
                  ? 'Thoát toàn màn hình (F)'
                  : 'Exit Fullscreen (F)'
                : isVi
                ? 'Toàn màn hình (F)'
                : 'Fullscreen (F)'
            }
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main Interactive SVG Field Stage */}
      <div
        ref={stageRef}
        className="flex-1 min-h-0 relative flex items-center justify-center rounded-2xl bg-warm-subtle border border-warm-border overflow-hidden p-1.5 sm:p-2.5"
      >
        {/* Contextual Floating Selection Pill */}
        {selectedItem && !editingText && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-warm-surface/95 backdrop-blur-md border border-warm-border shadow-lg max-w-[calc(100%-1rem)] overflow-x-auto no-scrollbar">
            <span className="text-[11px] font-mono font-semibold text-terra-text px-1.5 py-0.5 rounded-md bg-terra-soft border border-terra-border whitespace-nowrap">
              {selectedTypeLabel}
            </span>

            {/* Quick color swatches */}
            <div className="flex items-center gap-1 px-0.5 shrink-0">
              {STRATEGY_COLORS.map((c) => {
                const active = (selectedItem.color || '').toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={`ctx_${c.id}`}
                    type="button"
                    onClick={() => handleSelectedColor(c.hex)}
                    title={isVi ? c.labelVi : c.label}
                    aria-label={isVi ? c.labelVi : c.label}
                    style={{ backgroundColor: c.hex }}
                    className={`w-4 h-4 rounded-full transition-transform ${
                      active
                        ? 'ring-2 ring-offset-1 ring-offset-warm-surface ring-warm-ink scale-110'
                        : 'ring-1 ring-black/15 hover:scale-105'
                    }`}
                  />
                );
              })}
            </div>

            {(selectedItem.type === 'path' ||
              selectedItem.type === 'arrow' ||
              selectedItem.type === 'text') && (
              <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-warm-subtle border border-warm-border shrink-0">
                {STROKE_SIZES.map((preset) => {
                  const active = selectedSizeIdForBar === preset.id;
                  return (
                    <button
                      key={`ctx_sz_${preset.id}`}
                      type="button"
                      onClick={() => handleSizeClick(preset)}
                      className={`w-5 h-5 rounded-full text-[10px] font-mono font-semibold transition-colors ${
                        active
                          ? 'bg-warm-surface text-warm-ink shadow-sm'
                          : 'text-warm-muted hover:text-warm-ink'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="w-px h-4 bg-warm-border shrink-0" />

            {selectedItem.type === 'robot' && (
              <>
                <button
                  type="button"
                  onClick={() => handleRotateSelectedRobot(-45)}
                  className="p-1 rounded-full hover:bg-warm-subtle text-warm-ink transition-colors"
                  title="-45°"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono text-warm-muted w-8 text-center">
                  {Math.round(selectedItem.angle || 0)}°
                </span>
                <button
                  type="button"
                  onClick={() => handleRotateSelectedRobot(45)}
                  className="p-1 rounded-full hover:bg-warm-subtle text-warm-ink transition-colors"
                  title="+45°"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
                <div className="w-px h-4 bg-warm-border" />
              </>
            )}

            {selectedItem.type === 'arrow' && (
              <>
                <button
                  type="button"
                  onClick={handleToggleArrowDashed}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-warm-subtle hover:bg-terra-soft text-warm-ink hover:text-terra-text transition-colors whitespace-nowrap"
                >
                  {selectedItem.dashed ? (
                    <>
                      <MoreHorizontal className="w-3.5 h-3.5" />
                      <span>{isVi ? 'Nét đứt' : 'Dashed'}</span>
                    </>
                  ) : (
                    <>
                      <Minus className="w-3.5 h-3.5" />
                      <span>{isVi ? 'Nét liền' : 'Solid'}</span>
                    </>
                  )}
                </button>
                <div className="w-px h-4 bg-warm-border" />
              </>
            )}

            {selectedItem.type === 'text' && (
              <>
                <button
                  type="button"
                  onClick={() => openEditTextEditor(selectedItem)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-warm-subtle hover:bg-terra-soft text-warm-ink hover:text-terra-text transition-colors whitespace-nowrap"
                >
                  <Pencil className="w-3 h-3" />
                  <span>{isVi ? 'Sửa' : 'Edit'}</span>
                </button>
                <div className="w-px h-4 bg-warm-border" />
              </>
            )}

            {/* Quick inline delete */}
            <button
              type="button"
              onClick={handleDeleteSelected}
              className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium text-status-danger hover:bg-warm-subtle transition-colors whitespace-nowrap"
              title={isVi ? 'Xóa (Delete)' : 'Delete'}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isVi ? 'Xóa' : 'Delete'}</span>
            </button>
          </div>
        )}

        {/* Interactive SVG Field */}
        <svg
          ref={svgRef}
          viewBox={`0 0 ${FIELD_WIDTH} ${FIELD_HEIGHT}`}
          preserveAspectRatio="xMidYMid meet"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => setHoveredEraseId(null)}
          className={`w-full h-full max-w-full max-h-full touch-none rounded-xl shadow-md ${svgCursorClass}`}
          role="img"
          aria-label={isVi ? 'Sân thi đấu VEX IQ Level Up' : 'VEX IQ Level Up Field'}
        >
          {/* Field background image (with warm SVG grid fallback) */}
          {!fieldImgError ? (
            <image
              href="/assets/field_levelup.jpg"
              x="0"
              y="0"
              width={FIELD_WIDTH}
              height={FIELD_HEIGHT}
              preserveAspectRatio="none"
            />
          ) : (
            <g>
              <rect width={FIELD_WIDTH} height={FIELD_HEIGHT} fill="#EAE6DC" />
              {Array.from({ length: 9 }).map((_, c) => (
                <line
                  key={`c${c}`}
                  x1={(c * FIELD_WIDTH) / 8}
                  y1={0}
                  x2={(c * FIELD_WIDTH) / 8}
                  y2={FIELD_HEIGHT}
                  stroke="#CFC9BC"
                  strokeWidth="2"
                />
              ))}
              {Array.from({ length: 7 }).map((_, r) => (
                <line
                  key={`r${r}`}
                  x1={0}
                  y1={(r * FIELD_HEIGHT) / 6}
                  x2={FIELD_WIDTH}
                  y2={(r * FIELD_HEIGHT) / 6}
                  stroke="#CFC9BC"
                  strokeWidth="2"
                />
              ))}
            </g>
          )}

          {/* Crisp field border */}
          <rect
            x="2"
            y="2"
            width={FIELD_WIDTH - 4}
            height={FIELD_HEIGHT - 4}
            fill="none"
            stroke="rgba(25,24,23,0.3)"
            strokeWidth="4"
            rx="8"
          />

          {/* Scene Items */}
          {scene.items.map((item) => {
            const isSelected = item.id === selectedId;
            const isEraseHover = item.id === hoveredEraseId;
            const opacity = isEraseHover ? 0.45 : 1;

            if (item.type === 'path') {
              const d = pointsToSvgPath(item.points);
              return (
                <g key={item.id} data-item-id={item.id} opacity={opacity}>
                  {(isSelected || isEraseHover) && (
                    <path
                      d={d}
                      fill="none"
                      stroke={isEraseHover ? '#C2413B' : '#FFFFFF'}
                      strokeWidth={(item.width || 7) + 8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity={0.85}
                    />
                  )}
                  <path
                    d={d}
                    fill="none"
                    stroke={isEraseHover ? '#C2413B' : item.color || '#D97757'}
                    strokeWidth={item.width || 7}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              );
            }

            if (item.type === 'arrow') {
              const geo = getArrowGeometry(item);
              const w = item.width || 7;
              const color = isEraseHover ? '#C2413B' : item.color || '#D97757';
              return (
                <g key={item.id} data-item-id={item.id} opacity={opacity}>
                  {(isSelected || isEraseHover) && (
                    <line
                      x1={item.x1}
                      y1={item.y1}
                      x2={item.x2}
                      y2={item.y2}
                      stroke={isEraseHover ? '#C2413B' : '#FFFFFF'}
                      strokeWidth={w + 8}
                      strokeLinecap="round"
                      strokeOpacity={0.75}
                    />
                  )}
                  <line
                    x1={item.x1}
                    y1={item.y1}
                    x2={geo.shaftEndX}
                    y2={geo.shaftEndY}
                    stroke={color}
                    strokeWidth={w}
                    strokeLinecap="round"
                    strokeDasharray={item.dashed ? `${w * 2.2} ${w * 1.6}` : undefined}
                  />
                  <polygon points={geo.headPoints} fill={color} />
                </g>
              );
            }

            if (item.type === 'robot') {
              const half = ROBOT_SIZE / 2;
              const fill = isEraseHover ? '#C2413B' : item.color || ROBOT_COLORS[item.slot] || '#D97757';
              return (
                <g
                  key={item.id}
                  data-item-id={item.id}
                  transform={`translate(${item.x}, ${item.y}) rotate(${item.angle || 0})`}
                  opacity={opacity}
                  style={{ cursor: activeTool === 'select' ? 'grab' : undefined }}
                >
                  {isSelected && (
                    <rect
                      x={-half - 7}
                      y={-half - 7}
                      width={ROBOT_SIZE + 14}
                      height={ROBOT_SIZE + 14}
                      rx="16"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="3"
                      strokeDasharray="6 5"
                    />
                  )}
                  {/* Wheels */}
                  <rect x={-half - 4} y={-half + 10} width="6" height="18" rx="2" fill="#191817" />
                  <rect x={-half - 4} y={half - 28} width="6" height="18" rx="2" fill="#191817" />
                  <rect x={half - 2} y={-half + 10} width="6" height="18" rx="2" fill="#191817" />
                  <rect x={half - 2} y={half - 28} width="6" height="18" rx="2" fill="#191817" />
                  {/* Chassis */}
                  <rect
                    x={-half}
                    y={-half}
                    width={ROBOT_SIZE}
                    height={ROBOT_SIZE}
                    rx="12"
                    fill={fill}
                    fillOpacity="0.9"
                    stroke="#FFFFFF"
                    strokeWidth="3.5"
                  />
                  {/* Heading Triangle */}
                  <polygon points={`0,${-half + 9} 12,-2 -12,-2`} fill="#FFFFFF" />
                  {/* Robot Label */}
                  <text
                    x="0"
                    y="17"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#FFFFFF"
                    fontSize="18"
                    fontWeight="700"
                    fontFamily="Inter, system-ui, sans-serif"
                  >
                    {item.label || `R${item.slot || 1}`}
                  </text>
                </g>
              );
            }

            if (item.type === 'waypoint') {
              const num = waypointNums.get(item.id) || 1;
              const fill = isEraseHover ? '#C2413B' : item.color || '#D97757';
              return (
                <g
                  key={item.id}
                  data-item-id={item.id}
                  opacity={opacity}
                  style={{ cursor: activeTool === 'select' ? 'grab' : undefined }}
                >
                  {isSelected && (
                    <circle
                      cx={item.x}
                      cy={item.y}
                      r="25"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="2.5"
                      strokeDasharray="5 4"
                    />
                  )}
                  <circle
                    cx={item.x}
                    cy={item.y}
                    r="18"
                    fill={fill}
                    stroke="#FFFFFF"
                    strokeWidth="3"
                  />
                  <text
                    x={item.x}
                    y={item.y + 0.5}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#FFFFFF"
                    fontSize="16"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, ui-monospace, monospace"
                  >
                    {num}
                  </text>
                </g>
              );
            }

            if (item.type === 'text') {
              // Hide original pill while editing that exact text inline
              if (editingText?.mode === 'edit' && editingText.id === item.id) {
                return null;
              }
              const fontSize = item.fontSize || 20;
              const metrics = estimateTextMetrics(item.text, fontSize);
              const color = isEraseHover ? '#C2413B' : item.color || '#D97757';
              const dotR = Math.max(4, Math.round(fontSize * 0.22));
              const pillX = item.x - metrics.width / 2;
              const pillY = item.y - metrics.height / 2;
              return (
                <g
                  key={item.id}
                  data-item-id={item.id}
                  opacity={opacity}
                  style={{ cursor: activeTool === 'select' ? 'grab' : 'text' }}
                >
                  {isSelected && (
                    <rect
                      x={pillX - 5}
                      y={pillY - 5}
                      width={metrics.width + 10}
                      height={metrics.height + 10}
                      rx="14"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="2.5"
                      strokeDasharray="5 4"
                    />
                  )}
                  <rect
                    x={pillX}
                    y={pillY}
                    width={metrics.width}
                    height={metrics.height}
                    rx="10"
                    fill="rgba(250, 249, 245, 0.96)"
                    stroke={color}
                    strokeWidth="2.5"
                  />
                  <circle cx={pillX + metrics.padX + dotR} cy={item.y} r={dotR} fill={color} />
                  <text
                    x={pillX + metrics.padX + dotR * 2 + Math.round(fontSize * 0.42)}
                    y={item.y + 0.5}
                    textAnchor="start"
                    dominantBaseline="middle"
                    fill="#191817"
                    fontSize={fontSize}
                    fontWeight="600"
                    fontFamily="Inter, system-ui, sans-serif"
                  >
                    {item.text}
                  </text>
                </g>
              );
            }

            return null;
          })}

          {/* Live Freehand Preview */}
          {draftPath && draftPath.points.length >= 2 && (
            <path
              d={pointsToSvgPath(draftPath.points)}
              fill="none"
              stroke={draftPath.color}
              strokeWidth={draftPath.width}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.85}
              pointerEvents="none"
            />
          )}

          {/* Live Arrow Preview */}
          {draftArrow && (() => {
            const len = Math.hypot(draftArrow.x2 - draftArrow.x1, draftArrow.y2 - draftArrow.y1);
            if (len < 6) return null;
            const geo = getArrowGeometry(draftArrow);
            return (
              <g opacity={0.85} pointerEvents="none">
                <line
                  x1={draftArrow.x1}
                  y1={draftArrow.y1}
                  x2={geo.shaftEndX}
                  y2={geo.shaftEndY}
                  stroke={draftArrow.color}
                  strokeWidth={draftArrow.width}
                  strokeLinecap="round"
                />
                <polygon points={geo.headPoints} fill={draftArrow.color} />
              </g>
            );
          })()}

          {/* Selection Manipulation Handles (Rendered on Top) */}
          {selectedItem?.type === 'robot' && (() => {
            const handle = getRobotRotateHandlePos(selectedItem);
            return (
              <g className="cursor-grab">
                <line
                  x1={selectedItem.x}
                  y1={selectedItem.y}
                  x2={handle.x}
                  y2={handle.y}
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                  strokeDasharray="4 3"
                  pointerEvents="none"
                />
                <circle
                  cx={handle.x}
                  cy={handle.y}
                  r="11"
                  fill="#FAF9F5"
                  stroke={selectedItem.color || '#D97757'}
                  strokeWidth="3"
                />
                <circle
                  cx={handle.x}
                  cy={handle.y}
                  r="3.5"
                  fill={selectedItem.color || '#D97757'}
                  pointerEvents="none"
                />
              </g>
            );
          })()}

          {selectedItem?.type === 'arrow' && (
            <g>
              <circle
                cx={selectedItem.x1}
                cy={selectedItem.y1}
                r="10"
                fill="#FAF9F5"
                stroke={selectedItem.color || '#D97757'}
                strokeWidth="3"
                className="cursor-move"
              />
              <circle
                cx={selectedItem.x2}
                cy={selectedItem.y2}
                r="10"
                fill="#FAF9F5"
                stroke={selectedItem.color || '#D97757'}
                strokeWidth="3"
                className="cursor-move"
              />
            </g>
          )}
        </svg>

        {/* Inline On-Field Text Editor (NO modal popup!) */}
        {editingText && inlineEditorStyle && (
          <input
            ref={textInputRef}
            type="text"
            value={editingText.value}
            onChange={(e) => setEditingText((prev) => (prev ? { ...prev, value: e.target.value } : null))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitInlineText();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelInlineText();
              }
            }}
            onBlur={commitInlineText}
            placeholder={isVi ? 'Nhập ghi chú...' : 'Type note...'}
            style={{
              left: `${inlineEditorStyle.left}px`,
              top: `${inlineEditorStyle.top}px`,
              fontSize: `${inlineEditorStyle.fontSize}px`,
              borderColor: editingText.color || '#D97757',
              transform: 'translate(-50%, -50%)',
            }}
            className="absolute z-30 min-w-[140px] max-w-[280px] px-3 py-1 rounded-xl bg-[#FAF9F5] text-[#191817] font-semibold border-2 shadow-xl focus:outline-none placeholder:text-[#6B665E]"
          />
        )}

        {/* Quiet Bottom Hint + Quick R1/R2 Chips */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
          <div className="px-2.5 py-1 rounded-full bg-warm-surface/90 backdrop-blur-sm border border-warm-border text-[11px] text-warm-muted truncate max-w-[75%]">
            {toolHint}
          </div>

          <div className="flex items-center gap-1 pointer-events-auto shrink-0">
            <button
              type="button"
              onClick={() => handleQuickRobotSlot(1)}
              className={`px-2 py-1 rounded-full text-[11px] font-mono font-semibold border transition-colors ${
                hasR1
                  ? 'bg-[#D97757] text-white border-[#D97757]'
                  : 'bg-warm-surface/95 text-warm-ink border-warm-border hover:border-[#D97757]'
              }`}
              title={isVi ? 'Đặt / chọn Robot 1' : 'Place / select Robot 1'}
            >
              {hasR1 ? 'R1' : '+R1'}
            </button>
            <button
              type="button"
              onClick={() => handleQuickRobotSlot(2)}
              className={`px-2 py-1 rounded-full text-[11px] font-mono font-semibold border transition-colors ${
                hasR2
                  ? 'bg-[#3B6EA5] text-white border-[#3B6EA5]'
                  : 'bg-warm-surface/95 text-warm-ink border-warm-border hover:border-[#3B6EA5]'
              }`}
              title={isVi ? 'Đặt / chọn Robot 2' : 'Place / select Robot 2'}
            >
              {hasR2 ? 'R2' : '+R2'}
            </button>
          </div>
        </div>
      </div>

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-warm-surface text-warm-ink border border-warm-border shadow-xl text-xs font-medium">
          <Check className="w-3.5 h-3.5 text-terra-text" />
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast('')}
            className="text-warm-muted hover:text-warm-ink ml-1"
            aria-label="Close"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}

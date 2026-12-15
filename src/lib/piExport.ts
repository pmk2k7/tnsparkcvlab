import type * as Blockly from "blockly";

type Ctx = { lines: string[]; indent: number; imports: Set<string> };

function emit(ctx: Ctx, line: string) {
  ctx.lines.push("    ".repeat(ctx.indent) + line);
}

function num(block: Blockly.Block, name: string, fallback: number) {
  const v = Number(block.getFieldValue(name));
  return Number.isFinite(v) ? v : fallback;
}
function str(block: Blockly.Block, name: string, fallback = "") {
  const v = block.getFieldValue(name);
  return v == null ? fallback : String(v);
}

function walkChain(block: Blockly.Block | null, ctx: Ctx) {
  let b = block;
  while (b) {
    emitBlock(b, ctx);
    b = b.getNextBlock();
  }
}

function emitBlock(block: Blockly.Block, ctx: Ctx) {
  switch (block.type) {
    case "event_when_start":
      emit(ctx, "# when start");
      return;
    case "event_forever":
    case "control_forever": {
      emit(ctx, "while True:");
      ctx.indent++;
      const inner = block.getInputTargetBlock("DO") || block.getInputTargetBlock("SUBSTACK");
      if (inner) walkChain(inner, ctx); else emit(ctx, "time.sleep(0.01)");
      ctx.indent--;
      ctx.imports.add("import time");
      return;
    }
    case "control_wait": {
      const s = num(block, "DURATION", 1);
      ctx.imports.add("import time");
      emit(ctx, `time.sleep(${s})`);
      return;
    }
    case "media_camera": {
      ctx.imports.add("import cv2");
      emit(ctx, "# camera frame (Pi: Picamera2, fallback: USB/OpenCV camera)");
      emit(ctx, "if picam2 is not None:");
      ctx.indent++; emit(ctx, "frame = picam2.capture_array()"); emit(ctx, "if frame is not None and len(frame.shape) == 3 and frame.shape[2] == 4:"); ctx.indent++; emit(ctx, "frame = cv2.cvtColor(frame, cv2.COLOR_RGBA2BGR)"); ctx.indent--; ctx.indent--;
      emit(ctx, "else:");
      ctx.indent++; emit(ctx, "ok, frame = cap.read()"); emit(ctx, "if not ok:"); ctx.indent++; emit(ctx, "print('Camera frame not available')"); emit(ctx, "time.sleep(0.1)"); emit(ctx, "continue"); ctx.indent--; ctx.indent--;
      return;
    }
    case "media_load_image": {
      ctx.imports.add("import cv2");
      const src = str(block, "SRC", "image.jpg");
      emit(ctx, `frame = cv2.imread(${JSON.stringify(src)})  # TODO: set real image path on Pi`);
      emit(ctx, "if frame is None:");
      ctx.indent++; emit(ctx, `raise RuntimeError('Image not found: ' + ${JSON.stringify(src)})`); ctx.indent--;
      return;
    }
    case "img_grayscale":
      ctx.imports.add("import cv2");
      emit(ctx, "gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)");
      emit(ctx, "frame = cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR)");
      return;
    case "img_blur": {
      ctx.imports.add("import cv2");
      const k = Math.max(1, Math.round(num(block, "SIZE", 5)));
      const kk = k % 2 === 0 ? k + 1 : k;
      emit(ctx, `frame = cv2.GaussianBlur(frame, (${kk}, ${kk}), 0)`);
      return;
    }
    case "seg_threshold": {
      ctx.imports.add("import cv2");
      const t = Math.max(0, Math.min(255, Math.round(num(block, "THRESH", 128))));
      emit(ctx, "gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)");
      emit(ctx, `_, mask = cv2.threshold(gray, ${t}, 255, cv2.THRESH_BINARY)`);
      emit(ctx, "frame = cv2.cvtColor(mask, cv2.COLOR_GRAY2BGR)");
      return;
    }
    case "seg_color_mask": {
      ctx.imports.add("import cv2");
      ctx.imports.add("import numpy as np");
      const color = str(block, "COLOR", "green").toLowerCase();
      const tol = Math.max(1, Math.round(num(block, "TOL", 35)));
      emit(ctx, "hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)");
      if (color === "red") {
        emit(ctx, `lower1 = np.array([0, 60, 40]); upper1 = np.array([${Math.min(20, Math.max(5, tol))}, 255, 255])`);
        emit(ctx, `lower2 = np.array([${Math.max(160, 179 - tol)}, 60, 40]); upper2 = np.array([179, 255, 255])`);
        emit(ctx, "mask = cv2.bitwise_or(cv2.inRange(hsv, lower1, upper1), cv2.inRange(hsv, lower2, upper2))");
      } else {
        const centers: Record<string, number> = { green: 60, blue: 110, yellow: 25 };
        const c = centers[color] ?? 60;
        emit(ctx, `lower = np.array([${Math.max(0, c - tol)}, 40, 40])`);
        emit(ctx, `upper = np.array([${Math.min(179, c + tol)}, 255, 255])`);
        emit(ctx, "mask = cv2.inRange(hsv, lower, upper)");
      }
      emit(ctx, "frame = cv2.bitwise_and(frame, frame, mask=mask)");
      return;
    }
    case "img_edge": {
      ctx.imports.add("import cv2");
      const k = str(block, "KERNEL", "canny");
      const t1 = Math.round(num(block, "T1", 50));
      const t2 = Math.round(num(block, "T2", 150));
      emit(ctx, "gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)");
      if (k === "canny") emit(ctx, `edges = cv2.Canny(gray, ${t1}, ${t2})`);
      else if (k === "laplacian") emit(ctx, "edges = cv2.convertScaleAbs(cv2.Laplacian(gray, cv2.CV_64F))");
      else emit(ctx, `edges = cv2.convertScaleAbs(cv2.Sobel(gray, cv2.CV_64F, 1, 1, ksize=3))  # ${k}`);
      emit(ctx, "frame = cv2.cvtColor(edges, cv2.COLOR_GRAY2BGR)");
      return;
    }
    case "seg_morphology": {
      ctx.imports.add("import cv2");
      ctx.imports.add("import numpy as np");
      const op = str(block, "OP", "open");
      const iters = Math.max(1, Math.round(num(block, "ITERS", 1)));
      const size = Math.max(1, Math.round(num(block, "SIZE", 3)));
      emit(ctx, `kernel = np.ones((${size}, ${size}), np.uint8)`);
      const mop = op === "close" ? "cv2.MORPH_CLOSE" : "cv2.MORPH_OPEN";
      emit(ctx, `frame = cv2.morphologyEx(frame, ${mop}, kernel, iterations=${iters})`);
      return;
    }
    case "spots_find": {
      ctx.imports.add("import cv2");
      const minA = num(block, "MINAREA", 0.2);
      emit(ctx, "gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)");
      emit(ctx, "_, bw = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)");
      emit(ctx, "contours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)");
      emit(ctx, "detections = []");
      emit(ctx, "h, w = frame.shape[:2]");
      emit(ctx, `min_area = (h * w) * (${minA} / 100.0)`);
      emit(ctx, "for c in contours:");
      ctx.indent++;
      emit(ctx, "if cv2.contourArea(c) < min_area:");
      ctx.indent++; emit(ctx, "continue"); ctx.indent--;
      emit(ctx, "x, y, ww, hh = cv2.boundingRect(c)");
      emit(ctx, "detections.append({'label': 'region', 'confidence': 1.0, 'x': x, 'y': y, 'w': ww, 'h': hh})");
      emit(ctx, "cv2.rectangle(frame, (x, y), (x + ww, y + hh), (0, 255, 0), 2)");
      ctx.indent--;
      return;
    }
    case "object_load": {
      ctx.imports.add("from ultralytics import YOLO");
      const kind = str(block, "KIND", "coco");
      const url = str(block, "URL", "");
      if (kind === "tfjs" || kind === "custom") {
        emit(ctx, `model = YOLO(${JSON.stringify(url || "best.pt")})  # TODO: use local .pt/.onnx path on Pi`);
      } else {
        emit(ctx, "model = YOLO('yolov8n.pt')  # COCO pretrained (downloads on first run)");
      }
      return;
    }
    case "object_detect": {
      ctx.imports.add("import cv2");
      const label = str(block, "LABEL", "any");
      const conf = num(block, "VALUE", 0.35);
      emit(ctx, "detections = []");
      emit(ctx, "if model is None:");
      ctx.indent++; emit(ctx, "print('Model not loaded')"); ctx.indent--;
      emit(ctx, "else:");
      ctx.indent++;
      emit(ctx, `results = model.predict(frame, conf=${conf}, verbose=False)`);
      emit(ctx, "for r in results:");
      ctx.indent++;
      emit(ctx, "for b in r.boxes:");
      ctx.indent++;
      emit(ctx, "cls = int(b.cls[0]); confv = float(b.conf[0])");
      emit(ctx, "name = r.names.get(cls, str(cls))");
      if (label && label !== "any") {
        emit(ctx, `if name != ${JSON.stringify(label)}:`);
        ctx.indent++; emit(ctx, "continue"); ctx.indent--;
      }
      emit(ctx, "x1, y1, x2, y2 = map(int, b.xyxy[0].tolist())");
      emit(ctx, "detections.append({'label': name, 'confidence': confv, 'x': x1, 'y': y1, 'w': x2-x1, 'h': y2-y1})");
      emit(ctx, "cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 255, 0), 2)");
      emit(ctx, "cv2.putText(frame, f'{name} {confv:.0%}', (x1, max(20, y1 - 8)), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0,255,0), 2)");
      ctx.indent--; ctx.indent--; ctx.indent--;
      return;
    }
    case "display_text":
    case "display_value": {
      ctx.imports.add("import cv2");
      emit(ctx, "text = str(len(detections)) if 'detections' in locals() else 'ok'");
      emit(ctx, "cv2.putText(frame, text, (12, 36), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255,255,255), 2)");
      emit(ctx, "print('value:', text)");
      return;
    }
    default:
      emit(ctx, `# TODO: unsupported block '${block.type}' (add manually for your hardware)`);
      return;
  }
}

export function exportRaspberryPiPython(workspace: Blockly.WorkspaceSvg): string {
  const ctx: Ctx = { lines: [], indent: 1, imports: new Set(["import time", "import cv2"]) };
  const tops = workspace.getTopBlocks(true);
  if (tops.length === 0) {
    emit(ctx, "# No blocks found. Add blocks, then export again.");
    emit(ctx, "pass");
  } else {
    for (const top of tops) walkChain(top, ctx);
  }

  const header: string[] = [];
  header.push("# Generated from TN SPARK CV Lab blocks (Raspberry Pi / Python)");
  header.push("# Review TODOs, then run: python3 main.py");
  header.push("# Install: pip install opencv-python numpy ultralytics picamera2");
  header.push("");
  for (const im of Array.from(ctx.imports)) header.push(im);
  header.push("");
  header.push("picam2 = None");
  header.push("cap = None");
  header.push("try:");
  header.push("    from picamera2 import Picamera2");
  header.push("    picam2 = Picamera2()");
  header.push("    picam2.configure(picam2.create_preview_configuration(main={'size': (1280, 720)}))");
  header.push("    picam2.start()");
  header.push("    time.sleep(0.5)");
  header.push("except Exception:");
  header.push("    picam2 = None");
  header.push("    try:");
  header.push("        cap = cv2.VideoCapture(0)");
  header.push("    except Exception:");
  header.push("        cap = None");
  header.push("");
  header.push("frame = None");
  header.push("detections = []");
  header.push("model = None");
  header.push("");
  header.push("try:");
  const footer = [
    "except KeyboardInterrupt:",
    "    pass",
    "finally:",
    "    if cap is not None:",
    "        cap.release()",
    "    try:",
    "        cv2.destroyAllWindows()",
    "    except Exception:",
    "        pass",
    "    if picam2 is not None:",
    "        try:",
    "            picam2.stop()",
    "        except Exception:",
    "            pass",
    "",
  ];
  return [...header, ...ctx.lines, ...footer].join("\n");
}

# TNSPARK CVLAB v2 — Automated Technical Audit Report

**Date:** 2026-12-18  
**Project:** TNSPARK-CVLAB v2 (`D:\antigravity projects\TNSPARK-CVLAB v2`)  
**Audit type:** Source-code static audit + block/handler mapping + targeted runtime-logic inspection

> குறிப்பு: இது code-level audit. Real device/browser matrix (பல Android/iOS/desktop combinations) runtime performance test அல்ல.

## Audit Scope
கீழ்க்கண்ட கேள்விகளுக்கு source code அடிப்படையில் பதில்/ஆதாரம் சரிபார்க்கப்பட்டது:

1. ஒவ்வொரு Blockly Block-க்கும் உண்மையான Execution உள்ளதா?
2. Block இணைப்புகளில் பிழைகள் உள்ளனவா?
3. ஒவ்வொரு Detection Function-ம் சரியாக வேலை செய்கிறதா?
4. Memory Leak உள்ளதா?
5. Camera Stop / Restart சரியாக உள்ளதா?
6. ஒரே நேரத்தில் பல Model-கள் இயங்கும்போது பிரச்சினை வருகிறதா?
7. Mobile மற்றும் Desktop இரண்டிலும் ஒரே முடிவு கிடைக்கிறதா?
8. தவறான உள்ளீடுகளைக் கொடுத்தால் மென்பொருள் Crash ஆகிறதா?

**முக்கிய files:** `src/lib/blocks.ts`, `src/lib/executor.ts`, `src/lib/toolbox.ts`, `src/lib/stage.ts`, `src/lib/detector.ts`, `src/lib/tm.ts`, `src/lib/spots.ts`, `src/lib/roiTracker.ts`, `src/lib/humanbody.ts`, `src/lib/counter.ts`, `src/lib/samples.ts`, `src/App.tsx`.

---

## 1) ஒவ்வொரு Blockly Block-க்கும் உண்மையான Execution உள்ளதா?
**Status:** ✅ Mostly PASS (notes உள்ளன)

### Evidence
- Init-style block definitions (`init()`): **121**.
- Executor handlers: `executeBlock()` cases **104**, `evaluate()` cases **67**.
- 121 init-style definitions-க்கும் execute/evaluate handler mapping கிடைத்தது (**NO_HANDLER = 0**).
- Static JSON blocks (`event_when_start`, `control_wait/repeat/forever/stop_all`, `math_number`, `image_*`, `seg_*` etc.) `blocks.ts`-ல் உள்ளன; executor-ல் தொடர்புடைய cases உள்ளன.
- Unknown block type-க்கு default warning log: `Unknown block ...`.

### Notes
- சில legacy/duplicate definitions toolbox-ல் expose ஆகவில்லை (63 defs not in toolbox). இது functional crash அல்ல; ஆனால் dead surface area.
- சில handlers input/model இல்லாத போது warn செய்து safe-ஆக break ஆகும் (expected behavior).

---

## 2) Block இணைப்புகளில் பிழைகள் உள்ளனவா?
**Status:** ⚠️ Partial PASS (logic wiring risks)

### Evidence
- Blocks பொதுவாக typed inputs/statements/fields பயன்படுத்துகின்றன.
- Executor-ல் null/guard checks உள்ளன (`getInputTargetBlock`, evaluate null return, numeric fallback).
- Unknown block default warning உள்ளது.

### Risks
- சில statement/value connections broad typed (`null`/generic) ஆக இருக்கலாம்; Blockly connect ஆகும் ஆனால் logic தவறாக இருக்கலாம்.
- User block order தவறு (உதா: `count zone` video-க்கு பிறகு) run logic-ஐ பாதிக்கும். இது connection crash அல்ல; usage/order issue.

---

## 3) ஒவ்வொரு Detection Function-ம் சரியாக வேலை செய்கிறதா?
**Status:** ⚠️ Conditional PASS

### Evidence
- **Object detection:** `detector.ts` model load/predict/box mapping/crop/classify pipeline உள்ளது. TFJS path-ல் `tf.tidy()` + dispose பயன்படுத்தப்பட்டுள்ளது.
- **Classifier (TM):** `tm.ts` predict + smoothing/threshold.
- **Spots/regions:** `spots.ts` modes `spots/dark/bright/blobs`.
- **ROI/manual box/counter:** `roiTracker.ts`, `boxes.ts`, `counter.ts`.
- **Human body:** `hb_*` analyze/value/point/draw handlers உள்ளன.

### Constraints / Issues
- COCO-SSD fixed labels; custom conveyor objects detect ஆகாம இருக்கலாம்.
- Crossing counter detection quality-ஐ சார்ந்தது; nearest-centroid matching பயன்படுத்துகிறது (100% tracking guarantee இல்லை).
- Live detection throttle ~250ms; வேகமான objects miss ஆகலாம்.
- Recent fix: live video/camera object-detect path-ல் crossing counter update சேர்க்கப்பட்டது (commit `ecbe2d5`).

---

## 4) Memory Leak உள்ளதா?
**Status:** ⚠️ Needs improvement

### Good
- Upload blob URLs replace ஆகும்போது `URL.revokeObjectURL()` செய்யப்படுகிறது (`samples.ts`).
- Detector TFJS tensors tidy/dispose patterns உள்ளன (`detector.ts`).
- Camera tracks stop function உள்ளது (`stopCameraStream()`).

### Risks
- `startCameraStream()` / `startSimulatedCameraStream()` புதிய interval தொடங்கும் முன் old interval explicit guard/clear pattern பலம் குறைவு (repeat start edge case).
- Interval callback async; re-entry lock இல்லை. Processing delay ஆனால் overlap ஆகலாம்.
- `stopCameraStream()` tracks/interval clear செய்கிறது; video element pause/srcObject cleanup எல்லா paths-லும் முழுமையாக இல்லை.
- Abort listeners per start add ஆகின்றன (run-scoped, small risk).
- Long live runs + model inference = browser memory/GC pressure (mobile-ல் அதிகம்).

---

## 5) Camera Stop / Restart சரியாக உள்ளதா?
**Status:** ⚠️ Partial PASS

### Good
- Camera ON முன் existing stream stop செய்யப்படுகிறது.
- OFF-ல் `stopCameraStream()` + `stage.clear()`.
- Camera unavailable என்றால் simulated fallback உள்ளது.

### Risks
- Interval overlap/restart race guard இல்லை.
- Track stop `this.cameraStream`-ஐ 기반மாக செய்கிறது; element lifecycle முழு cleanup இல்லை.
- Async frame processing overlap இருந்தால் stale frame updates சாத்தியம்.

---

## 6) ஒரே நேரத்தில் பல Model-கள் இயங்கும்போது பிரச்சினை வருகிறதா?
**Status:** ⚠️ Conditional PASS

### Evidence
- `detectorState` (object detector) மற்றும் `modelState` (classifier) தனி states.
- Live path-ல் detect பிறகு classify sequential `await` ஆகிறது (parallel tensor race குறைவு).

### Risks
- ஒரே TFJS runtime-ல் multiple models memory/CPU/GPU load அதிகரிக்கும்.
- Mobile/low-end devices-ல் lag/FPS drop/heat/OOM risk.
- Explicit model mutex/priority/cancellation policy இல்லை.

---

## 7) Mobile மற்றும் Desktop இரண்டிலும் ஒரே முடிவு கிடைக்கிறதா?
**Status:** ✅ Mostly PASS (performance/timing difference possible)

### Evidence
- Mobile responsive changes CSS/layout மட்டும் (`<=900px` tabs/bottom sheet); desktop layout preserved.
- Execution logic shared (same JS code path).

### Caveat
- Device GPU/WebGL backend, camera FPS, model speed, memory limits வேறுபடும்.
- அதனால் timing/latency வேறுபடும்; அதே input + same model என்றால் logical result பொதுவாக ஒரே மாதிரி இருக்கும்.

---

## 8) தவறான உள்ளீடுகளைக் கொடுத்தால் மென்பொருள் Crash ஆகிறதா?
**Status:** ⚠️ Partial PASS

### Good Guards
- Numeric fallback/clamp (`numberField`, Math.max/min).
- Missing model/image/camera checks + warn/error logs.
- Camera error handling (`NotAllowedError`, `NotFoundError`, `SecurityError`).
- Blob URL revoke on replace.

### Risks
- External URL/model fetch/JSON parse சில paths-ல் failure possible (பல இடங்களில் catch உள்ளது; uniform hardening இல்லை).
- பெரிய/invalid media/model files browser memory/performance failure ஏற்படுத்தலாம்.
- Async overlap + low memory = freeze/lag.

---

## Priority Fix Recommendations
1. **High:** Camera/video interval re-entry guard + previous interval clear + single active stream owner.
2. **High:** Async frame-processing lock (`busy` flag) for live loops.
3. **Medium:** Model execution mutex/queue (detect/classify/humanbody), mobile-safe throttling.
4. **Medium:** Resource cleanup hardening (video pause/srcObject reset, object URL revoke on clear-all paths).
5. **Low:** Legacy unused block definitions cleanup / toolbox alignment audit.

## Overall Verdict
- **Block execution coverage:** Good (handlers mapped; default unknown warning exists).
- **Main operational risks:** live async overlap, resource lifecycle cleanup, multi-model performance on mobile.
- **Safety:**多数 guarded, but not fully crash-proof under bad inputs/device limits.

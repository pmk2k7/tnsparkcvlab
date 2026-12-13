# பாடத்திட்ட–ஆப் இணைப்பு அறிக்கை (TNSPARK Tamil Nadu Class XI — Artificial Intelligence — Computer Vision)

இ அறிக்கை TNSPARK வெப் ஆப்ட் (TN SPARK CV Lab) மற்றும் இணையதளத்தில் கிடைத்த "TNSPARK Tamil Nadu Class XI — Artificial Intelligence — Computer Vision for 11th" புத்தகத்தின் Unit 3 (Computer Vision and Image Processing) PDF பாடத்திட்டத்தின் ஒவ்வொரு கூற்றுக்கும் ஆபின் பிளாக்குகளுடனான இணைப்பைக் காண்பது.

## 1. இலக்கு PDF

- பாதை: `C:\Users\BusyBoy\Desktop\??.pdf` (41 பேஜ்)
- தலைப்பு: TNSPARK Tamil Nadu Class XI — Artificial Intelligence — COMPUTER VISION FOR 11TH
- துணைத் தலைப்பு: Unit 3: Computer Vision and Image Processing — Textbook & Interactive Lab Manual
- கட்டமை:
  - Unit objectives / Unit competencies
  - Chapter 3.1 — Fundamentals of Computer Vision, Digital Images and Pixels (கூற்று 3.1.1–3.1.13)
  - Chapter 3.2 — Visual Intelligence: Exploring Image Segmentation, Features and Pose Estimation (கூற்று 3.2.1–3.2.13)
  - Chapter 3.3 — Object Detection, Counting, Tracking (கூற்று 3.3.1–3.3.11)
  - Lab Activities: Chapter 3.1-இல் Activity 1–4; Chapter 3.2-இல் Activity 1; Chapter 3.3-இல் Activity 1–4 (+ Live Camera விரிவு)

குறிப்பு: Desktop-இல் உள்ள மற்ற PDF கள் (classplan.pdf, program7days.pdf, lession11-12 12D.pdf, nootbookLM.pdf, 2laks chit.pdf) இந்த பாடத்திட்டத்திற்கு எதிரானவை; இந்த அறிக்கை `??.pdf`-ஐ நோக்கி எழுதப்பட்டது.

## 2. ஆப்-இல் முக்கிய பிளாக் / செயல்முறை

பெட்டை வரிசை (toolbox): Events, Control, Show, Media, Image Processing, Segmentation, Human, Classify, Object.

- **Events**: `when ▶ clicked`
- **Control**: `wait N seconds`, `repeat N`, `forever`, `if / if else`, `wait until`, `repeat until`, `stop all`; கூடுதல்: `condition`, `>`, `>=`, `<`, `<=`, `=` comparison, `and`, `or`, `not`, `log value`
- **Show**: variable blocks, `show <value>`, `draw box / line / circle`, `clear drawings`, alert blocks
- **Media**: `camera on/off`, `load image`, `camera` (webcam snapshot), `video`, `video camera` (live stream)
- **Image Processing**: `set RGB R G B`, `grayscale`, `threshold at n`, `edge detect`, `invert`, `make transparent`, plus HSV, LAB, false color, compare, profile, histogram, histogram equalize
- **Segmentation**: `chroma key`, `blur`, `erode`, `dilate`, `morphology` (open/close), `remove small`, `contour detect`, `alpha`, `color mask`
- **Human**: `analyze [pose / hand / face]`, `value`, `point [x/y of ...]`, `remember face` / `clear remembered face`, `show finger count`
- **Classify**: `load classifier [URL]`, `classify image threshold [0.70] smooth [5]`, `class [label / confidence]`
- **Object**: `Train YOLO` (பயன்பாடு), `object load [COCO-SSD / Custom TFJS / URL]`, `detect objects confidence [0.35] boxes [on]`, `object [count / list / types / label / x / y / width / height / confidence / colour / signal / found?] of [label]`, `crop object [label]`, `spots_find` (find regions … min size % [0.3] boxes [on]), `spots_value` (region count / area %)

நிறுத்தக்/பயன்பாட்டு தரவுகள்: built-in samples (`public/samples/*.svg` — 8 படங்கள்), Browse gallery (`public/sample_image/`: Leaf — Apple 1–5, டம்ளா, வெண்ணெய், etc.; Rice; xray; traficsign — red/green/yellow_sign.png; video — trafic_signal.mp4), models (`public/models/`: Plant-Disease-Detector — classifier, 38 classes; rice — detector, 8 classes; weather — classifier, 4; xray — classifier, 2). Built-in detector: COCO-SSD (80 classes, traffic light, person, car, ...).

## 3. பாடம் வரிசை + இணைப்பு

### Chapter 3.1 — Fundamentals of Computer Vision, Digital Images and Pixels

| PDF கூறு | ஆப் செயல்முறை | நிலை | குறிப்பு |
|---|---|---|---|
| 3.1.1 Story Hook: The Robot That Opened Its Eyes | கதையாக மட்டும் (story) | ℹ | பிளாக் தேவை இல்லை |
| 3.1.2 Definition of Computer Vision | `load image` → Run; Pixel Inspector | ⚠ | கருத்து; "கண்ணால் பார்ப்பது" என்பதற்கு image + Run போதும் |
| 3.1.3 Human Vision vs Computer Vision | Pixel Inspector, set RGB, grayscale, threshold | ⚠ | மனித vs கணி ஒப்பீடு பகுப்பாய்வு மட்டுமே |
| 3.1.5 Binary Image (Black and White) | `threshold at n`, `invert`, `make transparent` | ✓ | threshold போன்றது புல்லட்/வெள்ளை மாற்று |
| 3.1.6 Grayscale Image | `grayscale`, brightness/contrast | ✓ | |
| 3.1.7 RGB Image (Color) | `set RGB R G B`, `image_rgb` (set RGB) | ✓ | Colour chart sample |
| 3.1.8 What is a Pixel? | Pixel Inspector (hover → hex/RGB) | ⚠ | பிக்சல் எழுத்துப்படுத்தல் இல்லை |
| 3.1.9 The Pixel Matrix | Pixel Inspector, coordinates | ⚠ | மாத்திரை (matrix) காட்சி இல்லை |
| 3.1.10 Pixel Values & Color Channels | set RGB, image_rgb, HSV, LAB | ⚠ | ஒவ்வொரு பிக்சலுக்கும் R/G/B செய்யும் விதம் இல்லை |
| 3.1.11 Image Resolution & Quality | — | ✗ | அளவு/தரவு கட்டுப்பாடு இல்லை |
| 3.1.12 Why Is Image Preprocessing Necessary | — | ℹ | கருத்து |
| 3.1.13 Image Preprocessing Techniques (cropping, rotating, resizing, noise reduction, thresholding, erode, dilate) | `blur` (noise), `threshold at n` (binary/otsu), `erode`, `dilate` | ⚠ | noise/threshold/erode/dilate ✓; crop/rotate/resize இல்லை |
| 3.1.13 (Where Applied) | — | ✗ | |

Lab Activities — Chapter 3.1:

| Activity | PDF steps | ஆப் mapping | நிலை | குறிப்பு |
|---|---|---|---|---|
| Activity 1: Human Vision vs CV using Everyday Objects | webcam + online object detection tool; place objects; observe bounding boxes | `camera` (simulated if no webcam) + `object load COCO-SSD` + `detect objects` | ⚠ | வெளிநிர்வரிய ஆப்ட் இதில் நிரல்படுத்தப்பட்டுள்ளது; COCO-SSD (80 classes) பயன்படுத்தலாம் |
| Activity 2: Exploring Binary, Grayscale, RGB via simulator tabs (Colour Changer, Brightness Explorer, Object Separator, Pixel Lab) | set face/mouth colour; brightness slider; threshold slider; pixel grids | `set RGB R G B`, brightness/contrast, `threshold at n`, Pixel Inspector | ⚠ | செயல்பாடுகள் பொருந்துகின்றன; Pixel Lab பகுப்பாய்வு மட்டுமே |
| Activity 3: Understanding Pixels via Pixel Lab (binary smiley 0/1, colour smiley RGB) | tick Show 0/1; click pixel boxes; set sliders per pixel | Pixel Inspector, set RGB, threshold | ⚠ | பிக்சல் எழுத்துப்படுத்தல் இல்லை |
| Activity 4: Image Preprocessing via Preprocess tab (load image, noise removal median, threshold, dilate/erode, crop/rotate/resize/flip/auto fix, objects found count) | load image; tick noise removal; threshold; dilate/erode; crop/rotate/resize/flip | `load image`, `blur`, `threshold at n`, `dilate`, `erode`, `spots_find` / `spots_value` | ⚠ | crop/rotate/resize/flip/auto fix இல்லை |

### Chapter 3.2 — Visual Intelligence: Exploring Image Segmentation, Features and Pose Estimation

| PDF கூறு | ஆப் செயல்முறை | நிலை | குறிப்பு |
|---|---|---|---|
| 3.2.1 Finding Clues in the Crowd | — | ℹ | கதை |
| 3.2.2 Image Segmentation (definition; fruits example) | `contour detect`, `color mask`, `morphology`, `remove small` | ⚠ | பிரிவுகளை அடையாளப்படுத்தும் தொழில்நுட்பம் பகுப்பாய்வு மட்டுமே |
| 3.2.3 Types of Image Segmentation (semantic, instance, panoptic) | `spots_find` (coloured spots / dark areas / bright areas), contour | ⚠ | மூன்று வகைகளின் பிரிவு இல்லை |
| 3.2.4 Where Image Segmentation Is Applied | — | ✗ | |
| 3.2.5 Color Detection (HSV conversion, thresholding, masking) | `image_hsv`, `threshold at n`, `color mask` | ✓ | Tolerance/range கட்டுப்பாடு உள்ளது |
| 3.2.6 Where Color Detection Is Applied | — | ✗ | |
| 3.2.7 Edge Detection (Sobel/Prewitt, Canny) | `edge detect` (sobel/prewitt/laplacian/canny) | ✓ |
| 3.2.8 Where Edge Detection Is Applied | — | ✗ | |
| 3.2.9 Corner Detection (Harris, Shi-Tomasi) | — | ✗ | கோணக் கண்டறிதல் பிளாக் இல்லை |
| 3.2.10 Where Corner Detection Is Applied | — | ✗ | |
| 3.2.11 Definition of Key point / Pose Estimation | `analyze [pose / hand / face]` | ⚠ | |
| 3.2.12 Types of Key point / Pose Estimation (human body pose 17–33, hand/finger 21, facial landmark 68–468, 2D vs 3D, top-down vs bottom-up) | `analyze [pose / hand / face]`, `point ... of ...` | ⚠ | hand 21 ✓, facial landmark 468 ✓ (MediaPipe), pose 17 (PDF 17–33), 2D மட்டுமே |
| 3.2.13 Where Key point / Pose Estimation Is Applied | Human blocks (pose/hand/face values) | ⚠ | பயன்பாடு பொதுவாக பொருந்தும் |

Lab Activity — Chapter 3.2:

| Activity | PDF steps | ஆப் mapping | நிலை | குறிப்பு |
|---|---|---|---|---|
| Activity 1: Color Detection & Feature Extraction (Image Processing tab; upload image; color detection with tolerance; edge detection threshold; corner detection quality; image segmentation or object detect) | upload image; color detection option; tolerance/range; edge detection threshold; corner detection quality; image segmentation / object detect | `load image`, `color mask`, `threshold at n`, `edge detect`, `spots_find`, `object load COCO-SSD` + `detect objects` | ⚠ | corner detection quality இல்லை |

### Chapter 3.3 — Object Detection, Counting, Tracking

| PDF கூறு | ஆப் செயல்முறை | நிலை | குறிப்பு |
|---|---|---|---|
| Why Factories Needed Automated Eyes | — | ℹ | கதை |
| 3.3.1 Definition of Object Detection (2 questions; bounding box; confidence) | `object load COCO-SSD`, `detect objects` | ✓ | |
| 3.3.2 Core Components (localization; classification; confidence score) | `object x / y / width / height of ...`, `object label of ...`, `object confidence of ...` | ✓ | |
| (Confidence threshold; IoU; TP/FP/FN) | `object confidence` value | ⚠ | IoU/TP/FP/FN இல்லை |
| 3.3.3 Types of Object Detection (generic; oriented; open-vocabulary; small/dense) | COCO-SSD (generic) | ⚠ | oriented/open-vocabulary/small-dense இல்லை |
| 3.3.4 Object Detection Techniques (classical sliding window/HOG/Haar, Viola-Jones; two-stage R-CNN family, Mask R-CNN; one-stage YOLO family, SSD, RetinaNet; transformer DETR, anchor-free) | COCO-SSD (one-stage), YOLO family via `Train YOLO` custom model | ⚠ | classical (HOG/Haar/Viola-Jones), two-stage (R-CNN family), transformer (DETR) இல்லை |
| 3.3.5 Where Object Detection Is Applied | any image/video | ⚠ | |
| 3.3.6 Object Counting (definition) | `object count of ...`, `region count` | ✓ | |
| 3.3.7 Types of Object Counting (detection-based; tracking & line-crossing; contour & blob; density estimation) | `object count`, `spots_find` (dark areas / bright areas), `seg_contour` | ⚠ | tracking/line-crossing (ID கணக்கீடு), density estimation இல்லை |
| 3.3.8 Where Object Counting Is Applied | — | ✗ | |
| 3.3.9 Object Tracking (track across frames) | — | ✗ | frame கணக்கீடு; ID டிராக்கிங் இல்லை |
| 3.3.10 Key Tracking Techniques (centroid/IoU, Kalman, SORT/DeepSORT, ByteTrack/BoT-SORT, correlation/Siamese) | — | ✗ | |
| 3.3.11 Where Object Tracking Is Applied | — | ✗ | |
| Limitations, Bias, and Ethics | — | ✗ | கற்பித்தல் உள்ளடக்கம் இல்லை |
| Pre-Trained Models (Google Teachable Machine steps) | `load classifier [URL]` (share link), `classify image`, `class [label / confidence]` | ✓ | 9 படிகள் பொருந்தும் |
| Custom-Trained Models | `Train YOLO`, `model load` (custom URL) | ✓ | |

Lab Activities — Chapter 3.3:

| Activity | PDF steps | ஆப் mapping | நிலை | குறிப்பு |
|---|---|---|---|---|
| Activity 1: Care for Plants and Nature (Leaf Disease Detection) | model load "Plant Disease Detector - 38 classes"; load image "Apple 2"; object confidence 0.35; detect objects; find disease spots min size 0.3; draw spot boxes | `model load` (Plant-Disease-Detector, 38 classes ✓), `load image` (Apple 2 / leaf images), `object confidence 0.35`, `detect objects`, `spots_find` (coloured spots, min size 0.3), spot boxes | ✓ | முழுமை; லீஃப் படங்கள் (Leaf folder) உள்ளன |
| Activity 2: Respect for Traffic Rules (Traffic Signal Detection) | object load COCO-SSD; object confidence 0.25; load image Red Sign; detect objects; draw boxes; show traffic signal of object with traffic light | `object load COCO-SSD`, `object confidence 0.25`, `load image` (red_sign.png ✓), `detect objects` (boxes on), `object signal` / traffic light | ✓ | முழுமை |
| Extension: Live Camera (Traffic Signal video frames) | upload/select video frame; detect objects on video frames; draw boxes; show traffic signal | `video` (trafic_signal.mp4 ✓), `object load COCO-SSD`, `detect objects`, `object signal` | ⚠ | frame rate கட்டுப்பாடு இல்லை |
| Activity 3: Social Responsibility in Healthcare (MRI Scan Detection) | model load "MRI Brain - 4 classes"; model threshold 0.7; load image "Brain MRIM 1"; predict from stage; object confidence 0.35; find disease spots min size 0.5; draw spot boxes; show object label | `model load` (MRI Brain model — பேக்கேஜ் இல்லை; custom URL போதும்), `model predict`, `load image` (Brain MRI — upload தேவை), `object confidence 0.35`, `spots_find` (min size 0.5), spot boxes, `object label` | ⚠/✗ | model + image இல்லை |
| Activity 4: Factory Conveyor Belt Inspection System | annotate sample images; train custom model via Train block; build automated conveyor belt inspection (detect items; classify OK/Defect) | `Train YOLO` (custom model), `object load` (Custom TFJS), `detect objects` on conveyor video (upload தேவை), classifier for OK/Defect | ⚠ | கன்வேய்டர் வீடியோ மற்றும் OK/Defect வகைப்பாடு தேவை |

## 4. முழு பாடங்கள் இணைக்கப்பட்டதா?

பதில்: **பெரும்பாலான கூறு-முதல் (concept-level) கூறுகள் இணைக்கப்பட்டுள்ளன; சில பகுப்பாய்வு/தரவு அடிப்படையிலான பகுதிகள் இணைக்க தயார்படுத்த வேண்டும்.**

விளக்கம்:

- இணைக்கப்பட்டவை (✓): Binary/Grayscale/RGB வகைகள், threshold, grayscale, edge detect (Sobel/Prewitt/Laplacian/Canny), blur, erode, dilate, HSV / color mask, object detection (COCO-SSD), object counting (count), leaf disease model (38 classes), traffic signal (COCO-SSD + red_sign.png), Teachable Machine (load classifier), Train YOLO (custom model).
- பகுப்பாய்வு (⚠): pixel inspector, human/pose/hand/facial landmarks, color/edge/segmentation செயல்பாடுகள், Activity 1–4 (சில steps இல்லை), MRI செயல்பாடு (model/image இல்லை), conveyor belt (வீடியோ இல்லை).
- இல்லை (✗): corner detection (Harris/Shi-Tomasi), object tracking (ID டிராக்கிங்), crop/rotate/resize, 3.1.11 resolution, semantic/instance/panoptic segmentation வகைப்பாடு, IoU/TP/FP/FN metrics, density estimation, limitations/ethics கற்பித்தல்.

செயல்பாடுகளின் சுருக்கம்:

- Chapter 3.1 — Activity 1–4: ⚠ (4/4 partial; Activity 4-இல் crop/rotate/resize/auto fix இல்லை)
- Chapter 3.2 — Activity 1: ⚠ (corner detection இல்லை)
- Chapter 3.3 — Activity 1 (leaf disease): ✓; Activity 2 (traffic signal): ✓; Extension (live camera): ⚠; Activity 3 (MRI): ⚠/✗ (model + image தரவு இல்லை); Activity 4 (conveyor belt): ⚠ (Train YOLO ✓, வீடியோ/OK-Defect தேவை)

## 5. சுருக்கம் (Tamil summary)

- இலக்கு PDF: `??.pdf` (41 பேஜ்).
- மிகப் பெரிய பகுதி: 3.1.x, 3.2.x, 3.3.x அனைத்தும் concept-level இணைக்கப்பட்டுள்ளன.
- முழுமையாக இணைக்கப்பட்டவை: leaf disease (Activity 1), traffic signal (Activity 2), Teachable Machine (Pre-Trained Models), Train YOLO (Custom-Trained Models).
- முழுமையாக இணைக்க தேவை: corner detection, object tracking, crop/rotate/resize, MRI model + image, conveyor belt video.

# TN SPARK · CV Lab — கணினிப் பார்வை (Computer Vision) பாடப் பயிற்சிகளுக்கான முழுமையான தமிழ் வழிகாட்டி & Document திருத்த ஆவணம்

இந்த ஆவணம் [cv model-2 document.docx](../cv%20model-2%20document.docx) பாடத்திட்டத்தில் உள்ள அனைத்து செய்முறைப் பயிற்சிகளையும் (Practical Activities), **TN SPARK · CV Lab** Web App-ன் உண்மையான வசதிகள் மற்றும் Block-களுடன் ஒப்பிட்டுத் தயாரிக்கப்பட்டுள்ளது.

---

## 1. அனைத்து Practical-களின் நிலை சுருக்கம் (ஒப்பீட்டு அட்டவணை)

| பாடம்        | Document-ல் உள்ள Practical                                                        | Web App-ல் நிலை                               | சுருக்கமான காரணம்                                                                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **3.1**     | Pixels & Colour (Practical Activity)                                            | ⚠️ **விளக்கம் இல்லை (செய்யலாம்)**                 | Document-ல் Key Topics-ல் மட்டும் உள்ளது; செய்முறைப் படிகள் இல்லை. `Pixel inspector` & `grayscale` மூலம் செய்யலாம்.                                                                                   |
| **3.2.3**   | Object Isolation (RGB, Grayscale, Threshold, Mask, Save, Edge, Color Detection) | ⚠️ **பகுதியாக வேலை செய்கிறது**                | RGB, Grayscale, Threshold, Mask (`chroma key` / `make transparent`), Save (`FullW` → Right-Click → `Save PNG`), Edge Detect வேலை செய்கின்றன. **ஆனால் "Color Detection" என்ற தனி block இல்லை.** |
| **3.2.3**   | Leaf Disease Detection Basic                                                    | ⚠️ **பகுதியாக வேலை செய்கிறது**                | நிறம் / நோய் புள்ளிகளைப் பிரித்துப் பார்க்க முடியும்; ஆனால் நோயை வகைப்படுத்த (Classification) Chapter 3.3-ல் உள்ள `Model` block தேவை. Document-ல் படிகள் இல்லை.                                            |
| **3.2.3**   | X-ray Image Processing                                                          | ✅ **சரியாக வேலை செய்கிறது**                  | `Invert`, `grayscale`, `threshold`, `edge detect`, `blur` மூலம் தெளிவாகச் செய்யலாம். (Document-ல் படிகள் எழுதப்படவில்லை.)                                                                         |
| **3.2.3**   | Satellite Image Processing                                                      | ✅ **சரியாக வேலை செய்கிறது**                  | `Image Processing` + தனி **SAT** category (`show clouds from stage`, `show live satellite clouds`, `fetch 3-day weather`) உள்ளது. (Document-ல் படிகள் எழுதப்படவில்லை.)                         |
| **3.3.4**   | Traffic Signal Detection — Phase 1 (Camera & Video Blocks)                      | ✅ **சரியாக வேலை செய்கிறது**                  | Document-ல் உள்ள `model load`, `model threshold`, `model smooth`, `camera on` / `video`, `predict from stage`, `show [model label]` சரியாக வேலை செய்கின்றன.                                   |
| **3.3.4**   | Traffic Signal Detection — Phase 2 (`if` block மூலம் `STOP`/`GO` முடிவு)         | ❌ **வேலை செய்யாது**                          | `model label` (String)-ஐ ஒப்பிட `=` block அல்லது text block இல்லை; `if` block-ல் Boolean மட்டுமே இணைக்க முடியும்; live stream-ல் `if` இயங்காது.                                                    |
| **3.3.4**   | Seed Classification / Leaf Image Classification                                 | ✅ **சரியாக வேலை செய்கிறது** _(திருத்தம் தேவை)_ | Teachable Machine Share URL + `predict from stage` + `show` / `log value` சேர்த்தால் சரியாக வேலை செய்யும்.                                                                                     |
| **4 (3.4)** | Detect & Count Objects (Classroom / Desk items)                                 | ⚠️ **பகுதியாக வேலை செய்கிறது**                | `COCO-SSD` மூலம் box வரைதல் மற்றும் `object count` வேலை செய்கின்றன. **ஆனால் Object Detection-க்கு Confidence Threshold Slider/Block இல்லை.**                                                       |
| **4 (3.4)** | Blood Cell Counting                                                             | ❌ **நேரடியாக வேலை செய்யாது**                 | Built-in `COCO-SSD`-ல் blood cells இல்லை. Custom TFJS (YOLO) URL இருந்தால் மட்டுமே count செய்ய முடியும்.                                                                                         |
| **4 (3.4)** | Face Detection (மற்றும் Smile / Facial Feature)                                   | ❌ **வேலை செய்யாது**                          | Web App-ல் **Face Detection block** அல்லது **Smile block** இல்லை. (`Human Body` → `analyze pose` மூலம் கண்/மூக்கு/காது புள்ளிகள் மட்டும் காணலாம்.)                                                   |

---

## 2. Web App-ல் சரியாக வேலை செய்பவை vs வேலை செய்யாதவை

### ✅ சரியாக வேலை செய்பவை

1. **Image Processing & Segmentation Blocks:** `set RGB R G B`, `grayscale`, `threshold`, `edge detect`, `Invert`, `make transparent`, `chroma key`, `blur`, `erode`, `dilate`, `contour detect`, `alpha` ஆகிய அனைத்தும் Preview திரையில் உடனடியாக வேலை செய்கின்றன.
2. **Live Sliders & Image Save (`FullW`):** `FullW` பொத்தானை அழுத்தினால் **ORIGINAL** மற்றும் **PROCESSED** படங்களைப் பக்கவாட்டில் பார்க்கலாம்; வலதுபுறம் உள்ள **Adjust & preview live** slider-களை நகர்த்தி உடனுக்குடன் மாற்றங்களைப் பார்க்கலாம். **PROCESSED** படத்தின் மீது Right-Click செய்து **Save PNG** மூலம் படத்தைச் சேமிக்கலாம்.
3. **Pixel Inspector:** Preview படத்தின் மீது Mouse-ஐ நகர்த்தினால் அந்தப் புள்ளியின் **Hex**, **R G B** (0–255), மற்றும் **x · y** ஆயத்தொலைவுகள் கீழே தெரியும்.
4. **X-ray & Satellite Processing:** X-ray படங்களுக்கு `Invert`, `grayscale`, `edge detect`, `threshold` ஆகியவையும், செயற்கைக்கோள் (Satellite) செய்முறைக்கு **SAT** பிரிவில் உள்ள 21 block-களும் (Open-Meteo வானிலை + NASA GIBS Himawari-9 நேரடி மேகப் படங்கள் + Map overlay) வேலை செய்கின்றன.
5. **Teachable Machine Image Classification:** `model load`, `model threshold`, `model smooth`, `predict from stage`, `model label`, `model confidence` ஆகியவை Image, Uploaded Video, மற்றும் Camera-வில் சரியாக வேலை செய்கின்றன.
6. **COCO-SSD Object Detection & Counting:** 80 பொதுவான பொருட்களை (`person`, `book`, `cup`, `laptop`, `cell phone`, `car`, `traffic light`, `apple`, `banana`...) கண்டறிந்து Bounding Box வரைந்து `object count` மூலம் எண்ணிக்கை காட்டும்.

### ❌ வேலை செய்யாதவை & காரணங்கள் (Web App வரம்புகள்)

1. **Color Detection Block இல்லை (Chapter 3.2.3):** Document-ல் _"Test basic Edge Detection and Color Detection blocks"_ என்று உள்ளது. ஆனால் Web App-ல் "Color Detection" என்ற block இல்லை. (மாற்றாக **Pixel inspector** மூலம் RGB மதிப்பைப் படித்து `chroma key` அல்லது `set RGB` பயன்படுத்த வேண்டும்.)
2. **`load image` dropdown-ல் Sample படங்கள் பட்டியலிடப்படாது:** Document-ல் _"load a pre-captured sample image"_ என்று உள்ளது. ஆனால் `load image` block-ல் `Browse…` வழியாகக் கணினியிலிருந்து படத்தைத் தேர்ந்தெடுக்க வேண்டும் (அல்லது `camera snapshot` எடுத்த பிறகே அது பட்டியலில் சேரும்). Built-in sample படங்கள் webcam இல்லாதபோது `camera` / `camera on` block-ல் மட்டுமே fallback-ஆக வரும்.
3. **Traffic Signal Phase 2 — `if` block முடிவு (Chapter 3.3.4):**
   - `model label` என்பது எழுத்து (`String`) வெளியீடு; ஆனால் `if <value> do` block-ல் `Boolean` (`is hand detected?`, `is <landmark> detected?`, `object found <label>?`) மட்டுமே செருக முடியும்.
   - `model label = "red_light"` என ஒப்பிட `=` block அல்லது text block இந்த Web App-ல் இல்லை.
   - மேலும் `camera on` / `video` live stream-க்குள் `if` block-கள் frame-தோறும் இயங்காது.
4. **Object Detection Confidence Threshold Slider இல்லை (Chapter 4):**
   - Document-ல் _"Adjust the confidence threshold slider/value"_ என்று உள்ளது. ஆனால் Web App-ல் Object Detection-க்கு Threshold block-ஓ, FullW Slider-ஓ இல்லை (`COCO-SSD`-ல் `0.35` என நிலையாக உள்ளது; `model threshold` block Teachable Machine-க்கு மட்டுமே வேலை செய்யும்).
5. **Blood Cell Counting (Chapter 4):**
   - Built-in `COCO-SSD` மாடலில் இரத்த அணுக்கள் (`RBC`, `WBC`) இல்லை.
   - தனி Custom TFJS YOLOv5/YOLOv8 மாடல் (`model.json` + `metadata.json` URL) இருந்தால் மட்டுமே `object load [Custom TFJS]` மூலம் எண்ண முடியும். (`contour detect` எல்லைகளைச் சிவப்பு நிறத்தில் வரையும்; ஆனால் எண்ணிக்கையைத் தராது.)
6. **Face Detection & Smile Block இல்லை (Chapter 4):**
   - Web App-ல் தனி Face Detection மாடலோ, முகப் பாவனை/புன்னகை (Smile) block-கோ இல்லை.
   - `COCO-SSD` முழு மனிதனை (`person`) மட்டுமே கண்டறியும்; `Human Body` → `analyze pose` மனித உடலின் 17 புள்ளிகளில் `Nose`, `Left Eye`, `Right Eye`, `Left Ear`, `Right Ear` ஆகியவற்றை மட்டும் கண்டறியும்.

---

## 3. பொதுவான முக்கியத் தொழில்நுட்பக் குறிப்புகள் (மாணவர்களுக்கான முன்னேற்பாடு)

- **Web App பெயர்:** Document-ல் உள்ள `CV Blocks IDE` என்பதற்குப் பதிலாக **TN SPARK · CV Lab** என மாற்றவும்.
- **Camera பயன்பாடு:** Browser-ல் நேரடி Webcam வேலை செய்ய Web App கண்டிப்பாக **HTTPS** (எ.கா. GitHub Pages / Netlify) அல்லது **`localhost`** முகவரியில் திறக்கப்பட்டிருக்க வேண்டும். இல்லையெனில் simulated sample படங்களே தோன்றும்.
- **இணைய வசதி (Internet):** `Human Body` (`analyze pose`, `analyze hand`), `Model` (Teachable Machine), `Object` (`COCO-SSD`), மற்றும் `SAT` (Map, Weather, Himawari-9 Satellite) block-களுக்கு முதல் முறை model/data பதிவிறக்க இணையம் அவசியம். `Image Processing` மற்றும் `Segmentation` முற்றிலும் Offline-ல் இயங்கும்.
- **புதிய Workspace / சேமிப்பு:** மேலே உள்ள `New`, `Import`, `Export` (`.cvlab.json`), `Share` பொத்தான்கள் மூலம் திட்டங்களைச் சேமிக்கலாம், பகிரலாம்.

---

## 4. Document திருத்தங்கள் & பாடம் வாரியான Step-by-Step தமிழ் வழிகாட்டி

---

### பாடம் 3.1: Pixels & Colour (Practical Activity)

#### Document-ல் செய்ய வேண்டிய திருத்தம்:

- Chapter 3.1-ல் "Practical Activity" தலைப்பு மட்டும் உள்ளது; செய்முறை இல்லை. கீழ்க்காணும் படிகளைச் சேர்க்கவும்.

#### Web App-ல் Step-by-Step செய்முறை:

1. Web App-ஐத் திறந்து, `Events` பிரிவிலிருந்து `` `when ▶ clicked` `` block-ஐ workspace-க்குள் இழுத்து வைக்கவும்.
2. `Media` பிரிவிலிருந்து `` `load image` `` block-ஐ அதன் கீழ் இணைக்கவும்.
3. `load image` dropdown-ல் `Browse…` கிளிக் செய்து கணினியிலுள்ள ஏதேனும் ஒரு வண்ணப் படத்தைத் தேர்ந்தெடுக்கவும் _(அல்லது `` `camera [snapshot]` `` பயன்படுத்தவும்)_.
4. மேலே உள்ள **▶ Run** பொத்தானை அழுத்தவும்.
5. வலது பக்க **Preview** படத்தின் மீது Mouse-ஐ நகர்த்தி, கீழே உள்ள **Pixel inspector** பகுதியில் ஒவ்வொரு pixel-க்கும் **Hex**, **R G B (0–255)** மற்றும் **x · y** ஆயத்தொலைவுகள் மாறுவதைக் கவனிக்கவும்.
6. இப்போது `Image Processing` பிரிவிலிருந்து `` `grayscale [luminosity]` `` block-ஐ இணைத்து மீண்டும் **▶ Run** அழுத்தவும்.
7. மீண்டும் **Pixel inspector**-ல் பார்த்தால், இப்போது ஒவ்வொரு pixel-லும் **R, G, B மூன்று எண்களும் சமமாக** (0 முதல் 255 வரை ஒளியின் அளவாக மட்டும்) இருப்பதை உறுதி செய்யலாம்.

---

### பாடம் 3.2.3: Image Processing — Practical Exercise 1 (பொருளைத் தனியாகப் பிரித்தெடுத்தல்)

#### Document-ல் செய்ய வேண்டிய திருத்தங்கள்:

1. _"Open CV Blocks IDE and initialize the camera block (or load a pre-captured sample image)"_ என்பதை:
   > **"TN SPARK · CV Lab-ஐத் திறந்து `when ▶ clicked` உடன் `camera [snapshot]` (அல்லது `camera [on]`) இணைக்கவும்; அல்லது `load image` block-ல் `Browse…` கிளிக் செய்து ஒரு படத்தை upload செய்யவும்."** என மாற்றவும்.
2. _"Test basic Edge Detection and Color Detection blocks"_ என்பதை:
   > **"`Pixel inspector` மூலம் பொருளின்/பின்னணியின் RGB மதிப்பைப் பார்த்து `chroma key` மூலம் பின்னணியை நீக்கி, `edge detect` மற்றும் `contour detect` block-கள் மூலம் பொருள் எவ்வளவு தெளிவாகப் பிரிந்துள்ளது என்பதைச் சோதிக்கவும்."** எனத் திருத்தவும் _(ஏனெனில் "Color Detection" என்ற தனி block இல்லை)_.

#### Web App-ல் Step-by-Step செய்முறை:

1. **படத்தை ஏற்றுதல்:**
   - `Events` → `` `when ▶ clicked` `` வைக்கவும்.
   - `Media` → `` `load image` `` இணைத்து, `Browse…` மூலம் மேசை/பின்னணி மீதுள்ள பிரகாசமான பொருளின் படத்தை (எ.கா. மஞ்சள் கப் / ஆரஞ்சு பழம்) upload செய்யவும்.
   - _(கேமரா வழியாக எடுக்க: `Media` → `` `camera [snapshot]` `` இணைக்கவும். Webcam இருந்தால் படம் எடுத்து தானாகவே PNG-ஆக download ஆகும், மேலும் `load image` பட்டியலிலும் சேரும்; webcam இல்லையென்றால் built-in sample படம் வரும்.)_
2. **RGB, Grayscale, Thresholding செய்தல்:**
   - `Image Processing` → `` `set RGB R [100] G [100] B [100]` `` இணைக்கவும்.
   - `Image Processing` → `` `grayscale [luminosity]` `` இணைக்கவும்.
   - `Image Processing` → `` `threshold at [128] [binary]` `` இணைக்கவும் _(தானியங்கி அளவுக்கு `otsu` தேர்ந்தெடுக்கலாம்)_.
   - **▶ Run** பொத்தானை அழுத்தவும்.
3. **Slider மூலம் மதிப்புகளை நேரடியாகச் சரிசெய்தல்:**
   - Preview-க்குக் கீழே உள்ள **FullW** பொத்தானை அழுத்தவும்.
   - இடது பக்கம் **ORIGINAL**, வலது பக்கம் **PROCESSED**, அதன் அருகில் **Adjust & preview live** slider-கள் திறக்கும்.
   - `RGB · Red`, `RGB · Green`, `RGB · Blue` (0–200%) மற்றும் `Threshold · level` (0–255) slider-களை நகர்த்தி, தேவையான பொருள் மட்டும் வெள்ளையாகவும் (255) பின்னணி கருப்பாகவும் (0) மாறும் வரை சரிசெய்து `✕ Close` அழுத்தவும்.
4. **பின்னணி நீக்கம் / Masking செய்தல்:**
   - குறிப்பிட்ட நிறப் பின்னணியை நீக்க: `grayscale` / `threshold` block-களைத் தற்காலிகமாக நீக்கிவிட்டு **▶ Run** அழுத்தி, **Pixel inspector** மூலம் பின்னணியின் `R, G, B` மதிப்புகளைப் படிக்கவும்.
   - `Segmentation` → `` `chroma key R [...] G [...] B [...] tol [30]` `` இணைத்து அந்த `R, G, B` மதிப்புகளை உள்ளிடவும் _(அல்லது இருண்ட/வெளிர் பின்னணியை நீக்க `Image Processing` → `` `make transparent [60] [below]` `` பயன்படுத்தவும்)_.
   - சிறு தேவையற்ற புள்ளிகளை நீக்க `Segmentation` → `` `erode iters [1] size [3]` `` மற்றும் இடைவெளிகளை நிரப்ப `` `dilate iters [1] size [3]` `` இணைக்கலாம்.
5. **Edge & Contour பரிசோதனை மற்றும் Save செய்தல்:**
   - `Image Processing` → `` `edge detect [sobel]` `` _(அல்லது `prewitt` / `laplacian`)_ அல்லது `Segmentation` → `` `contour detect min area [100]` `` இணைத்து **▶ Run** அழுத்தவும்.
   - **FullW** திறந்து, **PROCESSED** படத்தின் மீது **Right-Click** செய்து **Save PNG** கிளிக் செய்து படத்தைச் சேமிக்கவும்.

---

### பாடம் 3.2.3: Leaf Disease Detection Basic (அடிப்படை இலை நோய் கண்டறிதல்)

#### Document-ல் செய்ய வேண்டிய திருத்தம்:

- Document-ல் தலைப்பு மட்டுமே உள்ளது; கீழ்க்காணும் Image Processing படிகளைச் சேர்க்கவும். _(படத்தை Healthy/Diseased என தானாக வகைப்படுத்த Chapter 3.3 Teachable Machine Model பயன்படுத்த வேண்டும் என்பதையும் குறிப்பிடவும்.)_

#### Web App-ல் Step-by-Step செய்முறை:

1. `` `when ▶ clicked` `` → `Media` → `` `load image [Browse…]` `` மூலம் நோய் புள்ளிகள் உள்ள இலைப் படத்தை upload செய்யவும்.
2. **முறை 1 (பச்சை இலையை நீக்கி நோய் புள்ளிகளைப் பிரித்தல்):**
   - **▶ Run** அழுத்தி, **Pixel inspector** மூலம் ஆரோக்கியமான பச்சை இலைப் பகுதியின் `R, G, B` மதிப்பைப் பார்க்கவும் (எ.கா. `R 45, G 140, B 40`).
   - `Segmentation` → `` `chroma key R [45] G [140] B [40] tol [40]` `` இணைத்து **▶ Run** அழுத்தினால் பச்சைப் பகுதி மறைந்து நோய் புள்ளிகள் மட்டும் தனியாகத் தெரியும்.
3. **முறை 2 (புள்ளிகளின் எல்லைகளைக் காண்பித்தல்):**
   - `` `set RGB R [140] G [70] B [70]` `` → `` `grayscale [luminosity]` `` → `` `threshold at [110] [binary]` `` → `` `contour detect min area [100]` `` இணைத்து **▶ Run** அழுத்தவும்.
   - **FullW** திறந்து slider-களை நகர்த்தி நோய் புள்ளிகள் தெளிவாகக் குறிக்கப்படுவதைப் பார்க்கவும்.

---

### பாடம் 3.2.3: X-ray Image Processing

#### Document-ல் செய்ய வேண்டிய திருத்தம்:

- Document-ல் தலைப்பு மட்டுமே உள்ளது; கீழ்க்காணும் படிகளைச் சேர்க்கவும்.

#### Web App-ல் Step-by-Step செய்முறை:

1. `` `when ▶ clicked` `` → `` `load image [Browse…]` `` மூலம் ஒரு X-ray (Chest அல்லது Bone X-ray) படத்தை upload செய்யவும்.
2. `Image Processing` → `` `grayscale [luminosity]` `` இணைக்கவும்.
3. X-ray விவரங்களை மேம்படுத்தக் கீழ்க்காணும் block-களை இணைத்துச் சோதிக்கவும்:
   - **Negative X-ray பார்க்க:** `` `Invert` `` block இணைத்து **▶ Run** அழுத்தவும் (எலும்புகள் கருப்பாகவும் பின்னணி வெள்ளையாகவும் மாறி நுண்ணிய மாற்றங்கள் எளிதில் தெரியும்).
   - **இரைச்சலைக் (Noise) குறைக்க:** `Segmentation` → `` `blur [gaussian] size [3]` `` இணைக்கவும்.
   - **எலும்பு விளிம்புகளைத் தெளிவாக்க:** `` `edge detect [sobel]` `` (அல்லது `laplacian`) இணைக்கவும்.
   - **பகுதி பிரிப்பு (Segmentation):** `` `threshold at [128] [otsu]` `` இணைத்து **▶ Run** அழுத்தவும்.
4. **FullW** திறந்து Original மற்றும் Processed படங்களை ஒப்பிட்டு, **PROCESSED** மீது Right-Click → **Save PNG** மூலம் சேமிக்கவும்.

---

### பாடம் 3.2.3: Satellite Image Processing

#### Document-ல் செய்ய வேண்டிய திருத்தம்:

- Document-ல் தலைப்பு மட்டுமே உள்ளது; Web App-ல் உள்ள **SAT** பிரிவைப் பயன்படுத்தி கீழ்க்காணும் இரு முறைகளையும் சேர்க்கவும்.

#### Web App-ல் Step-by-Step செய்முறை:

**முறை A — Upload செய்த செயற்கைக்கோள் படத்தை Process செய்து Map-ல் காட்டுதல்:**

1. `` `when ▶ clicked` `` → `` `load image [Browse…]` `` மூலம் மேகங்கள் கொண்ட செயற்கைக்கோள் படத்தை upload செய்யவும்.
2. மேகங்களை மட்டும் (வெள்ளைப் பகுதி) பிரித்தெடுக்க:
   - `Image Processing` → `` `threshold at [160] [binary]` ``
   - `Image Processing` → `` `make transparent [100] [below]` `` _(கருப்பு நிலம்/கடல் பகுதியை transparent ஆக்கும்)_.
3. `SAT` பிரிவிலிருந்து கீழ்க்காணும் block-களை இணைக்கவும்:
   - `` `set map center lat [11.0168] lon [76.9558]` `` _(தமிழ்நாடு / உங்கள் ஊரின் latitude, longitude)_
   - `` `map zoom [8]` ``
   - `` `map layer [satellite]` ``
   - `` `map opacity [65]` ``
   - `` `show clouds from stage` ``
4. **▶ Run** அழுத்தவும். Preview பகுதி Map-ஆக மாறி, நீங்கள் பிரித்தெடுத்த மேக அடுக்கு வரைபடத்தின் மீது தெரியும்.

**முறை B — நேரடி Himawari-9 செயற்கைக்கோள் மேகங்கள் & வானிலை கணிப்பு (இணையம் தேவை):**

1. `` `when ▶ clicked` `` → `` `set map center lat [11.0168] lon [76.9558]` `` → `` `map zoom [8]` `` → `` `map layer [satellite]` ``
2. `` `show live satellite clouds` `` _(அல்லது நகரும் காட்சியாகப் பார்க்க `` `animate satellite clouds for last hours [6] every minutes [30]` ``)_ இணைக்கவும்.
3. வானிலை மற்றும் மேக நகர்வுப் பாதையைப் பார்க்க `` `fetch 3-day weather at map centre` `` மற்றும் `` `show where clouds go next for hours [3] every minutes [30]` `` இணைத்து **▶ Run** அழுத்தவும்.
4. _(பட நிலைக்குத் திரும்ப வேண்டுமானால் **SAT** வரைபடத்தை நீக்க workspace-ஐத் தெளிவாக்கி image block-களை இயக்கவும்.)_

---

### பாடம் 3.3.4: Image Classification — Traffic Signal Detection

#### Document-ல் செய்ய வேண்டிய திருத்தங்கள்:

1. **2.1 Teachable Machine Export குறிப்பு சேர்க்கவும்:** Google Teachable Machine-ல் _Export Model → TensorFlow.js → **Upload my model**_ கிளிக் செய்து கிடைக்கும் `https://teachablemachine.withgoogle.com/models/.../` shareable link-ஐ மட்டுமே `model load` block-ல் கொடுக்க வேண்டும் (Download ZIP அல்ல).
2. **2.2 & 2.3 Blocks:** Document-ல் உள்ள 2.2 (Camera) மற்றும் 2.3 (Uploaded Video) block வரிசைகள் Web App-ல் **சரியாக வேலை செய்கின்றன**. (`video` block-ல் `Browse…` கிளிக் செய்து `traffic.mp4` upload செய்ய வேண்டும்.)
3. **3. Phase 2 — STOP / GO Decision (`if` block) பகுதியைத் திருத்தவும்:**
   - இந்த Web App-ல் String comparison (`=`) block இல்லாததாலும், `if` block-ல் `model label` (String) இணைக்க முடியாததாலும், _"இதை if block-ல் plug செய்யலாம்"_ என்ற பகுதி **வேலை செய்யாது**.
   - **திருத்தப்பட்ட வழி:** Teachable Machine-ல் Class பெயர்களையே நேரடியாக `STOP` (சிவப்பு), `WAIT` (மஞ்சள்), `GO` (பச்சை), `NO SIGNAL` (சிக்னல் இல்லை) என்று கொடுத்து train செய்தால், Phase 1 block-களே Preview திரையில் `STOP`, `WAIT`, `GO`, `NO SIGNAL` என்று நேரடியாகக் காட்டும்!

#### Web App-ல் Step-by-Step செய்முறை:

1. Google Teachable Machine → _Image Project → Standard image model_ திறந்து, `STOP`, `WAIT`, `GO`, `NO SIGNAL` என 4 வகுப்புகளை (classes) உருவாக்கி ஒவ்வொரு வகுப்பிலும் 100–200 படங்களை (பகல்/இரவு/தூரம்/அருகில்) சேர்த்து **Train Model** அழுத்தவும்.
2. **Export Model → Upload my model → Copy** மூலம் கிடைக்கும் URL-ஐ copy செய்யவும்.
3. **TN SPARK · CV Lab**-ல் கீழ்க்காணும் block-களை இணைக்கவும்:
   - `Events` → `` `when ▶ clicked` ``
   - `Model` → `` `model load [https://teachablemachine.withgoogle.com/models/xxxxx/]` ``
   - `Model` → `` `model threshold [0.75]` ``
   - `Model` → `` `model smooth [7]` ``
   - **Camera மூலம் சோதனை செய்ய:** `Media` → `` `camera [on]` `` _(HTTPS/localhost-ல் live camera)_
   - _(அல்லது)_ **Uploaded Video மூலம் சோதனை செய்ய:** `Media` → `` `video [Browse… → traffic.mp4] at [15] fps` ``
   - `Model` → `` `predict from stage` ``
   - `Display` → `` `show` `` block-ன் உள்ளே `Model` → `` `model label` ``-ஐப் பொருத்தவும்.
   - _(விருப்பப்பட்டால் `Control` → `` `log value` `` உள்ளே `` `model confidence` `` இணைக்கலாம்.)_
4. **▶ Run** அழுத்தவும். Preview-ன் மேல் இடதுபுறத்தில் `STOP` / `WAIT` / `GO` / `NO SIGNAL` (அல்லது threshold-க்குக் கீழ் இருந்தால் `Unknown`) பெரிய எழுத்தில் தோன்றும்.

---

### பாடம் 3.3.4: Seed Classification & Healthy/Spot Leaf Classification

#### Document-ல் செய்ய வேண்டிய திருத்தம்:

- _"Export/attach the trained model in CV Blocks IDE"_ மற்றும் _"Load a pre-recorded video or test image..."_ என்பதற்குப் பதிலாகக் கீழ்க்காணும் சரியான block பெயர்களுடன் கூடிய படிகளை எழுதவும்.

#### Web App-ல் Step-by-Step செய்முறை:

1. Google Teachable Machine-ல் _Image Project_ உருவாக்கி, வகுப்புகளைச் சேர்க்கவும் (எ.கா. `Healthy Leaf`, `Spot Disease Leaf` அல்லது விதை வகைகள்).
2. **Train Model** செய்து webcam/test படங்கள் மூலம் சோதனை செய்த பிறகு, **Export Model → Upload my model** கிளிக் செய்து Shareable Link-ஐ copy செய்யவும்.
3. **TN SPARK · CV Lab**-ல் block-களை இணைக்கவும்:
   - `` `when ▶ clicked` ``
   - `Model` → `` `model load [உங்கள் Teachable Machine Link]` ``
   - `Model` → `` `model threshold [0.70]` ``
   - `Media` → `` `load image [Browse…]` `` _(பரிசோதனை இலை/விதைப் படம் upload செய்யவும்; அல்லது `video` / `camera [on]` பயன்படுத்தவும்)_
   - `Model` → `` `predict from stage` ``
   - `Display` → `` `show` `` [`` `model label` ``]
   - `Control` → `` `log value` `` [`` `model confidence` ``]
4. **▶ Run** அழுத்தவும். Preview திரையில் கணிக்கப்பட்ட வகுப்புப் பெயரும், கீழே **Run log** பகுதியில் confidence மதிப்பும் (0 முதல் 1 வரை; எ.கா. `0.94` = 94%) தெரியும்.

---

### பாடம் 4 (3.4): Object Detection — Detect & Count Objects

#### Document-ல் செய்ய வேண்டிய திருத்தங்கள்:

1. _"load a pre-trained object detection block/model"_ என்பதை **`Object` பிரிவில் உள்ள `object load [COCO-SSD]` block-ஐப் பயன்படுத்தவும்** என மாற்றவும்.
2. **முக்கியத் திருத்தம் (கடைசிப் படி நீக்கம்):** _"Adjust the confidence threshold slider/value and record how false positives (wrong detections) and missed objects change."_ என்ற படி இந்த Web App-ல் **வேலை செய்யாது** (COCO-SSD confidence `0.35` என நிலையாக உள்ளது; Custom TFJS மாடலில் மட்டுமே `metadata.json` மூலம் மாற்ற முடியும்). எனவே இந்தப் படியை document-லிருந்து நீக்கவும்; அதற்குப் பதிலாக `object confidence [label]` மற்றும் `object x / y / width / height` மதிப்புகளை **Run log**-ல் பார்த்து ஆய்வு செய்யச் சொல்லவும்.

#### Web App-ல் Step-by-Step செய்முறை:

1. `Events` → `` `when ▶ clicked` `` வைக்கவும்.
2. `Object` → `` `object load [COCO-SSD] []` `` இணைக்கவும் _(URL பகுதியைக் காலியாக விடவும்; முதல் முறை இணையம் தேவை)_.
3. `Media` → `` `load image [Browse…]` `` மூலம் வகுப்பறை அல்லது மேசைப் பொருட்கள் (`book`, `cup`, `laptop`, `cell phone`, `bottle`) உள்ள படத்தை upload செய்யவும் _(அல்லது `video` / `camera [on]` இணைக்கவும்)_.
4. `Object` → `` `draw boxes [on]` `` மற்றும் `` `detect objects` `` இணைக்கவும்.
5. **முதல் Run (Dropdown நிரப்புவதற்கு):** முதலில் ஒரு முறை **▶ Run** அழுத்தவும். `COCO-SSD` load ஆன பிறகே `object count` போன்ற block-களின் dropdown-ல் `any` உடன் `person`, `book`, `cup`, `laptop`, `cell phone` போன்ற 80 வகுப்புகள் (labels) தோன்றும்!
6. இப்போது எண்ணிக்கை மற்றும் விவரங்களைக் காண:
   - `Display` → `` `show` `` [`` `object count [book]` ``] _(அல்லது `cup` / `any`)_
   - `Control` → `` `log value` `` [`` `object confidence [book]` ``]
     இணைத்து மீண்டும் **▶ Run** அழுத்தவும்.
7. Preview-ல் ஒவ்வொரு பொருளுக்கும் வண்ண Bounding Box, Label, மற்றும் % தெரியும்; மேல் இடதுபுறத்தில் தேர்ந்தெடுத்த பொருளின் மொத்த எண்ணிக்கை தோன்றும்.

---

### பாடம் 4 (3.4): Blood Cell Counting

#### Document-ல் செய்ய வேண்டிய திருத்தம்:

- _"Blood Cell counting"_ தலைப்பின் கீழ் **Built-in `COCO-SSD` மாடலில் Blood Cells இல்லை** என்பதைத் தெளிவாகக் குறிப்பிடவும்.
- கீழ்க்காணும் இரண்டு முறைகளில் ஒன்றைப் பாடத்தில் சேர்க்கவும்:
  - **முறை A:** Blood cells-க்காகத் தனியே train செய்யப்பட்ட Custom TFJS (YOLOv5/YOLOv8) மாடல் URL இருந்தால் `object load [Custom TFJS]` மூலம் எண்ணுதல்.
  - **முறை B:** Custom மாடல் இல்லையென்றால், Image Processing + Segmentation மூலம் செல்களின் எல்லைகளை மட்டும் பிரித்துக் காட்டுதல் _(எண்ணிக்கை வராது)_.

#### Web App-ல் Step-by-Step செய்முறை:

- **முறை A — Custom TFJS YOLO மாடல் இருந்தால் (சரியான எண்ணிக்கை கிடைக்கும்):**
  1. `model.json` மற்றும் `metadata.json` (`labels`, `type: "yolov8"` அல்லது `"yolov5"`, `inputSize`, `confidenceThreshold`) கொண்ட host செய்யப்பட்ட URL-ஐத் தயார் செய்யவும்.
  2. `` `when ▶ clicked` `` → `` `object load [Custom TFJS] [Model Folder URL]` `` → `` `load image [Browse…]` `` (Blood smear image) → `` `draw boxes [on]` `` → `` `detect objects` `` → `` `show` `` [`` `object count [any]` ``] இணைத்து **▶ Run** அழுத்தவும்.
- **முறை B — Custom மாடல் இல்லாதபோது (செல்களைக் காட்சிப்படுத்த மட்டும்):**
  1. `` `when ▶ clicked` `` → `` `load image [Browse…]` `` (Blood smear image)
  2. `` `grayscale [luminosity]` ``
  3. `` `threshold at [128] [otsu]` ``
  4. `` `erode iters [1] size [3]` ``
  5. `` `contour detect min area [50]` ``
  6. **▶ Run** அழுத்தவும். Preview-ல் இரத்த அணுக்களின் எல்லைகள் சிவப்பு நிறத்தில் பிரித்துக் காட்டப்படும் _(குறிப்பு: `contour detect` எண்ணிக்கையைக் கணக்கிடாது)_.

---

### பாடம் 4 (3.4): Face Detection

#### Document-ல் செய்ய வேண்டிய திருத்தம்:

- Document-ல் உள்ள _"Select the Face Detection block/model ... test a simple facial feature/smile block if available"_ என்ற பகுதி இந்த Web App-ல் **இல்லை** (Face Detection block-ஓ, Smile block-ஓ இல்லை).
- எனவே Document-ஐக் கீழ்க்காணும் வகையில் திருத்தவும்:
  - **விருப்பம் 1 (Web App Built-in `Human Body` → `analyze pose` மூலம்):** முகத்தின் முக்கியப் புள்ளிகளான `Nose`, `Left Eye`, `Right Eye`, `Left Ear`, `Right Ear` ஆகியவற்றையும், `# people` மூலம் நபர்களின் எண்ணிக்கையையும் கண்டறிதல்.
  - **விருப்பம் 2 (Teachable Machine மூலம் Smile / Face Classification):** `Smiling` vs `Not Smiling` என Teachable Machine-ல் train செய்து `Model` block-கள் மூலம் சோதித்தல்.

#### Web App-ல் Step-by-Step செய்முறை:

**விருப்பம் 1 — Built-in `Human Body` (`analyze pose`) மூலம் முகப் புள்ளிகள் & நபர் எண்ணிக்கை:**

1. `` `when ▶ clicked` `` வைக்கவும்.
2. `Media` → `` `camera [on]` `` _(அல்லது `` `load image [Browse…]` `` மூலம் ஒருவர் / குழுப் புகைப்படம் upload செய்யவும்)_.
3. `Human Body` → `` `analyze pose` `` இணைக்கவும் _(முதல் முறை PoseNet model பதிவிறக்க இணையம் தேவை)_.
4. மூக்குப் பகுதியைச் சுற்றி வட்டம் வரைய:
   - `Display` → `` `draw circle` `` எடுத்து,
     - `x`-ல் `Human Body` → `` `pose x of [Nose]` ``
     - `y`-ல் `Human Body` → `` `pose y of [Nose]` ``
     - `radius`-ல் `40`, `colour` → `yellow`, `thickness` → `3` கொடுக்கவும்.
5. எத்தனை நபர்கள் உள்ளனர் எனக் காண: `Display` → `` `show` `` [`` `# people` ``] இணைக்கவும்.
6. முகம் கண்டறியப்பட்டதா எனச் சோதிக்க: `Control` → `` `if <Boolean> do` `` block-ல் `Human Body` → `` `is [Nose] detected?` `` இணைத்து, உள்ளே `Control` → `` `log value` `` வைத்துச் சோதிக்கலாம்.
7. **▶ Run** அழுத்தவும். வெவ்வேறு கோணங்கள் மற்றும் வெளிச்ச நிலைகளில் PoseNet எவ்வாறு `Nose` / `Eye` புள்ளிகளைக் கண்டறிகிறது அல்லது தவறவிடுகிறது என்பதைப் பதிவு செய்யவும்.

**விருப்பம் 2 — Smile Detection செய்ய வேண்டுமானால் (Teachable Machine):**

1. Google Teachable Machine-ல் `Smiling`, `Normal` என இரண்டு வகுப்புகளை உருவாக்கி train செய்து Share URL-ஐ copy செய்யவும்.
2. Web App-ல் `` `when ▶ clicked` `` → `` `model load [URL]` `` → `` `camera [on]` `` → `` `predict from stage` `` → `` `show` `` [`` `model label` ``] இணைத்து **▶ Run** அழுத்தவும்.

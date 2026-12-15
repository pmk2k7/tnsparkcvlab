import argparse, json, os, shutil, subprocess, sys, zipfile, time
from pathlib import Path

def write_status(path, **data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    data.setdefault("updatedAt", time.time())
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

def run(cmd, cwd=None, log_file=None):
    print(">>", " ".join(cmd), flush=True)
    p = subprocess.Popen(cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    lines = []
    assert p.stdout is not None
    for line in p.stdout:
        line = line.rstrip()
        lines.append(line)
        if len(lines) > 300:
            lines = lines[-300:]
        print(line, flush=True)
        if log_file:
            with open(log_file, "a", encoding="utf-8", errors="replace") as f:
                f.write(line + "\n")
    code = p.wait()
    return code, lines

def find_model_files(export_dir: Path):
    if not export_dir.exists():
        return []
    # common locations
    candidates = []
    for p in export_dir.rglob("model.json"):
        candidates.append(p.parent)
    # prefer *_web_model
    candidates.sort(key=lambda p: (0 if "web_model" in p.name.lower() else 1, len(str(p))))
    if not candidates:
        return []
    folder = candidates[0]
    files = [p for p in folder.iterdir() if p.is_file() and (p.name == "model.json" or p.suffix == ".bin")]
    return files

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", required=True)
    ap.add_argument("--job-dir", required=True)
    ap.add_argument("--models-root", required=True)
    ap.add_argument("--model-name", required=True)
    ap.add_argument("--epochs", type=int, default=30)
    ap.add_argument("--imgsz", type=int, default=640)
    args = ap.parse_args()

    job_dir = Path(args.job_dir)
    status_path = job_dir / "status.json"
    log_path = job_dir / "train.log"
    dataset_dir = job_dir / "dataset"
    work_dir = job_dir / "work"
    models_root = Path(args.models_root)
    job_dir.mkdir(parents=True, exist_ok=True)
    work_dir.mkdir(parents=True, exist_ok=True)
    if log_path.exists():
        log_path.unlink()

    def status(stage, progress, message, **extra):
        payload = {"stage": stage, "progress": progress, "message": message, **extra}
        write_status(status_path, **payload)

    try:
        status("prepare", 5, "Preparing dataset...")
        if dataset_dir.exists():
            shutil.rmtree(dataset_dir)
        dataset_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(args.zip) as z:
            z.extractall(dataset_dir)

        classes = []
        classes_file = dataset_dir / "classes.txt"
        if classes_file.exists():
            classes = [l.strip() for l in classes_file.read_text(encoding="utf-8", errors="replace").splitlines() if l.strip()]
        if not classes:
            raise SystemExit("classes.txt not found or empty in dataset")

        # Ensure train/val exist; if only flat structure exists, try to adapt
        train_images = dataset_dir / "images" / "train"
        val_images = dataset_dir / "images" / "val"
        if not train_images.exists():
            # maybe images/ flat
            flat = dataset_dir / "images"
            if flat.exists():
                train_images.mkdir(parents=True, exist_ok=True)
                for p in flat.iterdir():
                    if p.is_file():
                        shutil.copy2(p, train_images / p.name)
        if not val_images.exists():
            # copy train to val as fallback
            val_images.mkdir(parents=True, exist_ok=True)
            if train_images.exists():
                for p in train_images.iterdir():
                    if p.is_file():
                        shutil.copy2(p, val_images / p.name)

        train_labels = dataset_dir / "labels" / "train"
        val_labels = dataset_dir / "labels" / "val"
        train_labels.mkdir(parents=True, exist_ok=True)
        val_labels.mkdir(parents=True, exist_ok=True)
        if not any(train_labels.glob("*.txt")):
            flat = dataset_dir / "labels"
            if flat.exists():
                for p in flat.glob("*.txt"):
                    shutil.copy2(p, train_labels / p.name)
        if not any(val_labels.glob("*.txt")):
            for p in train_labels.glob("*.txt"):
                shutil.copy2(p, val_labels / p.name)

        # Rename double-extension labels like apple.jpeg.txt -> apple.txt
        for lbl_dir in [train_labels, val_labels]:
            for p in lbl_dir.glob("*.txt"):
                if p.name.count(".") > 1:
                    base = p.name.rsplit(".", 2)[0]
                    dst = p.with_name(base + ".txt")
                    if not dst.exists():
                        p.rename(dst)

        # Remove labels without matching images and vice versa (best-effort)
        def stemset(folder):
            exts = {".jpg",".jpeg",".png",".bmp",".webp"}
            return {p.stem for p in folder.iterdir() if p.is_file() and p.suffix.lower() in exts}
        for split in ["train","val"]:
            img_dir = dataset_dir/"images"/split
            lbl_dir = dataset_dir/"labels"/split
            if not img_dir.exists() or not lbl_dir.exists():
                continue
            imgs = stemset(img_dir)
            lbls = {p.stem for p in lbl_dir.glob("*.txt")}
            for p in list(lbl_dir.glob("*.txt")):
                if p.stem not in imgs:
                    p.unlink(missing_ok=True)
            for p in list(img_dir.iterdir()):
                if p.is_file() and p.suffix.lower() in {".jpg",".jpeg",".png",".bmp",".webp"} and p.stem not in {q.stem for q in lbl_dir.glob('*.txt')}:
                    # keep image? better remove to avoid no-label warning
                    p.unlink(missing_ok=True)

        # Final validation
        n_train = len(list((dataset_dir/"images"/"train").glob("*")))
        n_val = len(list((dataset_dir/"images"/"val").glob("*")))
        if n_train == 0:
            raise SystemExit("No valid training images found after matching labels/images.")

        yaml_path = dataset_dir / "dataset.yaml"
        names_yaml = "\n".join([f"  {i}: {name}" for i, name in enumerate(classes)])
        yaml_path.write_text(
            f"path: {dataset_dir.as_posix()}\ntrain: images/train\nval: images/val\nnames:\n{names_yaml}\n",
            encoding="utf-8"
        )

        status("install", 15, "Checking Python packages (ultralytics)...", logTail=[])
        # Install ultralytics if missing
        code, _ = run([sys.executable, "-m", "pip", "install", "--upgrade", "pip"], cwd=str(work_dir), log_file=str(log_path))
        # don't fail hard on pip upgrade
        code, lines = run([sys.executable, "-m", "pip", "install", "ultralytics"], cwd=str(work_dir), log_file=str(log_path))
        if code != 0:
            write_status(status_path, stage="error", progress=100, message="Failed to install ultralytics. Check internet/Python setup.", logTail=lines[-40:])
            return 2

        status("train", 30, "Training YOLO model... This may take a while.", logTail=lines[-20:])
        # Train
        from ultralytics import YOLO  # type: ignore
        model = YOLO("yolov8n.pt")
        results = model.train(
            data=str(yaml_path),
            epochs=args.epochs,
            imgsz=args.imgsz,
            project=str(job_dir / "runs"),
            name="train",
            exist_ok=True,
            verbose=True,
        )
        _ = results

        status("export", 85, "Exporting TFJS model (model.json + .bin)...")
        best = job_dir / "runs" / "train" / "weights" / "best.pt"
        if not best.exists():
            # try common alternative
            alts = list((job_dir/"runs").rglob("best.pt"))
            if alts:
                best = alts[0]
        if not best.exists():
            raise SystemExit("Training finished but best.pt not found.")

        model2 = YOLO(str(best))
        export_dir = None
        export_error = None
        try:
            export_res = model2.export(format="tfjs", imgsz=args.imgsz)
            export_dir = Path(str(export_res)) if export_res else (job_dir / "runs" / "train" / "weights")
            if export_dir.is_file():
                export_dir = export_dir.parent
        except Exception as e:
            export_error = e
            print(f"Direct TFJS export failed: {e}", flush=True)

        files = find_model_files(export_dir) if export_dir else []
        if not files:
            # Fallback: build a real TF SavedModel, then convert with tensorflowjs in a clean venv.
            status("export", 88, "Direct TFJS export failed; converting SavedModel -> TFJS (clean venv)...")

            onnx_path = job_dir / "runs" / "train" / "weights" / "best.onnx"
            if not onnx_path.exists():
                alts = list((job_dir/"runs").rglob("best.onnx"))
                if alts:
                    onnx_path = alts[0]

            # Ensure we have a real TF SavedModel (must contain saved_model.pb)
            saved_dir = None
            try:
                saved_res = model2.export(format="saved_model", imgsz=args.imgsz)
                saved_dir = Path(str(saved_res)) if saved_res else None
                if saved_dir and saved_dir.is_file():
                    saved_dir = saved_dir.parent
            except Exception as e2:
                print(f"SavedModel export call failed: {e2}", flush=True)
            if not saved_dir or not (saved_dir / "saved_model.pb").exists():
                cand = job_dir / "runs" / "train" / "weights" / "best_saved_model"
                if cand.exists() and (cand / "saved_model.pb").exists():
                    saved_dir = cand
            if (not saved_dir or not (saved_dir / "saved_model.pb").exists()) and onnx_path.exists():
                # Build a real SavedModel from ONNX (robust path)
                sm_out = job_dir / "runs" / "train" / "weights" / "best_saved_model_tf"
                if sm_out.exists():
                    shutil.rmtree(sm_out)
                sm_out.mkdir(parents=True, exist_ok=True)
                cmd_onnx = [sys.executable, "-m", "onnx2tf", "-i", str(onnx_path), "-o", str(sm_out), "-osd", "-fdosm", "--non_verbose"]
                code, lines = run(cmd_onnx, cwd=str(job_dir), log_file=log_path)
                if code == 0 and (sm_out / "saved_model.pb").exists():
                    saved_dir = sm_out
                else:
                    print("onnx2tf saved_model build failed or incomplete; will try existing export dir.", flush=True)
            if not saved_dir or not saved_dir.exists():
                raise SystemExit(f"TFJS export failed ({export_error}) and SavedModel was not found for fallback.")

            # Dedicated clean venv for tensorflowjs conversion (avoids system package conflicts)
            venv_dir = Path(__file__).resolve().parent / ".tfjs-venv"
            venv_py = venv_dir / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
            if not venv_py.exists():
                status("export", 89, "Creating clean TFJS conversion venv (first time)...")
                code, lines = run([sys.executable, "-m", "venv", str(venv_dir)], cwd=str(job_dir), log_file=log_path)
                if code != 0:
                    raise SystemExit("Failed to create TFJS venv. " + "\n".join(lines[-10:]))
            # Install converter deps (idempotent; pip cache keeps this fast)
            run([str(venv_py), "-m", "pip", "install", "--upgrade", "pip"], cwd=str(job_dir), log_file=log_path)
            code, lines = run([str(venv_py), "-m", "pip", "install", "tensorflowjs", "setuptools"], cwd=str(job_dir), log_file=log_path)
            if code != 0:
                raise SystemExit("Failed to install tensorflowjs in clean venv. " + "\n".join(lines[-15:]))

            tfjs_out = job_dir / "runs" / "train" / "weights" / "best_web_model"
            if tfjs_out.exists():
                shutil.rmtree(tfjs_out)
            tfjs_out.mkdir(parents=True, exist_ok=True)

            # Wrapper handles numpy/tensorflow_hub compat quirks seen on some Python setups
            conv_py = work_dir / "_tfjs_convert.py"
            conv_py.write_text(
                "import numpy as np, types, sys\n"
                "if not hasattr(np,'object'): np.object = object\n"
                "if not hasattr(np,'bool'): np.bool = bool\n"
                "try:\n"
                "    import tensorflow_hub as _hub\n"
                "except Exception:\n"
                "    hub = types.ModuleType('tensorflow_hub')\n"
                "    hub.estimator = types.ModuleType('tensorflow_hub.estimator')\n"
                "    sys.modules['tensorflow_hub'] = hub\n"
                "    sys.modules['tensorflow_hub.estimator'] = hub.estimator\n"
                "    sys.modules.setdefault('tensorflow_hub.feature_column', types.ModuleType('tensorflow_hub.feature_column'))\n"
                "    sys.modules.setdefault('tensorflow_hub.feature_column_v2', types.ModuleType('tensorflow_hub.feature_column_v2'))\n"
                "from tensorflowjs.converters.tf_saved_model_conversion_v2 import convert_tf_saved_model\n"
                "convert_tf_saved_model(sys.argv[1], sys.argv[2], signature_def='serving_default', saved_model_tags='serve')\n"
                "print('CONVERT_OK')\n",
                encoding="utf-8",
            )
            cmd = [str(venv_py), str(conv_py), str(saved_dir), str(tfjs_out)]
            code, lines = run(cmd, cwd=str(job_dir), log_file=log_path)
            if code != 0:
                tail = "\n".join(lines[-20:])
                raise SystemExit(f"TFJS converter failed after SavedModel export. {export_error}\n{tail}")
            export_dir = tfjs_out
            files = find_model_files(export_dir)

        if not files:
            # fallback: search whole job dir
            files = find_model_files(job_dir)
        if not files:
            raise SystemExit("TFJS export completed but model.json/bin files were not found.")

        status("save", 95, "Saving model files...")
        model_name = "".join([c if c.isalnum() or c in "._-" else "-" for c in args.model_name]).strip("-") or "my-yolo-model"
        out_dir = models_root / model_name
        out_dir.mkdir(parents=True, exist_ok=True)
        # clear old bin/json
        for p in out_dir.iterdir():
            if p.is_file() and (p.name == "model.json" or p.suffix == ".bin" or p.name == "labels.txt" or p.name == "metadata.json"):
                p.unlink()

        for p in files:
            shutil.copy2(p, out_dir / p.name)
        (out_dir / "labels.txt").write_text("\n".join(classes), encoding="utf-8")
        metadata = {
            "name": model_name,
            "type": "detector",
            "format": "tfjs",
            "labels": classes,
            "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        (out_dir / "metadata.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")

        # update index.json
        index_path = models_root / "index.json"
        index = {"generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "models": []}
        if index_path.exists():
            try:
                index = json.loads(index_path.read_text(encoding="utf-8"))
            except Exception:
                pass
        models = index.get("models") if isinstance(index, dict) else None
        if not isinstance(models, list):
            models = []
        entry = {
            "folder": model_name,
            "url": f"models/{model_name}/",
            "kind": "detector",
            "labels": classes,
            "labelCount": len(classes),
        }
        models = [m for m in models if not (isinstance(m, dict) and m.get("folder") == model_name)]
        models.append(entry)
        models.sort(key=lambda m: str(m.get("folder","")))
        index = {"generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "models": models}
        index_path.write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")

        status("done", 100, f"Model ready: public/models/{model_name} (model.json + .bin)", modelName=model_name, modelUrl=f"models/{model_name}/")
        return 0

    except SystemExit as e:
        write_status(status_path, stage="error", progress=100, message=str(e))
        return 1
    except Exception as e:
        write_status(status_path, stage="error", progress=100, message=f"Error: {e}")
        return 1

if __name__ == "__main__":
    raise SystemExit(main())

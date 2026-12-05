# On-phone walkway model (research prototype)

Apple Machine Learning Research Model is licensed under the Apple Machine Learning Research Model License Agreement
(`LICENSE-Apple-AMLR.txt`). **Research use only: not for commercial use or a commercial product.**

This is a Model Derivative, disclosed as the licence requires:
- `visual.onnx.part0-2`: the unchanged image encoder of MobileCLIP2-S2 (`dfndr2b` weights via open_clip), exported to ONNX (fp32),
  split into 3 files only because GitHub refuses files over 100 MB. `src/localpath.js` joins them in the browser.
- `head.json`: our own linear classifier (logistic regression, classes clear / hole / stairs) trained on two views per frame
  (whole frame letterboxed + lower square of a portrait frame). Labels: ILMU vision model as teacher, plus human pothole labels.
  Training images: Walking Tours (CC-BY, KL + Singapore walks), mateoguaman/iphone_stairs_ramps, taroii/pothole-detection,
  Ayanzadeh93/obstacle_avoidance_BLV, Project Sidewalk obstacle set, Wikimedia Commons (indoor stairs, lecture halls,
  Malaysian streets, potholes).

## Tested (laptop; not yet on a phone)
| Exam (never trained on) | Result |
|---|---|
| Demo-hall videos: stairs frames | 107/114 (94%); 3-check average in the app: ~97% |
| Demo-hall videos: flat floor (no false alarm) | 11/11 |
| Hand-labelled KL walking frames, clear | 176–179/179 |
| Malaysian outdoor photos | ~95% |
| Chrome (WebGPU) on a laptop | ~32 ms per check, model loads in ~1.4 s from cache |

Caveats: the model choice was tuned with the demo-hall numbers in view; the hall clips are short. It does not detect drains,
walkway ending or blocked paths: while it runs, those are not checked (cloud check runs only as fallback).

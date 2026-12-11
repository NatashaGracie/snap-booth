# snap ♡ booth

A cute photobooth that runs in your web browser. Take photos with your webcam, then decorate them and save them.

**Try it:** https://natashagracie.github.io/snap-booth/

![snap booth preview](og-image.png)

## Features

- **Layouts:** single photo, 4-photo strip, or 2×2 grid, with a 3, 5 or 10 second countdown
- **Filters:** Natural, B&W, Rustic, Vintage, Rosy, Dreamy, Cool, Noir and Film
- **Face stickers that follow your face:** heart crown, flower crown, bunny ears, kitty ears, blush and sparkles, shades, butterflies and a star halo
- **Makeup:** skin smoothing, plus blush and lip colours, each with its own opacity slider
- **Backgrounds:** café, elevator, studio, fairy lights, Y2K, kawaii, sunset beach, sakura, checker, plain colours, background blur, or your own photo
- **Fisheye lens**
- **Frames:** Polaroid, Lovey, Picnic, Starry, Daisy, Film, Sky and Bow, with a caption and the date
- **Save as JPG, PDF (A4, ready to print) or animated GIF**
- **Ring light:** a glowing border around the camera, with adjustable brightness, thickness and colour
- **Dark/light mode**, and a big-screen layout with the camera on top

Everything runs in your browser. Photos are never uploaded anywhere.

## Run it

You need [Python 3](https://www.python.org/downloads/).

```bash
python serve.py
```

Then open http://localhost:8733 and allow camera access.

An internet connection is needed the first time, to load the fonts, the face-tracking and background models ([MediaPipe](https://developers.google.com/mediapipe)) and the GIF encoder ([gifenc](https://github.com/mattdesl/gifenc)).

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page structure |
| `style.css` | Look, dark mode, layouts, ring light |
| `app.js` | Camera, filters, stickers, makeup, backgrounds, frames and exports |
| `serve.py` | Local web server that always serves the newest files |

// The WebGL renderer, and the garage list's still pictures (snapshot). One renderer can draw several views
// (ThreeStage), so the parts are uploaded to the graphics chip once and a page can show more 3D views than a browser
// allows WebGL contexts (the review grid shows several phone screens side by side).
//
// Two ways, fixed when the renderer is made (a canvas that once had a WebGL context can never get a 2D one):
// - own: `new StageRenderer(canvas)` draws straight onto that view's canvas, as the app's one stage does.
// - shared: `new StageRenderer()` draws on a hidden canvas of its own; after each view's picture it copies it into
//   that view's canvas (a 2D canvas), in the same task, so the picture is still there.

import * as T from 'three';
import { BikeModel, bikeSpec } from './bike.js';
import { previewPose } from './views.js';
import { addLights, fovFor, type Colours } from './view.js';

export class StageRenderer {
  readonly gl: T.WebGLRenderer;
  /** true: draws straight onto the one view's canvas; false: draws on its own canvas and copies */
  readonly own: boolean;
  /** lights only; snapshot() renders a bike in it */
  private snapScene = new T.Scene();

  /** Throws when WebGL is not available. */
  constructor(canvas?: HTMLCanvasElement) {
    this.own = !!canvas;
    this.gl = new T.WebGLRenderer({ canvas: canvas ?? document.createElement('canvas'), antialias: true, alpha: true });
    // The prototype ran on three r128 without colour management and with legacy light units.
    // Keep that look: colours pass through unchanged, and light intensities are scaled by pi (addLights).
    T.ColorManagement.enabled = false;
    this.gl.outputColorSpace = T.LinearSRGBColorSpace;
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    addLights(this.snapScene);
  }

  /** Sizes a view's canvas (CSS pixels). The own canvas gets the drawing buffer; a shared view's 2D canvas as many pixels. */
  setSize(canvas: HTMLCanvasElement, w: number, h: number): void {
    if (this.own) {
      this.gl.setSize(w, h, false);
      return;
    }
    const pr = this.gl.getPixelRatio();
    canvas.width = Math.round(w * pr);
    canvas.height = Math.round(h * pr);
  }

  /** Draws a view's scene into its canvas, which is w x h CSS pixels. */
  render(canvas: HTMLCanvasElement, scene: T.Scene, camera: T.Camera, w: number, h: number): void {
    const gl = this.gl;
    if (this.own) {
      gl.render(scene, camera);
      return;
    }
    // the shared canvas only grows: as large as the largest view; each view draws into its lower left corner
    const size = gl.getSize(new T.Vector2());
    if (size.x < w || size.y < h) gl.setSize(Math.max(size.x, w), Math.max(size.y, h), false);
    gl.setViewport(0, 0, w, h);
    gl.setScissor(0, 0, w, h);
    gl.setScissorTest(true);
    gl.clear();
    gl.render(scene, camera);
    gl.setScissorTest(false);
    const c = canvas.getContext('2d');
    if (!c) return;
    const src = gl.domElement;
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.drawImage(src, 0, src.height - canvas.height, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  }

  /**
   * A still picture of the bike drawn from `facts` (the preview's camera, transparent
   * background), as a PNG data URL, or null. For lists that show several bikes;
   * it does not disturb the live views. A few milliseconds per bike: cache it per bike and its
   * facts. Width and height in CSS pixels.
   */
  snapshot(facts: Record<string, unknown>, width: number, height: number, name: string | undefined, COL: Colours, standMat: T.Material): string | null {
    const gl = this.gl;
    if (typeof document === 'undefined') return null;
    const k = 2;
    const W = Math.round(width * k);
    const H = Math.round(height * k);
    const m = new BikeModel(bikeSpec(facts), standMat);
    const target = new T.WebGLRenderTarget(W, H);
    try {
      const frameCol = m.spec.colour ? new T.Color(m.spec.colour) : null;
      for (const p of m.parts.values()) {
        for (const mat of p.mats) {
          mat.opacity = 1;
          mat.depthWrite = true;
          if (mat.userData.dark) mat.color.copy(COL.part).multiplyScalar(0.22);
          else if (frameCol && mat.userData.tint === 'frame') mat.color.copy(frameCol);
          else mat.color.copy(COL.part).multiplyScalar(mat.userData.k);
        }
      }
      m.drawDecal(name ?? '', frameCol ?? COL.part, 1);
      this.snapScene.add(m.bike);
      const vp = previewPose(m.spec);
      const cam = new T.PerspectiveCamera(35, W / H, 0.05, 60);
      cam.fov = fovFor(cam.aspect);
      cam.updateProjectionMatrix();
      cam.position.set(...vp.p);
      cam.lookAt(...vp.t);
      const clear = gl.getClearAlpha();
      gl.setRenderTarget(target);
      gl.setClearAlpha(0);
      gl.clear();
      gl.render(this.snapScene, cam);
      const px = new Uint8Array(W * H * 4);
      gl.readRenderTargetPixels(target, 0, 0, W, H, px);
      gl.setRenderTarget(null);
      gl.setClearAlpha(clear);
      // WebGL rows run bottom to top; draw at double size, then scale down for smooth edges
      const big = document.createElement('canvas');
      big.width = W;
      big.height = H;
      const img = new ImageData(W, H);
      for (let y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
      big.getContext('2d')?.putImageData(img, 0, 0);
      const out = document.createElement('canvas');
      out.width = Math.round(width);
      out.height = Math.round(height);
      const c = out.getContext('2d');
      if (!c) return null;
      c.imageSmoothingQuality = 'high';
      c.drawImage(big, 0, 0, out.width, out.height);
      return out.toDataURL('image/png');
    } catch (e) {
      console.warn('[stage] snapshot failed', e);
      return null;
    } finally {
      this.snapScene.remove(m.bike);
      m.dispose();
      target.dispose();
    }
  }

  dispose(): void {
    this.gl.dispose();
  }
}

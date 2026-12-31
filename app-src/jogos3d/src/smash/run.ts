// One destruction run: owns the sim, the scene, the HUD, the sound, the keys and the frame loop. The
// physics library is fetched on demand (a dynamic import): the room and the car show at once, the run
// starts as soon as the physics is ready.
import type * as THREE from 'three';
import { createRaceAudio, type KnockKind, type RaceAudio } from '../audio/engine';
import type { TierSettings } from '../core/quality';
import { bindDriveInput, type DriveAction, type DriveRead } from '../input/drive';
import { Autopilot } from './autopilot';
import { mountSmashHud, type SmashHud } from './hud';
import type { Layout, PieceKind } from './layout';
import { SmashScene } from './scene';
import { SmashSim, V_NITRO, runLayouts, startState, type MakeWorld, type SmashEvent, type SmashState } from './sim';

export interface SmashDeps {
  canvas: HTMLCanvasElement; uiRoot: HTMLElement; tier: TierSettings; volume: number;
  playerCar: THREE.Object3D;
  onFinish(stars: 1 | 2 | 3): void;     // once per finished run, before the result shows
  onExit(): void;                       // home pressed
  reducedMotion?: boolean;
  /** Touch screen: the gentle steering assist towards the target. */
  assist?: boolean;
  seed?: number;
  raf?: (cb: FrameRequestCallback) => number; caf?: (id: number) => void; now?: () => number;
  makeScene?: (canvas: HTMLCanvasElement, tier: TierSettings, layouts: Layout[]) => SmashScene; // for tests
  makeAudio?: (volume: number) => RaceAudio;
  bindInput?: (onAction: (a: DriveAction) => void) => RunInput;                                   // for tests
  /** The physics world factory, loaded on demand (tests pass one in). */
  loadWorld?: () => Promise<MakeWorld>;
}
type RunInput = { poll(): DriveRead; release(): void; dispose(): void; padConnected?(): boolean };

const MAX_DT_S = 1 / 20;
const FAST_DISPLAY_DT_S = 1 / 45;
const SHOT_DT_S = 1 / 60;
const AFTER_S = 5;
const RESULT_DELAY_MS = 900;

/** The physics, fetched the first time a run needs it (its own chunk: the garage never loads it). */
export async function loadWorldFactory(): Promise<MakeWorld> {
  const m = await import('./world');
  return m.worldFactory(await m.loadPhysics());
}

export function knockSound(kind: PieceKind): KnockKind {
  switch (kind) {
    case 'pin': return 'pin';
    case 'box': return 'card';
    case 'cup': case 'ball': return 'plastic';
    default: return 'wood';
  }
}

export class SmashRun {
  private sim: SmashSim | null = null;
  private makeWorld: MakeWorld | null = null;
  private readonly layouts: Layout[];
  private resting: SmashState;
  private readonly scene: SmashScene;
  private readonly hud: SmashHud;
  private readonly audio: RaceAudio;
  private readonly input: RunInput;
  private readonly raf: (cb: FrameRequestCallback) => number;
  private readonly caf: (id: number) => void;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  /** Resolves once the physics is in and the run can play. */
  readonly ready: Promise<void>;
  private held = { left: false, right: false };
  private nitroHeld = false;
  private frameId: number | null = null;
  private last: number | null = null;
  private started = false;
  private paused = false;
  private finished = false;
  private disposed = false;
  private settled = false;
  private afterT = 0;
  private frameCount = 0;
  private pendingDt = 0;
  private knocksThisFrame = 0;

  constructor(private readonly deps: SmashDeps) {
    this.raf = deps.raf ?? ((cb) => requestAnimationFrame(cb));
    this.caf = deps.caf ?? ((id) => cancelAnimationFrame(id));
    this.layouts = runLayouts(deps.tier.tier, deps.seed ?? 1);
    this.resting = startState(this.layouts);
    this.scene = deps.makeScene
      ? deps.makeScene(deps.canvas, deps.tier, this.layouts)
      : new SmashScene(deps.canvas, deps.tier, this.layouts, undefined, { reducedMotion: deps.reducedMotion ?? false });
    this.scene.setCar(deps.playerCar);
    this.audio = deps.makeAudio ? deps.makeAudio(deps.volume) : createRaceAudio(deps.volume);
    this.hud = mountSmashHud(deps.uiRoot, {
      onHold: (side, on) => { this.held[side] = on; if (on) this.wakeAudio(); },
      onNitro: (on) => { this.nitroHeld = on; if (on) this.wakeAudio(); },
      onRetry: () => this.retry(),
      onHome: () => deps.onExit(),
    });
    const onAction = (a: DriveAction): void => this.onAction(a);
    this.input = deps.bindInput ? deps.bindInput(onAction) : bindDriveInput(window, onAction);
    this.hud.update(this.resting);
    this.draw(0, false);
    this.ready = (deps.loadWorld ?? loadWorldFactory)().then((make) => {
      if (this.disposed) return;
      this.makeWorld = make;
      this.newSim();
      this.last = null;
      if (this.started && !this.paused) this.schedule();
    }).catch((err: unknown) => {
      console.error('physics failed to load', err);
      if (!this.disposed) deps.onExit(); // never a dead screen: back to the garage
    });
  }

  get state(): SmashState { return this.sim?.state ?? this.resting; }
  /** The sim, once the physics is in (tests). */
  get current(): SmashSim | null { return this.sim; }

  /** Call from inside the tap that starts the run: the sound can only begin in a user gesture. */
  start(): void {
    if (this.disposed) return;
    this.started = true;
    this.audio.start();
    this.schedule();
  }

  pause(): void {
    if (this.disposed || this.paused) return;
    this.paused = true;
    this.cancelFrame();
    this.letGo();
    this.audio.suspend();
  }

  resume(): void {
    if (this.disposed || !this.paused) return;
    this.paused = false;
    if (!this.started) return;
    this.last = null;
    this.audio.resume();
    this.schedule();
  }

  /** A new run on the same scene. */
  restart(): void {
    if (this.disposed) return;
    this.clearTimers();
    this.finished = false;
    this.settled = false;
    this.afterT = 0;
    this.last = null;
    this.letGo();
    this.hud.hideResult();
    if (this.makeWorld) this.newSim();
    else this.scene.setRound(this.layouts[0]!);
    this.hud.update(this.state);
    this.draw(0);
    if (this.started && !this.paused) this.schedule();
  }

  resize(w: number, h: number): void {
    if (this.disposed) return;
    this.scene.resize(w, h);
    if (this.paused || this.frameId === null) this.draw(0);
  }

  /**
   * Screenshot helper: plays `seconds` of real time from the start with the scripted good player
   * (across rounds), draws once and pauses. Needs the physics (await `ready` first).
   */
  fastForward(seconds: number): void {
    if (this.disposed || !this.sim) return;
    const pilot = new Autopilot();
    const sim = this.sim;
    for (let i = 0; i < 100_000 && sim.state.t < seconds && sim.state.phase !== 'finished'; i++) {
      sim.setInput(pilot.drive(sim));
      const ev = sim.step(SHOT_DT_S);
      for (const e of ev) this.scene.react(e, sim.state);
      this.draw(SHOT_DT_S, false);
    }
    this.hud.update(sim.state);
    this.draw(0);
    this.draw(0);
    this.pause();
  }

  /** Screenshot helper: the result screen with a given number of stars. */
  showResult(stars: 1 | 2 | 3): void {
    if (this.disposed) return;
    this.finished = true;
    this.hud.showResult(stars);
  }

  environmentDrawCalls(): number {
    return this.disposed ? 0 : this.scene.environmentDrawCalls();
  }

  frameDrawCalls(): number {
    return this.disposed ? 0 : this.scene.frameDrawCalls();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelFrame();
    this.clearTimers();
    this.input.dispose();
    this.audio.stop();
    this.hud.dispose();
    this.sim?.dispose();
    this.sim = null;
    this.scene.releaseCar();
    this.scene.dispose();
  }

  private newSim(): void {
    this.sim?.dispose();
    this.sim = new SmashSim({
      makeWorld: this.makeWorld!, tier: this.deps.tier.tier, seed: this.deps.seed ?? 1,
      assist: this.deps.assist ?? false, car: this.scene.carBox(),
    });
    this.scene.setRound(this.layouts[0]!, this.sim.world.poses);
    this.hud.update(this.sim.state);
    this.draw(0, false);
  }

  private letGo(): void {
    this.hud.releaseAll();
    this.held = { left: false, right: false };
    this.nitroHeld = false;
    this.input.release();
    this.sim?.setInput({ steer: 0, nitro: false });
  }

  private retry(): void {
    if (this.disposed) return;
    if (!this.paused) {
      this.audio.start();
      this.audio.resume();
    }
    this.restart();
  }

  private wakeAudio(): void {
    if (this.disposed || this.paused) return;
    this.audio.resume();
  }

  private onAction(a: DriveAction): void {
    if (this.disposed || this.paused) return;
    if (a === 'home') this.deps.onExit();
    else if (this.finished) this.retry();
  }

  private schedule(): void {
    if (this.frameId !== null || this.disposed || this.paused) return;
    this.frameId = this.raf((t) => this.frame(t));
  }

  private cancelFrame(): void {
    if (this.frameId === null) return;
    this.caf(this.frameId);
    this.frameId = null;
  }

  private clearTimers(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  private frame(stamp: number): void {
    this.frameId = null;
    if (this.disposed || this.paused) return;
    const now = this.deps.now ? this.deps.now() : stamp;
    const raw = this.last === null ? 0 : (now - this.last) / 1000;
    const dt = Math.min(Math.max(raw, 0), MAX_DT_S);
    this.last = now;

    const pad = this.input.poll();
    if (this.disposed || this.paused) return;
    const sim = this.sim;
    if (!sim) { this.draw(dt); this.schedule(); return; } // the physics is still on its way
    if (this.settled) {
      if (this.input.padConnected?.()) this.schedule();
      return;
    }
    const buttons = (this.held.left ? 1 : 0) - (this.held.right ? 1 : 0);
    const steer = Math.max(-1, Math.min(1, buttons + pad.steer));
    sim.setInput({ steer, nitro: this.nitroHeld || pad.nitro || pad.throttle > 0.5 });

    const events = sim.step(dt);
    const s = sim.state;
    this.knocksThisFrame = 0;
    for (const e of events) this.onEvent(e, s);

    this.hud.update(s);
    if (s.phase === 'finished' && !this.finished) this.finish();
    if (!this.finished) {
      const k = Math.min(1, Math.abs(s.v) / V_NITRO);
      const air = s.phase === 'flight';
      const idle = s.phase === 'intro' || s.phase === 'roundEnd';
      this.audio.update(idle ? 0.22 : 0.25 + 0.7 * k + (air ? 0.1 : 0), 1 + Math.floor(k * 4), s.nitroOn, idle ? 0.2 : air ? 0.4 : 1, k);
    } else {
      this.afterT += dt;
    }

    this.frameCount++;
    this.pendingDt += dt;
    const skip = this.deps.tier.tier === 'lite' && raw > 0 && raw < FAST_DISPLAY_DT_S && this.frameCount % 2 === 1;
    if (!skip) this.draw(this.pendingDt);
    if (this.finished && this.afterT > AFTER_S) {
      if (skip) this.draw(this.pendingDt);
      this.settled = true;
      if (!this.input.padConnected?.()) return;
    }
    this.schedule();
  }

  private onEvent(e: SmashEvent, s: SmashState): void {
    this.scene.react(e, s);
    switch (e.type) {
      case 'light': this.audio.beep('light'); break;
      case 'go': this.audio.beep('go'); break;
      case 'nitro': case 'launch': this.audio.whoosh?.(); break;
      case 'impact': this.audio.thud?.(0.6 + 0.4 * e.power); this.audio.whoosh?.(); break;
      case 'land': this.audio.thud?.(0.3 + 0.5 * e.power); break;
      case 'wall': this.audio.thud?.(0.35); break;
      case 'knock':
        // the audio keeps only a few voices at once; past a handful a frame, do not even ask
        if (this.knocksThisFrame++ < 6) this.audio.knock?.(knockSound(e.kind), e.top ? 1 : 0.55 + 0.4 * Math.min(1, e.y / 8));
        if (e.top) this.audio.beep('perfect');
        break;
      case 'roundEnd': this.audio.beep(e.cleared ? 'perfect' : 'star'); break;
      default: break;
    }
  }

  private draw(dt: number, render = true): void {
    this.pendingDt = 0;
    this.scene.update(this.state, this.sim ? this.sim.world : null, dt);
    if (render) this.scene.render();
  }

  private finish(): void {
    this.finished = true;
    const stars = this.state.stars;
    this.deps.onFinish(stars);
    this.audio.update(0.22, 1, false, 0.2, 0);
    this.letGo();
    const show = setTimeout(() => {
      this.timers.delete(show);
      if (this.disposed) return;
      this.hud.showResult(stars);
      // the result screen slams each star in with its own sound (src/drag/result.ts)
    }, RESULT_DELAY_MS);
    this.timers.add(show);
  }
}
